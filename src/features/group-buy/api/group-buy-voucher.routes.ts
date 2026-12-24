/**
 * 🛡️ 2026-05-15 (TD-G01 3단계): Voucher endpoints — group-buy.routes.ts 분리.
 *
 * register 패턴 — path 보존.
 *
 * 포함:
 *   - POST /:code/use                           voucher 사용 처리 (PIN, atomic CAS, log)
 *   - POST /voucher/:code/partial-refund        부분 환불 (used + ledger reverse)
 *   - POST /store-stats/:productId              사장님 통계 (PIN/Magic Link)
 */

import type { Hono } from 'hono'; import { swallow } from '../../../worker/utils/swallow'
import { requireAuth, requireUser, getCurrentUser } from '@/worker/middleware/auth'
import { scanOrSellerAuth } from '../../seller/api/seller-scan-devices.routes'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { auditLog } from '@/worker/middleware/audit-log'
import type { Env } from '@/worker/types/env'
import { recordLedger } from '@/worker/utils/ledger'
import type { GroupBuyProductRow } from '@/shared/db/group-buy-types'
import { sendBuyerVoucherUsedAlimtalk, sendSellerVoucherUsedAlimtalk } from './helpers'
import { ensureTables, clawbackVoucherCommission, sendRefundAlimtalk } from './helpers'
// 🛡️ 2026-05-21: 카테고리 라벨 동적 (이용권 hardcode 제거).
import { VOUCHER_CATEGORY_SQL_IN, getVoucherShortLabel } from '@/shared/constants/voucher-categories'
import { checkStoreCodeRequired } from '../../../worker/utils/voucher-redeem-guard'
import { resolveSellerNotifyTarget } from '../../../worker/utils/seller-notify-phone'
import { storeGoUrl } from '../../../shared/store-deep-link'
import { redeemByCounterSecret } from '../../../worker/utils/counter-redeem'
import { findBrandBranchForVoucherCode } from '../../../worker/utils/brand-wide-redeem'
import { recordVoucherRedeemStore, settlementMerchantFor } from '../../../worker/utils/brand-cross-owner'
import { redeemVoucherForStore } from '../../../worker/utils/voucher-seller-redeem'
import { unusableDateBlock } from '../../../worker/utils/voucher-unusable-dates'
import { GIFTED_REFUND_BLOCKED, GIFT_PENDING_REFUND_BLOCKED, GIFT_PENDING_USE_BLOCKED, noPendingGiftSql, voucherHasPendingGift } from '../../../worker/utils/voucher-gift'

export function registerVoucherEndpoints(router: Hono<{ Bindings: Env }>): void {
  // ── POST /:code/use — voucher 사용 (PIN 검증) ──
  // ✅ rate limit (brute-force 차단) + atomic CAS (race condition 차단).
  //    6자리 PIN 은 IP 당 5회/분으로 제한하여 단시간 무차별 대입 방지.
  router.post(
    '/:code/use',
    rateLimit({ action: 'voucher_use', max: 5, windowSec: 60 }),
    async (c) => {
      const { DB } = c.env
      const code = c.req.param('code')
      if (!code || typeof code !== 'string' || code.length < 4 || code.length > 64 || !/^[A-Za-z0-9-]+$/.test(code)) {
        return c.json({ success: false, error: '잘못된 바우처 코드입니다' }, 400)
      }
      const { pin } = await c.req.json<{ pin?: string }>().catch(() => ({ pin: undefined }))

      if (!pin || typeof pin !== 'string' || pin.length > 64) {
        return c.json({ success: false, error: '비밀번호를 입력해주세요' }, 400)
      }

      // 🔢 2026-10-12: 코드가 6자리 숫자가 되어 **같은 매장 확인코드로** 틀린 시도를 센다(voucher-code-guard).
      //   IP 당 분 5회(위 미들웨어)는 IP 를 바꾸면 우회된다 — 이건 매장 단위로 막는다.
      const codeGuard = await import('../../../worker/utils/voucher-code-guard')
      const guardSalt = c.env.JWT_SECRET || ''
      if (await codeGuard.useSecretLocked(DB, pin, guardSalt)) {
        return c.json({ success: false, error: '틀린 시도가 많아 잠시 막았습니다. 잠시 후 다시 시도해주세요.' }, 429)
      }

      // 🎟️ 2026-07-03 [부정사용 방어] 무인증 소각 갭 — 상품 PIN 이 없으면 제출 pin 이 무시돼
      //   코드만 알면 누구나 소각됐다. 판정은 voucher-redeem-guard 로 분리(SSOT + 파일크기 룰).
      // 🏡 2026-10-25 숙소=이용권 통일 — 숙소 이용권은 확인코드·PIN 셀프 사용 대상이 아니다(직원 스캔만).
      {
        const { stayLinkForVoucher, STAY_VOUCHER_SELF_USE_BLOCKED } = await import('./stay-voucher-unify')
        if (await stayLinkForVoucher(DB, { code })) return c.json({ success: false, code: 'STAY_SCAN_ONLY', error: STAY_VOUCHER_SELF_USE_BLOCKED }, 403)
      }
      // 🏷️ 2026-10-18 브랜드 전 지점 사용 — 같은 주인 형제 지점의 확인코드면 그 지점 id(아니면 null → 종전 그대로).
      const brandBranch = await findBrandBranchForVoucherCode(DB, code, pin, { allowScanOnly: true })
      const guard = brandBranch ? null : await checkStoreCodeRequired(DB, code, pin)
      if (guard) {
        await codeGuard.recordUseFail(DB, pin, guardSalt) // 다른 매장의 번호를 맞힌 것도 '틀린 시도' 다
        return c.json({ success: false, ...guard }, 403)
      }
      // 🎁 2026-10-12 선물 중(받기 전) 잠금 — 친절한 문구용. 실제 문은 counter-redeem 의 CAS 술어다.
      if (await voucherHasPendingGift(DB, { code })) return c.json({ success: false, code: 'GIFT_PENDING', error: GIFT_PENDING_USE_BLOCKED }, 409)
      { const ub = await unusableDateBlock(DB, { code }); if (ub) return c.json({ success: false, code: 'UNUSABLE_DATE', error: ub }, 409) } // 🚫📅 사장님이 고른 사용 불가 날짜

      // 만료된 바우처 선차단: 만료 기한이 지났다면 상태를 전이시킨 뒤 400 응답.
      // (CAS 조건에 만료 체크를 묶으면 만료 자체가 "PIN 오류"로 혼동될 수 있어 분리)
      try {
        await DB.prepare(
          "UPDATE vouchers SET status = 'expired' WHERE code = ? AND status = 'unused' AND expires_at IS NOT NULL AND expires_at < datetime('now')"
        ).bind(code).run()
      } catch { /* ignore */ }

      // CAS: code + pin + status='unused' 세 조건을 원자적으로 검증/갱신.
      // 중간 SELECT 없이 단일 UPDATE 로 경쟁 조건과 PIN 타이밍 공격을 동시에 차단.
      // 🔒 2026-07-02 (감사 25③): PIN 미설정 매장은 이 경로 자체를 거부 — 기존 `IS NULL OR =?` 는
      //   PIN 안 만든 매장의 이용권을 코드 소지자가 아무 값으로나 태울 수 있는 구멍(남의 이용권
      //   griefing). PIN 미설정 매장은 사장님 스캔(use-by-seller)·셀프사용(모드별) 경로 사용.
      const result = await redeemByCounterSecret(DB, code, pin, brandBranch) // 상품 PIN 또는 매장 확인코드 — counter-redeem.ts

      // 🛡️ 모든 사용 시도 로그 — 셀러가 사용 흐름 추적.
      //   PIN 정답 여부는 노출하지 않지만, 셀러 본인은 자기 가게의 PIN 오류 빈도 알 필요 있음.
      try {
        await DB.prepare(`
          CREATE TABLE IF NOT EXISTS voucher_use_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL,
            product_id INTEGER,
            seller_id INTEGER,
            success INTEGER NOT NULL,
            reason TEXT,
            ip_hash TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )
        `).run()
        await DB.prepare(`
          CREATE INDEX IF NOT EXISTS idx_voucher_use_logs_seller ON voucher_use_logs(seller_id, created_at DESC)
        `).run()
      } catch { /* ignore */ }

      const success = (result.meta?.changes ?? 0) > 0
      let failReason: string | null = null
      let voucherRecord: { status: string; expires_at: string | null; product_id: number } | null = null
      if (!success) {
        voucherRecord = await DB.prepare(
          "SELECT status, expires_at, product_id FROM vouchers WHERE code = ?"
        ).bind(code).first()
        if (!voucherRecord) failReason = 'not_found'
        else if (voucherRecord.status === 'used') failReason = 'already_used'
        else if (voucherRecord.status === 'expired') failReason = 'expired'
        else if (voucherRecord.status === 'refunded') failReason = 'refunded'
        else failReason = 'pin_mismatch'
      }
      // 로그 INSERT (best-effort) — seller_id 는 product 에서 조회
      try {
        const productId = voucherRecord?.product_id ?? (success
          ? (await DB.prepare("SELECT product_id FROM vouchers WHERE code = ?").bind(code).first<{ product_id: number }>())?.product_id
          : null)
        const sellerId = productId
          ? (await DB.prepare("SELECT seller_id FROM products WHERE id = ?").bind(productId).first<{ seller_id: number }>())?.seller_id
          : null
        const ipRaw = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || ''
        // IP 해시 (개인정보 직접 저장 X)
        const ipHash = ipRaw ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ipRaw + (c.env.JWT_SECRET || '')))))
          .slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('') : null
        await DB.prepare(`
          INSERT INTO voucher_use_logs (code, product_id, seller_id, success, reason, ip_hash)
          VALUES (?, ?, ?, ?, ?, ?)
        `).bind(code, productId ?? null, sellerId ?? null, success ? 1 : 0, failReason, ipHash).run()
      } catch (e) {
        if (import.meta.env?.DEV) console.warn('[voucher use log]', e)
      }

      if (!success && (failReason === 'not_found' || failReason === 'pin_mismatch')) {
        await codeGuard.recordUseFail(DB, pin, guardSalt)
      }
      if (!success) {
        if (failReason === 'not_found') return c.json({ success: false, error: '바우처를 찾을 수 없습니다' }, 404)
        if (failReason === 'already_used') return c.json({ success: false, error: '이미 사용된 바우처입니다' }, 400)
        if (failReason === 'expired') return c.json({ success: false, error: '만료된 바우처입니다' }, 400)
        if (failReason === 'refunded') return c.json({ success: false, error: '환불된 바우처입니다' }, 400)
        return c.json({ success: false, error: '이미 사용되었거나 PIN이 틀립니다.' }, 400)
      }

      // 🛡️ 2026-05-16: 사용자에게 사용 완료 알림톡 + 사장님 화면용 attribution 정보 수집
      let responseMeta: { product_name: string; restaurant_name: string | null; influencer_id?: string | null; influencer_commission?: number } = {
        product_name: '이용권', restaurant_name: null,
      }
      try {
        const meta = await DB.prepare(
          `SELECT v.id AS voucher_id, v.order_id, v.user_id, v.applied_price, u.phone,
                  p.name AS product_name, p.restaurant_name, p.category,
                  p.seller_id, NULL AS consigned_from_seller_id -- 실컬럼 아님(2026-08-02): 쿼리가 통째로 던졌다. 상세=2026-08-02 인계 §4-b
           FROM vouchers v
           LEFT JOIN users u ON u.id = v.user_id
           LEFT JOIN products p ON p.id = v.product_id
           WHERE v.code = ?`
        ).bind(code).first<{ voucher_id: number; order_id: number | null; user_id: string; applied_price: number | null; phone: string | null; product_name: string; restaurant_name: string | null; category: string | null; seller_id: number | null; consigned_from_seller_id: number | null }>()
        if (meta) {
          responseMeta = { product_name: meta.product_name, restaurant_name: meta.restaurant_name }
          // 🏷️ 2026-10-18 3단계 — 어느 지점의 확인코드로 받았는지 적는다(판 지점이면 옛 기록을 지운다).
          //   아래 원장보다 먼저 끝나야 원장이 그 기록을 읽는다 — 그래서 await. 실패는 판 지점 정산(종전).
          await recordVoucherRedeemStore(DB, {
            voucherId: Number(meta.voucher_id), soldSellerId: meta.seller_id, storeSellerId: brandBranch ?? meta.seller_id,
          }).catch(() => { /* 기록 실패 = 판 지점 정산 */ })
          // 🚪 2026-07-13 (데이터 감사 2단계): 방문 통합 이벤트 — 완결고리 '방문' 노드(멱등·best-effort).
          //   user_id 는 vouchers.user_id(meta.user_id) 그대로 → 이용권↔방문↔유저 단일 조인키.
          c.executionCtx?.waitUntil((async () => {
            try {
              const { recordVoucherVisit } = await import('../../../worker/utils/voucher-visit')
              await recordVoucherVisit(DB, {
                voucher_id: meta.voucher_id, user_id: meta.user_id,
                seller_id: meta.consigned_from_seller_id ?? meta.seller_id,
                amount: meta.applied_price, path: 'pin',
              })
            } catch { /* best-effort */ }
          })())
          // 🛡️ 2026-05-21 Phase C: voucher 사용 시점 자동 정산 ledger entries 3개 기록.
          //   merchant (가게) + seller (위탁 판매 셀러, optional) + platform fee 분배.
          //   멱등 — voucher_id 별 1회만 실행 (내부에서 SELECT 중복 체크).
          //   waitUntil 비동기 — 응답 지연 0.
          c.executionCtx?.waitUntil((async () => {
            try {
              const { recordVoucherUsedLedger } = await import('../../../worker/utils/ledger'); const { debitOwnerPromoForOrder } = await import('../../../worker/utils/owner-promo')
              // 정산받는 매장 — 다른 점주 지점이 받았으면 그 지점(3단계 · 요율도 그 지점 채널), 아니면 종전 그대로.
              const merchantId = (await settlementMerchantFor(DB, Number(meta.voucher_id), meta.consigned_from_seller_id ?? meta.seller_id)) ?? 0
              const sellerId = meta.consigned_from_seller_id ? meta.seller_id : null
              const amount = meta.applied_price || 0
              if (merchantId && amount > 0) {
                await recordVoucherUsedLedger(DB, {
                  voucher_id: meta.voucher_id,
                  order_amount: amount,
                  merchant_id: merchantId,
                  seller_id: sellerId,
                })
                // 🌇 2026-09-04 에이전시 완전 일몰 — 여기 있던 `recordAgencyCommissionShare`(플랫폼 수수료의
                //    30% 를 영입 에이전시에 자동 분배)를 삭제했다. 대표 확정: **5% 는 온전히 유어딜 몫**이고
                //    중개사는 나머지 95%(매장 몫)에서 매장과 직접 거래한다. 이 코드는 그 원칙과 정반대였고,
                //    `sellers.introduced_by_agency_id` 가 전원 NULL 이라 실제로 지급된 적은 없다.
                //    🛑 2026-10-10 대표 *"마저 폐지해줘. 모두 다"* — 짝이던 영입 셰어(수수료 20%)도 삭제. 사유는 ledger.ts 묘비.
                // 💸 2026-07-04 [INV-CB §3-D]: promo owner-펀딩 — 이 주문의 핀 소개비를 매장 몫에서
                //   차감(주문당 1회 멱등). 게이트 promo_funding_source='owner' 아닐 땐 내부 no-op(현행).
                await debitOwnerPromoForOrder(DB, {
                  orderId: meta.order_id,
                  ownerAccount: `merchant:${merchantId}`,
                })
              }
            } catch (e) { if (import.meta.env?.DEV) console.warn('[voucher-used-ledger]', e) }
            // 🆕 2026-06-17 (대표 결정 "예정→사용 시 확정"): 이 교환권 주문의 holding 추천적립(유어샵/추천)을
            //   '사용한 바로 이 시점'에 확정(granted)+딜 잔액 적립. 멱등(CAS) — 성숙 cron 안전망과 충돌 없음.
            try {
              if (meta.order_id) {
                const { matureAffiliateForOrder } = await import('../../../worker/utils/affiliate-credit')
                await matureAffiliateForOrder(DB, c.env, Number(meta.order_id))
              }
            } catch (e) { if (import.meta.env?.DEV) console.warn('[voucher-used-affiliate]', e) }
          })())
          // 🛡️ 2026-05-16: 어느 인플이 데려온 손님인지 attribution 조회 (사장님 화면 표시용)
          try {
            const attr = await DB.prepare(
              `SELECT influencer_id, commission_amount FROM influencer_attributions
               WHERE voucher_id = ? AND status != 'clawed_back' LIMIT 1`
            ).bind(meta.voucher_id).first<{ influencer_id: string; commission_amount: number }>()
            if (attr) {
              responseMeta.influencer_id = attr.influencer_id
              responseMeta.influencer_commission = attr.commission_amount
            }
          } catch { /* graceful */ }
          if (meta.phone) {
            c.executionCtx.waitUntil(
              sendBuyerVoucherUsedAlimtalk(
                c.env,
                meta.phone,
                { restaurantName: meta.restaurant_name || '매장', productName: meta.product_name, usedAt: new Date().toISOString(), categoryLabel: getVoucherShortLabel(meta.category) },
              )
            )
          }
          // 📣 2026-07-05 (운영 감사 Q4): 손님 셀프(PIN/매장코드) 사용은 사장님이 실행자가 아님 —
          //   사장님에게 사용 알림톡 + 대시보드 벨. (use-by-seller 직접 스캔 경로는 본인 실행이라 미발송.)
          c.executionCtx?.waitUntil((async () => {
            try {
              const merchantId = meta.consigned_from_seller_id ?? meta.seller_id
              if (!merchantId) return
              const sellerRow = await resolveSellerNotifyTarget(DB, merchantId) // 📱 담당자 휴대폰 우선(seller-notify-phone.ts)
              if (sellerRow?.phone) {
                await sendSellerVoucherUsedAlimtalk(
                  c.env,
                  sellerRow.phone,
                  { restaurantName: sellerRow.businessName || meta.restaurant_name || '매장', productName: meta.product_name, usedAt: new Date().toISOString(), ordersUrl: storeGoUrl(merchantId, 'orders') },
                )
              }
              const { createDashboardNotification } = await import('../../notifications/api/dashboard-notifications.routes')
              await createDashboardNotification(
                DB, 'seller', String(merchantId), 'voucher_used',
                '✅ 이용권 사용', `${meta.product_name} — 손님 셀프 사용 처리`,
                '/seller/group-buy',
              ).catch(swallow('group-buy-voucher'))
            } catch { /* fail-soft */ }
          })())
        }
      } catch { /* graceful */ }

      return c.json({
        success: true,
        message: '이용권이 사용 처리되었습니다! 맛있게 드세요 🍽️',
        data: responseMeta,
      })
    }
  )

  // ── 🎟️ 2026-07-02 (대표): 매장별 "현지 사용 방식" 설정 — 사장님이 3모드 중 선택 ──
  //   scan_only(직원 확인만) / store_code(매장 확인코드 셀프) / self_free(자유 셀프, 현행 기본).
  router.get('/redemption-settings', requireAuth(), async (c) => {
    const user = getCurrentUser(c)
    if (!user || user.type !== 'seller') return c.json({ success: false, error: '셀러만 가능' }, 403)
    const { getRedemptionSettings, upsertRedemptionSettings, generateStoreCode } = await import('../../../worker/utils/redemption-settings')
    const s = await getRedemptionSettings(c.env.DB, Number(user.id))
    // store_code 미보유면 최초 발급(모드 무관 — 스티커 미리 준비 가능).
    if (!s.store_code) {
      const code = generateStoreCode()
      await upsertRedemptionSettings(c.env.DB, Number(user.id), s.mode, code)
      s.store_code = code
    }
    // 🎟️ 2026-07-06 매장별 사용조건(프리셋 선택 + 커스텀) — seller_meta 저장.
    let usage_conditions: string[] = []
    let usage_custom = ''
    try {
      const { getSellerMeta } = await import('../../../worker/utils/seller-meta')
      const meta = await getSellerMeta(c.env.DB, [Number(user.id)])
      const raw = meta?.get(Number(user.id))
      usage_conditions = JSON.parse(String(raw?.voucher_usage_conditions || '[]'))
      usage_custom = String(raw?.voucher_usage_custom || '')
    } catch { /* 미설정 */ }
    return c.json({ success: true, data: { ...s, usage_conditions: Array.isArray(usage_conditions) ? usage_conditions : [], usage_custom } })
  })

  router.put('/redemption-settings', requireAuth(), async (c) => {
    const user = getCurrentUser(c)
    if (!user || user.type !== 'seller') return c.json({ success: false, error: '셀러만 가능' }, 403)
    const body = await c.req.json<{ mode?: string; regenerate_code?: boolean; usage_conditions?: unknown; usage_custom?: unknown }>().catch(() => ({} as { mode?: string; regenerate_code?: boolean; usage_conditions?: unknown; usage_custom?: unknown }))
    const { getRedemptionSettings, upsertRedemptionSettings, generateStoreCode, REDEMPTION_MODES } = await import('../../../worker/utils/redemption-settings')
    const cur = await getRedemptionSettings(c.env.DB, Number(user.id))
    const mode = (REDEMPTION_MODES as readonly string[]).includes(String(body.mode || '')) ? (body.mode as typeof cur.mode) : cur.mode
    const storeCode = body.regenerate_code ? generateStoreCode() : (cur.store_code || generateStoreCode())
    await upsertRedemptionSettings(c.env.DB, Number(user.id), mode, storeCode)
    // 🎟️ 2026-07-06 매장별 사용조건 저장(프리셋 선택 + 커스텀) — 본문에 있을 때만 갱신.
    let outConditions: string[] | undefined
    let outCustom: string | undefined
    if ('usage_conditions' in body || 'usage_custom' in body) {
      const { sanitizeUsageConditions } = await import('../../../shared/voucher-usage-conditions')
      const { keys, custom } = sanitizeUsageConditions(body.usage_conditions, body.usage_custom)
      const { setSellerMeta } = await import('../../../worker/utils/seller-meta')
      await setSellerMeta(c.env.DB, Number(user.id), { voucher_usage_conditions: JSON.stringify(keys), voucher_usage_custom: custom || null }).catch(swallow('group-buy-voucher'))
      outConditions = keys; outCustom = custom
    }
    return c.json({ success: true, data: { mode, store_code: storeCode, ...(outConditions ? { usage_conditions: outConditions, usage_custom: outCustom } : {}) } })
  })

  // ── POST /:code/use-by-seller — 매장 사장님이 본인 매장 voucher 사용 (PIN 없이, seller JWT) ──
  // 🛡️ 2026-05-16: 기본 카메라 스캔으로 진입한 사장님이 1탭 사용 처리 가능하게.
  //   PIN 입력 없이 seller token 만으로 product 소유권 검증 후 atomic CAS.
  router.post(
    '/:code/use-by-seller',
    rateLimit({ action: 'voucher_use_seller', max: 30, windowSec: 60 }),
    scanOrSellerAuth(), // 📟 2026-07-20 직원 폰/공기계: X-Scan-Device-Key 도 인증 — 키 없으면 requireAuth 그대로 위임(행동 불변). 이 라우트 한정(최소 권한)
    async (c) => {
      const user = getCurrentUser(c)
      if (!user || (user.type !== 'seller' && user.type !== 'admin')) {
        return c.json({ success: false, error: '셀러/어드민만 가능' }, 403)
      }
      const code = c.req.param('code') || ''
      const { DB } = c.env

      // 🧩 2026-10-10: 검사·CAS·원장은 `redeemVoucherForStore` 가 한다 — 카카오톡 챗봇(`사용 코드`)과
      //   **같은 함수**를 쓴다(두 벌이면 정산이 한쪽 경로에서만 빠진다). 문구·상태코드는 종전과 동일.
      const redeemed = await redeemVoucherForStore(DB, {
        code,
        actorSellerId: user.type === 'seller' ? Number(user.id) : null,
        path: 'seller_scan',
        waitUntil: (p) => c.executionCtx?.waitUntil(p),
      })
      if (!redeemed.ok) return c.json({ success: false, error: redeemed.error }, redeemed.status)
      const voucher = redeemed.voucher

      // attribution + 사용자 알림톡
      let attribution: { influencer_id?: string; influencer_commission?: number } = {}
      try {
        const attr = await DB.prepare(
          `SELECT influencer_id, commission_amount FROM influencer_attributions
           WHERE voucher_id = ? AND status != 'clawed_back' LIMIT 1`
        ).bind(voucher.id).first<{ influencer_id: string; commission_amount: number }>()
        if (attr) {
          attribution = { influencer_id: attr.influencer_id, influencer_commission: attr.commission_amount }
        }
      } catch { /* graceful */ }

      try {
        const userPhone = await DB.prepare("SELECT phone FROM users WHERE id = ?").bind(voucher.user_id).first<{ phone: string | null }>()
        if (userPhone?.phone) {
          c.executionCtx.waitUntil(
            sendBuyerVoucherUsedAlimtalk(
              c.env,
              userPhone.phone,
              { restaurantName: voucher.restaurant_name || '매장', productName: voucher.product_name, usedAt: new Date().toISOString(), categoryLabel: getVoucherShortLabel(voucher.category) },
            )
          )
        }
      } catch { /* graceful */ }

      return c.json({
        success: true,
        message: `사용 처리했어요: ${voucher.product_name}`,
        data: {
          product_name: voucher.product_name,
          restaurant_name: voucher.restaurant_name,
          ...attribution,
        },
      })
    }
  )

  // ── POST /voucher/:code/cancel — 사용자 본인 구매 취소 / 청약철회 (미사용 + 7일 이내) ──
  // 🛡️ 2026-05-30: 즉시판매 단일가 모델 — 결제 즉시 교환권 확정 발급이라 사용자 셀프 취소 경로 필요.
  //   전자상거래법 청약철회(7일). 본인 voucher + status='unused' + 발급 7일 이내만.
  //   환불은 셀러 /refund 패턴 mirror: deal→지갑 즉시, toss→cancelTossPayment(영업일 3~5일).
  //   idempotencyKey 는 voucher-${id}-refund (셀러/만료 cron 과 공유 → 동일 voucher 이중환불 방어).
  //   인플루언서 commission clawback + 환불 알림톡 통합 헬퍼 호출 (helpers.ts).
  router.post(
    '/voucher/:code/cancel',
    rateLimit({ action: 'voucher_self_cancel', max: 10, windowSec: 600 }),
    requireUser(),
    auditLog('group_buy.voucher.self_cancel'),
    async (c) => {
      const { DB } = c.env
      const user = getCurrentUser(c)
      if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401)

      const code = c.req.param('code') || ''
      if (!/^[A-Za-z0-9-]{4,64}$/.test(code)) {
        return c.json({ success: false, error: '잘못된 바우처 코드입니다' }, 400)
      }

      try {
        const voucher = await DB.prepare(`
          SELECT v.id, v.user_id, v.order_id, v.product_id, v.status, v.applied_price, v.created_at,
                 v.gift_from_user_id,
                 o.payment_method, o.payment_key,
                 p.price AS product_price, p.name AS product_name, p.seller_id AS seller_id
          FROM vouchers v
          LEFT JOIN orders o ON o.id = v.order_id
          LEFT JOIN products p ON p.id = v.product_id
          WHERE v.code = ?
        `).bind(code).first<{
          id: number; user_id: string; order_id: number; product_id: number; status: string
          applied_price: number | null; created_at: string; gift_from_user_id: string | null
          payment_method: string | null; payment_key: string | null
          product_price: number; product_name: string; seller_id: number | null
        }>()

        if (!voucher) return c.json({ success: false, error: '교환권을 찾을 수 없습니다' }, 404)

        // 🛡️ IDOR: 본인 교환권만
        if (String(voucher.user_id) !== String((user as { id: number | string }).id)) {
          return c.json({ success: false, error: '본인 교환권만 취소할 수 있습니다' }, 403)
        }
        if (voucher.status !== 'unused') {
          const label = voucher.status === 'used' ? '사용' : voucher.status === 'refunded' ? '환불' : '만료'
          return c.json({ success: false, error: `이미 ${label}된 교환권입니다`, code: 'NOT_CANCELLABLE' }, 400)
        }
        // 🎁 2026-11-25 이미 발송된 교환권(기프티콘)은 무르지 않는다 — 내부 행은 발송 뒤에도 unused 라 종전엔 딜이 그대로 환불됐다.
        if (await (await import('../../../worker/utils/kt-delivered')).ktCouponDelivered(DB, voucher.order_id)) {
          return c.json({ success: false, error: (await import('../../../worker/utils/kt-delivered')).KT_DELIVERED_REFUND_BLOCKED, code: 'KT_DELIVERED' }, 400)
        }

        // 🏡 2026-10-25 숙소=이용권 통일 — 숙소 이용권은 날짜별 환불율·달력 풀기가 있는 숙소 취소로만 무른다.
        {
          const { stayLinkForVoucher, STAY_VOUCHER_CANCEL_ELSEWHERE } = await import('./stay-voucher-unify')
          const stay = await stayLinkForVoucher(DB, { id: voucher.id })
          if (stay) return c.json({ success: false, error: STAY_VOUCHER_CANCEL_ELSEWHERE, code: 'STAY_CANCEL', booking_id: stay.booking_id }, 409)
        }
        // 🎁 2026-10-11 대표 결정 "받은 뒤엔 환불 막기": 선물로 넘어온 이용권은 셀프로 못 무른다(결제는 보낸 사람 카드).
        if (voucher.gift_from_user_id) {
          return c.json({ success: false, error: GIFTED_REFUND_BLOCKED, code: 'GIFTED' }, 400)
        }
        // 🎁 2026-10-12 선물 링크가 살아 있으면 먼저 회수해야 무를 수 있다(친구 쪽 선물이 갑자기 사라지지 않게).
        if (await voucherHasPendingGift(DB, { id: voucher.id })) return c.json({ success: false, error: GIFT_PENDING_REFUND_BLOCKED, code: 'GIFT_PENDING' }, 409)

        // 🛡️ 청약철회 7일 — created_at 기준. CAS 에 created_at 가드 동시 적용 (race + window 동시 방어).
        //   🎁 gift_from_user_id IS NULL — 조회와 CAS 사이에 선물이 받아져도 무르지 않는다.
        const casRes = await DB.prepare(
          `UPDATE vouchers SET status = 'refunded' WHERE id = ? AND status = 'unused' AND created_at > datetime('now', '-7 days') AND gift_from_user_id IS NULL AND ${noPendingGiftSql('vouchers.id')}`
        ).bind(voucher.id).run()
        if ((casRes.meta?.changes ?? 0) === 0) {
          return c.json({ success: false, error: '구매 후 7일이 지나 취소할 수 없습니다. 사용처에 직접 문의해주세요', code: 'WINDOW_EXPIRED' }, 400)
        }

        const refundAmount = Number(voucher.applied_price) > 0 ? Number(voucher.applied_price) : Number(voucher.product_price || 0)

        // 💸 돈 돌려주기(딜 · 카드 · 혼합) + 주문 장부 기록 — voucher-self-cancel-refund.ts (2026-11-18)
        const { refundSelfCancelledVoucher } = await import('./voucher-self-cancel-refund')
        if (!(await refundSelfCancelledVoucher(DB, c.env as unknown as { TOSS_SECRET_KEY?: string; DISCORD_WEBHOOK_URL?: string }, c.executionCtx, voucher, refundAmount))) {
          return c.json({ success: false, error: '이미 환불이 진행된 주문입니다. 고객센터에 문의해 주세요', code: 'ORDER_ALREADY_REFUNDED' }, 409)
        }

        // 재고/참여수 원복 — 이 교환권은 그룹에서 이탈 (clamp 로 음수 방어).
        await DB.prepare(
          "UPDATE products SET stock = stock + 1, group_buy_current = MAX(0, group_buy_current - 1), updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).bind(voucher.product_id).run().catch(() => null)

        // ledger reverse entry (멱등)
        c.executionCtx?.waitUntil((async () => {
          try {
            const { recordRefundLedger } = await import('../../../worker/utils/ledger')
            await recordRefundLedger(DB, { voucher_id: voucher.id, reason: '사용자 구매 취소(청약철회)', amount: refundAmount })
          } catch (e) { if (import.meta.env?.DEV) console.warn('[self-cancel ledger]', e) }
        })())

        // 인플루언서 commission clawback (환불된 매출의 미지급 커미션 회수)
        c.executionCtx?.waitUntil((async () => {
          try { await clawbackVoucherCommission(DB, voucher.id, 'self_cancel') }
          catch (e) { if (import.meta.env?.DEV) console.warn('[self-cancel clawback]', e) }
        })())

        // 환불 완료 알림톡 (통합 헬퍼)
        c.executionCtx?.waitUntil(
          sendRefundAlimtalk(c.env as unknown as Record<string, unknown>, DB, voucher.user_id, voucher.product_name, refundAmount, `voucher:${voucher.id}`)
        )
        // 🔔 2026-10-10 (전수조사): 손님이 스스로 취소하면 사장님은 몰랐다 — 판매 벨은 왔는데 취소 벨이 없어
        //   "손님이 온다" 고 준비한 채로 남았다. 판매 벨과 같은 자리(대시보드)로 알린다.
        if (voucher.seller_id) c.executionCtx?.waitUntil(import('../../notifications/api/dashboard-notifications.routes')
          .then(m => m.createDashboardNotification(DB, 'seller', String(voucher.seller_id), 'voucher_cancelled',
            '↩️ 이용권 구매 취소', `${voucher.product_name} — 손님이 사용 전에 취소했어요`, '/seller/group-buy'))
          .catch(() => { /* fail-soft */ }))

        return c.json({
          success: true,
          data: { refunded: refundAmount, method: voucher.payment_method === 'deal_points' ? 'deal' : 'card' },
          message: voucher.payment_method === 'deal_points'
            ? `${refundAmount.toLocaleString('ko-KR')}딜이 즉시 환불되었습니다`
            : `${refundAmount.toLocaleString('ko-KR')}원이 환불 처리됩니다 (카드 영업일 기준 3~5일 소요)`,
        })
      } catch (err) {
        console.error('[voucher self-cancel]', err)
        return c.json({ success: false, error: '취소 처리 중 오류가 발생했습니다' }, 500)
      }
    }
  )

  // ── POST /voucher/:code/partial-refund — 부분 사용 후 잔여 환불 ──
  // 🛡️ 1만원 voucher 중 5천원만 사용 → 5천원 자동 환불.
  //   유스케이스: 음식 가격이 voucher 가격보다 싸면 차액 환불.
  //   sellers / admins 만 호출 가능 (본인 product 의 voucher 만).
  router.post(
    '/voucher/:code/partial-refund',
    rateLimit({ action: 'voucher_partial_refund', max: 30, windowSec: 300 }),
    requireAuth(),
    auditLog('group_buy.partial_refund'),
    async (c) => {
      const user = getCurrentUser(c)
      if (!user) return c.json({ success: false, error: 'Unauthorized' }, 401)
      const userAsAny = user as unknown as { id?: number | string; type?: string }
      if (userAsAny.type !== 'seller' && userAsAny.type !== 'admin') {
        return c.json({ success: false, error: '셀러/어드민만 가능' }, 403)
      }

      const code = c.req.param('code') || ''
      if (!/^[A-Za-z0-9-]{4,64}$/.test(code)) {
        return c.json({ success: false, error: '잘못된 voucher 코드' }, 400)
      }

      let body: { used_amount?: number; refund_reason?: string }
      try { body = await c.req.json() } catch { return c.json({ success: false, error: 'JSON 형식 오류' }, 400) }

      const usedAmount = Number(body.used_amount)
      if (!Number.isFinite(usedAmount) || !Number.isInteger(usedAmount) || usedAmount <= 0 || usedAmount > 100_000_000) {
        return c.json({ success: false, error: '사용 금액(원)을 0보다 큰 정수로 입력해주세요' }, 400)
      }
      const reason = (body.refund_reason || '').toString().slice(0, 500)

      const { DB } = c.env

      // voucher 조회 + 셀러 본인 product 검증
      const voucher = await DB.prepare(`
        SELECT v.id, v.user_id, v.product_id, v.status, v.applied_price,
               p.price AS product_price, p.seller_id, p.name AS product_name
        FROM vouchers v
        LEFT JOIN products p ON p.id = v.product_id
        WHERE v.code = ?
      `).bind(code).first<{ id: number; user_id: string; product_id: number; status: string; applied_price: number | null; product_price: number; seller_id: number; product_name: string }>()
      if (!voucher) return c.json({ success: false, error: 'voucher 없음' }, 404)
      if (voucher.status !== 'unused') {
        return c.json({ success: false, error: `이미 ${voucher.status} 상태` }, 400)
      }
      if (await voucherHasPendingGift(DB, { id: voucher.id })) return c.json({ success: false, code: 'GIFT_PENDING', error: GIFT_PENDING_USE_BLOCKED }, 409) // 🎁 선물 중 잠금
      { const ub = await unusableDateBlock(DB, { productId: voucher.product_id }); if (ub) return c.json({ success: false, code: 'UNUSABLE_DATE', error: ub }, 409) } // 🚫📅 사용 불가 날짜
      { // 🏡 숙소 이용권은 부분 사용 개념이 없다 — 스캔(체크인) 또는 숙소 취소로만.
        const { stayLinkForVoucher, STAY_VOUCHER_CANCEL_ELSEWHERE } = await import('./stay-voucher-unify')
        if (await stayLinkForVoucher(DB, { id: voucher.id })) return c.json({ success: false, code: 'STAY_CANCEL', error: STAY_VOUCHER_CANCEL_ELSEWHERE }, 409)
      }
      // 셀러 권한 — 본인 product 만
      if (userAsAny.type === 'seller' && Number(voucher.seller_id) !== Number(userAsAny.id)) {
        return c.json({ success: false, error: '본인 product 의 voucher 만 처리 가능' }, 403)
      }

      const voucherValue = Number(voucher.applied_price ?? voucher.product_price)
      if (usedAmount > voucherValue) {
        return c.json({ success: false, error: `사용 금액(${usedAmount}원)이 voucher 가치(${voucherValue}원) 초과` }, 400)
      }

      const refundAmount = voucherValue - usedAmount
      // 🧾 2026-11-25: **쓴 만큼** 정산을 적는다(보관금 → 매장 · 유어딜, 스캔 사용과 같은 SSOT). 종전엔 이 라우트만 정산 없이
      //   '사용됨' 으로 닫아 매장 몫이 0 이었다(`voucher-partial-refund-ledger-2026-11-25.test.ts`). 멱등(이용권당 한 번) · fail-soft.
      const settleUsedPart = async (amount: number) => {
        try {
          const { recordVoucherUseSettlement } = await import('../../../worker/utils/voucher-seller-redeem')
          await recordVoucherUseSettlement(DB, { id: voucher.id, applied_price: amount, seller_id: voucher.seller_id, consigned_from_seller_id: null })
        } catch (e) { console.error('[partial-refund settlement]', e) }
      }
      if (refundAmount === 0) {
        // 전액 사용 — 일반 use 와 동일
        const useResult = await DB.prepare(`UPDATE vouchers SET status = 'used', used_at = datetime('now') WHERE id = ? AND status = 'unused' AND ${noPendingGiftSql('vouchers.id')}`).bind(voucher.id).run()
        if (!useResult.meta?.changes) return c.json({ success: false, error: '동시성 충돌' }, 409)
        await settleUsedPart(voucherValue) // 🧾 2026-11-25: 종전엔 '사용됨' 으로만 닫고 정산을 안 적었다(매장 몫 0)
        return c.json({ success: true, data: { used: usedAmount, refunded: 0, message: '전액 사용 처리' } })
      }

      // CAS: unused → used (status atomic)
      const useResult = await DB.prepare(`
        UPDATE vouchers SET status = 'used', used_at = datetime('now')
        WHERE id = ? AND status = 'unused' AND ${noPendingGiftSql('vouchers.id')}
      `).bind(voucher.id).run()
      if (!useResult.meta?.changes) return c.json({ success: false, error: '동시성 충돌' }, 409)

      // 부분 환불 — 유저 user_points 에 차액 환불 + ledger reverse entry
      // 💸 2026-07-05 버킷: 원거래 무상 차감분 우선 무상 복원 (refundDealPoints SSOT).
      // 💳 2026-11-18: 먼저 주문 장부에 적고(이중 환불 방지), 카드 결제는 토스 부분취소(voucher-self-cancel-refund.ts) — 종전엔 카드면 0원을 돌려주고 성공이라 했다.
      const order = await DB.prepare("SELECT o.id, o.payment_method, o.order_number, o.payment_key, o.total_amount, COALESCE(o.deal_used, 0) AS deal_used FROM orders o JOIN vouchers v ON v.order_id = o.id WHERE v.id = ?").bind(voucher.id).first<{ id: number; payment_method: string; order_number: string; payment_key: string | null; total_amount: number; deal_used: number }>()
      const { bookVoucherRefundOnOrder } = await import('../../../worker/utils/order-refund-guards')
      const undoUse = () => DB.prepare("UPDATE vouchers SET status = 'unused', used_at = NULL WHERE id = ? AND status = 'used'").bind(voucher.id).run()
      if (!order || !(await bookVoucherRefundOnOrder(DB, order.id, refundAmount))) { await undoUse(); return c.json({ success: false, error: '이미 환불이 진행된 주문입니다' }, 409) }
      let cardPending = false
      if (order.payment_method !== 'deal_points') {
        const { refundStorePartialCard } = await import('./voucher-self-cancel-refund')
        const r = await refundStorePartialCard(DB, c.env as unknown as { TOSS_SECRET_KEY?: string }, { voucherId: voucher.id, userId: voucher.user_id, orderId: order.id, paymentKey: order.payment_key, dealUsed: order.deal_used, orderTotal: order.total_amount, orderNumber: order.order_number, amount: refundAmount, productName: voucher.product_name })
        if (!r.ok) { await DB.prepare('UPDATE orders SET refunded_amount = MAX(0, COALESCE(refunded_amount, 0) - ?) WHERE id = ?').bind(refundAmount, order.id).run(); await undoUse(); return c.json({ success: false, error: r.error }, 502) }
        cardPending = r.pending
      }
      await settleUsedPart(usedAmount)
      try {
        const isDeal = order.payment_method === 'deal_points'
        if (voucher.user_id) { // 💳 2026-11-18: 카드도 아래 장부·알림을 탄다(돈은 위에서 돌려줬다)
          const { refundDealPoints } = await import('../../../worker/utils/point-buckets')
          if (isDeal) await refundDealPoints(DB, {
            userId: voucher.user_id,
            amount: refundAmount,
            ref: order?.order_number || null,
            type: 'refund',
            description: `부분 환불 (사용 ${usedAmount}원/${voucherValue}원): ${reason || code}`,
          })

          // 🧾 2026-11-25: 환불분은 **보관금 → 구매자** 다. 종전엔 `seller → user` 로 적어, 받은 적 없는 돈을 매장 받을 돈에서 뺐다
          //   (10,000원 중 6,000원 사용 → 매장 장부 −4,000원). 쓴 만큼의 정산은 위 `settleUsedPart`.
          try {
            await recordLedger(DB, {
              event_type: 'partial_refund',
              reference_id: `voucher-${voucher.id}`,
              amount: refundAmount,
              debit_account: 'platform:escrow',
              credit_account: `user:${voucher.user_id}`,
              metadata: { voucher_id: voucher.id, code, used_amount: usedAmount, total_value: voucherValue, reason: reason || null },
            })
          } catch (e) { if (import.meta.env?.DEV) console.warn('[partial-refund ledger]', e) }

          // 유저 push
          // 🏁 2026-06-11 (응답 경로 부수효과 전수조사): 외부 푸시 호출 — 응답 후 실행(waitUntil).
          //   블록 내용/에러처리 불변 — 실행 시점만 이동. ctx 없으면(테스트) 기존처럼 동기 실행.
          {
            const _bg = async () => {
            try {
              const { sendSystemPush } = await import('../../../lib/system-push')
              await sendSystemPush(c.env, 'user', voucher.user_id, {
                title: '부분 환불 완료',
                body: `사용 ${usedAmount.toLocaleString()}원 / 환불 ${refundAmount.toLocaleString()}${isDeal ? '딜' : '원(카드)'}`,
                url: '/user/profile', tag: `partial-refund-${voucher.id}`,
              })
            } catch { /* ignore */ }
            }
            let _deferred = false
            try { if (c.executionCtx?.waitUntil) { c.executionCtx.waitUntil(_bg()); _deferred = true } } catch { /* no ctx */ }
            if (!_deferred) await _bg()
          }

          // 환불 완료 알림톡 (통합 헬퍼 — 취소/부분환불 공통)
          c.executionCtx?.waitUntil(
            // 💳 2026-11-25: 카드 취소가 아직 대기 중이면 "환불 완료" 라고 말하지 않는다(돈이 안 돌아갔다).
            cardPending ? Promise.resolve() : sendRefundAlimtalk(c.env as unknown as Record<string, unknown>, DB, voucher.user_id, voucher.product_name, refundAmount, `voucher:${voucher.id}:partial`)
          )
        }
      } catch (e) { console.error('[partial-refund]', e) }

      return c.json({
        success: true,
        data: { used: usedAmount, refunded: refundAmount, message: `${usedAmount}원 사용, ${refundAmount}원 환불${cardPending ? ' (카드 환불 처리 중)' : ''}` },
      })
    }
  )

  // ── POST /store-stats/:productId — 사장님 통계 (PIN/Magic Link 인증) ──
  // 🛡️ 조회 전 PIN 검증 필수 + rate limit (PIN brute force 방어).
  // 🛡️ Magic Link 토큰(?t=...) 도 허용 — 사장님이 알림톡 링크로 무인증 진입.
  router.post(
    '/store-stats/:productId',
    rateLimit({ action: 'store_stats_pin', max: 5, windowSec: 300 }),
    async (c) => {
      const { DB } = c.env
      await ensureTables(DB)
      const productIdRaw = c.req.param('productId')
      const productIdNum = Number(productIdRaw)
      if (!Number.isFinite(productIdNum) || productIdNum <= 0 || !Number.isInteger(productIdNum)) {
        return c.json({ success: false, error: '잘못된 상품 ID 입니다' }, 400)
      }
      const productId = productIdNum
      const tokenFromQuery = c.req.query('t')?.trim() || ''
      let pin = ''
      try {
        const body = await c.req.json<{ pin?: string }>()
        pin = (body?.pin || '').trim()
      } catch { /* GET-style 호환: body 없을 수 있음 */ }

      // 인증 방식: token 우선, 없으면 PIN
      if (!tokenFromQuery && (!pin || pin.length < 4)) {
        return c.json({ success: false, error: '인증 토큰 또는 PIN(4자 이상)이 필요합니다' }, 400)
      }

      try {
        // 🛡️ CAS 패턴: token/PIN 검증과 조회를 한 번에 (timing attack 방어)
        type StoreStatsProduct = Pick<GroupBuyProductRow, 'id' | 'name' | 'seller_id' | 'restaurant_name'>
        const product = tokenFromQuery
          ? await DB.prepare(
              `SELECT id, name, seller_id, restaurant_name FROM products WHERE id = ? AND category IN (${VOUCHER_CATEGORY_SQL_IN}) AND store_owner_token = ?`
            ).bind(productId, tokenFromQuery).first<StoreStatsProduct>()
          : await DB.prepare(
              `SELECT id, name, seller_id, restaurant_name FROM products WHERE id = ? AND category IN (${VOUCHER_CATEGORY_SQL_IN}) AND store_verify_pin = ?`
            ).bind(productId, pin).first<StoreStatsProduct>()

        if (!product) {
          // 상품 없음 vs 인증 실패 구분하지 않음 (enumeration 방어)
          return c.json({ success: false, error: '상품을 찾을 수 없거나 인증이 올바르지 않습니다' }, 403)
        }

        // 🩸 2026-12-25 — 종전 조건은 식사(`meal_voucher`)만이라 뷰티·숙소·생활 이용권 사장님은 받은 링크가 403 이었다.
        const stats = await DB.prepare(`
          SELECT
            COUNT(*) as total_vouchers,
            SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) as used,
            SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END) as unused,
            SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) as expired
          FROM vouchers WHERE product_id = ?
        `).bind(productId).first<{ total_vouchers: number; used: number; unused: number; expired: number }>()

        return c.json({
          success: true,
          data: {
            product_name: product.name,
            restaurant_name: product.restaurant_name,
            total_vouchers: stats?.total_vouchers || 0,
            used: stats?.used || 0,
            unused: stats?.unused || 0,
            expired: stats?.expired || 0,
            seller_id: product.seller_id ?? null, // [손님 QR 찍기] 가 이 매장 계산대로 간다(권한은 좌석 발급이 판정)
          },
        })
      } catch {
        return c.json({ success: false, error: '통계 조회 실패' }, 500)
      }
    }
  )
}
