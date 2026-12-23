/**
 * 🛡️ 2026-05-16: 셀러 마케팅(소개자 차단) + 소개자 정산 API. 라우터 5개는 파일 하단 export 참조.
 * ⚠️ 2026-08-26: 여기 있던 엔드포인트 목록은 **6개만 적혀 실제(15+)와 어긋나** 지웠다(오도 방지).
 */

import { Hono } from 'hono'
import { swallow } from '../../../worker/utils/swallow'
import type { Env } from '@/worker/types/env'
import { requireSeller, requireAuth, optionalAuth } from '@/worker/middleware/auth'
import type { AuthUser } from '@/worker/middleware/auth'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { dealPctForDisplay } from '@/features/agency-console/api/agency-influencer-deals' // 🤝💰 2026-11-11 표시도 결제와 같은 순서
import { ensureInfluencerProfileTable, parseChannels, maxFollowers, parseJsonList } from '@/worker/utils/influencer-profile'
import { intParam } from '@/shared/pagination'
import { registerDiscoveryRoutes } from './marketing/discovery'
import { checkStoreInfluencerPct } from '@/worker/utils/broker-share' // 🎯 2026-10-10: 딜 % 검증 SSOT(90 · 매장 상한 · 중개사 몫 합)
import { registerAdminPayoutRoutes } from './marketing/payouts'
import { registerCollabCodeRoutes } from './marketing/collab-codes'; import { registerTaxIdRoutes } from './marketing/tax-id'; import { registerOverseasPayeeRoutes } from './marketing/overseas' // 🪪 주민번호(간이지급명세서) · 🌍 해외 거주 소개자
import { resolveCommissionPayoutDay } from '@/shared/commission-payout-day'
import { listDealRequests, listStoreDeals } from './marketing/deal-list'
import { notifyDeal } from './marketing/deal-notify' // 🔔 2026-12-22 단계가 바뀌면 상대에게 알린다

// 🛡️ 2026-05-20: Hono `c.get('user'/'seller')` 가 ContextVariableMap 미선언으로 'never' 가 됨.
//   각 미들웨어 (requireAuth/requireSeller) 가 ctx 에 박는 형태를 Variables 로 명시.
type MarketingVars = {
  user?: { id: string | number; email?: string }
  seller?: { id: number; email?: string }
}
const sellerApp = new Hono<{ Bindings: Env; Variables: MarketingVars }>()
const influencerApp = new Hono<{ Bindings: Env; Variables: MarketingVars }>()
const adminApp = new Hono<{ Bindings: Env; Variables: MarketingVars }>()
const discoverApp = new Hono<{ Bindings: Env; Variables: MarketingVars }>()

sellerApp.use('*', requireSeller())
influencerApp.use('*', requireAuth())
// 🔓 2026-08-27 (대표 — "비로그인도 둘러는 볼 수 있게 해야지, 결제 단계에서 로그인을 하게하거나"):
//   `requireAuth()` → `optionalAuth()`. 이 카탈로그는 **소개할 매장을 둘러보는 화면**이지 돈이 오가는
//   자리가 아니다. 로그인 벽을 세우면 "어떤 매장이 있고 딜을 맺으면 소개비를 받는다"를 보여 줄 기회가
//   사라진다 — 그게 가입 유인인데.
//   ⚠️ 로그인해야만 `my_deal_pct` 가 채워진다(비로그인은 전부 null → 화면이 로그인을 유도).
//      응답의 `authed` 플래그가 그 구분을 실어 보내므로 비로그인자가 "나에게 딜이 없다"로 오해하지 않는다.
//   🩸 2026-08-27 정정: 어제 라우트에 `optionalAuth()` 를 달아 놓고 "열었다"고 적었는데, **여기 상위
//      미들웨어가 먼저 401 을 내서** 실제로는 안 열려 있었다. 라우터 레벨을 고치는 것이 진짜 수정이다.
discoverApp.use('*', optionalAuth())
// adminApp 은 라우터에서 requireAdmin 적용 (worker/index.ts 마운트 시)

function getSellerId(c: { get: (k: string) => unknown }): number {
  return Number((c.get('user') as AuthUser).id)
}

// ───────── 셀러 측 ─────────

// 🛡️ 2026-05-16: 매장 매출 실시간 대시보드 — 오늘/이번주/이번달 + voucher 사용률 + 인플 referral 비중
sellerApp.get('/realtime-stats', async (c) => {
  const sellerId = getSellerId(c)
  const DB = c.env.DB

  // 1) 매출 (오늘 / 7일 / 30일) — orders 테이블 기반
  const today = await DB.prepare(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS amt
     FROM orders WHERE seller_id = ? AND status = 'PAID'
       AND DATE(created_at) = DATE('now', 'localtime')`
  ).bind(sellerId).first<{ cnt: number; amt: number }>().catch(() => ({ cnt: 0, amt: 0 }))

  const week = await DB.prepare(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS amt
     FROM orders WHERE seller_id = ? AND status = 'PAID'
       AND created_at >= datetime('now', '-7 days')`
  ).bind(sellerId).first<{ cnt: number; amt: number }>().catch(() => ({ cnt: 0, amt: 0 }))

  const month = await DB.prepare(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS amt
     FROM orders WHERE seller_id = ? AND status = 'PAID'
       AND created_at >= datetime('now', '-30 days')`
  ).bind(sellerId).first<{ cnt: number; amt: number }>().catch(() => ({ cnt: 0, amt: 0 }))

  // 2) voucher 사용률 (지난 30일 발급 voucher 중 사용된 비율)
  const voucherStats = await DB.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN v.status = 'used' THEN 1 ELSE 0 END) AS used,
       SUM(CASE WHEN v.status = 'expired' THEN 1 ELSE 0 END) AS expired,
       SUM(CASE WHEN v.status = 'unused' THEN 1 ELSE 0 END) AS unused
     FROM vouchers v
     JOIN products p ON p.id = v.product_id
     WHERE p.seller_id = ? AND v.created_at >= datetime('now', '-30 days')`
  ).bind(sellerId).first<{ total: number; used: number; expired: number; unused: number }>().catch(() => ({ total: 0, used: 0, expired: 0, unused: 0 }))

  // 3) 인플 referral 매출 비중 (지난 30일)
  const referralStats = await DB.prepare(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(commission_amount), 0) AS total_commission
     FROM influencer_attributions
     WHERE seller_id = ? AND created_at >= datetime('now', '-30 days') AND status != 'clawed_back'`
  ).bind(sellerId).first<{ cnt: number; total_commission: number }>().catch(() => ({ cnt: 0, total_commission: 0 }))

  // 4) 최근 사용 voucher 10개 (실시간 활동 표시)
  const recentUses = await DB.prepare(
    `SELECT v.id, v.code, v.used_at, p.name AS product_name, v.applied_price
     FROM vouchers v
     JOIN products p ON p.id = v.product_id
     WHERE p.seller_id = ? AND v.status = 'used'
     ORDER BY v.used_at DESC LIMIT 10`
  ).bind(sellerId).all().catch(() => ({ results: [] as any[] }))

  // 5) 일별 매출 추세 (지난 14일)
  const daily = await DB.prepare(
    `SELECT DATE(created_at) AS d, COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS amt
     FROM orders WHERE seller_id = ? AND status = 'PAID'
       AND created_at >= datetime('now', '-14 days')
     GROUP BY DATE(created_at) ORDER BY d DESC`
  ).bind(sellerId).all().catch(() => ({ results: [] as any[] }))

  return c.json({
    success: true,
    data: {
      today, week, month,
      voucher_stats: voucherStats,
      referral_stats: referralStats,
      recent_uses: recentUses.results || [],
      daily: daily.results || [],
    },
  })
})

sellerApp.get('/me', async (c) => {
  const sellerId = getSellerId(c)
  const DB = c.env.DB
  const seller = await DB.prepare(
    "SELECT COALESCE(marketing_enabled, 1) AS marketing_enabled FROM sellers WHERE id = ?"
  ).bind(sellerId).first<{ marketing_enabled: number }>().catch(() => null)

  const blocked = await DB.prepare(
    `SELECT b.influencer_id, b.reason, b.blocked_at, u.name, u.handle
     FROM seller_blocked_influencers b LEFT JOIN users u ON u.id = CAST(b.influencer_id AS INTEGER)
     WHERE b.seller_id = ? AND b.unblocked_at IS NULL
     ORDER BY b.blocked_at DESC
     LIMIT 100`
  ).bind(sellerId).all().catch(() => ({ results: [] }))

  // 최근 30일 referral attributions
  const recent = await DB.prepare(
    `SELECT a.influencer_id, COUNT(*) AS count, SUM(a.commission_amount) AS total_commission, u.name, u.handle
     FROM influencer_attributions a LEFT JOIN users u ON u.id = CAST(a.influencer_id AS INTEGER)
     WHERE a.seller_id = ? AND a.created_at >= datetime('now', '-30 days')
     GROUP BY a.influencer_id
     ORDER BY total_commission DESC
     LIMIT 50`
  ).bind(sellerId).all().catch(() => ({ results: [] }))

  return c.json({
    success: true,
    data: {
      marketing_enabled: Number(seller?.marketing_enabled ?? 1) === 1,
      blocked: blocked.results || [],
      recent: recent.results || [],
    },
  })
})

sellerApp.post('/toggle', async (c) => {
  const sellerId = getSellerId(c)
  const body = await c.req.json<{ enabled: boolean }>().catch(() => ({ enabled: true }))
  const val = body.enabled ? 1 : 0
  try {
    await c.env.DB.prepare("ALTER TABLE sellers ADD COLUMN marketing_enabled INTEGER DEFAULT 1").run()
  } catch { /* exists */ }
  await c.env.DB.prepare("UPDATE sellers SET marketing_enabled = ? WHERE id = ?").bind(val, sellerId).run()
  return c.json({ success: true, marketing_enabled: !!val })
})

sellerApp.post('/block', async (c) => {
  const sellerId = getSellerId(c)
  const body = await c.req.json<{ influencer_id: string; reason: string }>().catch(() => ({ influencer_id: '', reason: '' }))
  const influencerId = String(body.influencer_id || '').trim()
  const reason = String(body.reason || '').trim().slice(0, 200)
  if (!influencerId || !/^[a-zA-Z0-9_\-:]{1,64}$/.test(influencerId)) {
    return c.json({ success: false, error: 'invalid influencer_id' }, 400)
  }
  if (!reason) return c.json({ success: false, error: '차단 사유 필수' }, 400)
  await c.env.DB.prepare(
    `INSERT INTO seller_blocked_influencers (seller_id, influencer_id, reason)
     VALUES (?, ?, ?)
     ON CONFLICT(seller_id, influencer_id) DO UPDATE SET
       reason = excluded.reason, blocked_at = datetime('now'), unblocked_at = NULL`
  ).bind(sellerId, influencerId, reason).run()
  return c.json({ success: true })
})

sellerApp.post('/unblock', async (c) => {
  const sellerId = getSellerId(c)
  const body = await c.req.json<{ influencer_id: string }>().catch(() => ({ influencer_id: '' }))
  const influencerId = String(body.influencer_id || '').trim()
  if (!influencerId) return c.json({ success: false, error: 'invalid' }, 400)
  await c.env.DB.prepare(
    "UPDATE seller_blocked_influencers SET unblocked_at = datetime('now') WHERE seller_id = ? AND influencer_id = ? AND unblocked_at IS NULL"
  ).bind(sellerId, influencerId).run()
  return c.json({ success: true })
})

// ───────── 인플루언서 측 ─────────

influencerApp.get('/me', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  const DB = c.env.DB
  const balance = await DB.prepare(
    `SELECT pending_amount, available_amount, total_paid_out,
            business_number, tax_type, bank_name, bank_account, account_holder, payout_method, ranking_public
     FROM influencer_balances WHERE influencer_id = ?`
  ).bind(userId).first().catch(() => null)

  const recent = await DB.prepare(
    `SELECT a.id, a.order_id, a.product_id, a.seller_id, a.commission_amount, a.status,
            a.created_at, a.available_at, a.paid_at,
            p.name AS product_name, COALESCE(s.business_name, s.name) AS seller_name
     FROM influencer_attributions a
     LEFT JOIN products p ON p.id = a.product_id
     LEFT JOIN sellers s ON s.id = a.seller_id
     WHERE a.influencer_id = ?
     ORDER BY a.created_at DESC
     LIMIT 50`
  ).bind(userId).all().catch(() => ({ results: [] }))

  // 💡 2026-07-11 (flip 체크리스트 D1 선반영 — additive): 재원 스위치를 함께 반환해
  //   클라 프레이밍을 게이트('platform' 기본 = 현행 문구 불변, 'owner' = 매장 promo 재원 문구).
  //   fail-soft — 이 read 가 실패해도 정산 응답을 절대 막지 않음 (agency-delegation.routes.ts 패턴).
  //   🔒 2026-09-16 사용 확인 게이트도 **같은 이유로** 함께 — 안 내려주면 보류 라벨이 "환불기간 (대기)" 로 굳어 게이트가 켜진 뒤엔 거짓말이 된다(`payout-use-gate.ts`). 같은 테이블이라 한 번에 읽는다(2왕복 → 1왕복).
  const st = await DB.prepare(`SELECT key, value FROM platform_settings WHERE key IN ('promo_funding_source','payout_requires_voucher_use','commission_payout_day','influencer_deal_bonus_pct','influencer_payout_min')`).all<{ key: string; value: string }>().catch(() => ({ results: [] as { key: string; value: string }[] }))
  const setting = (k: string) => (st.results || []).find((r) => r.key === k)?.value
  return c.json({
    success: true, data: {
      balance: balance || { pending_amount: 0, available_amount: 0, total_paid_out: 0 },
      recent: recent.results || [],
      funding_source: setting('promo_funding_source') || 'platform',
      requires_voucher_use: setting('payout_requires_voucher_use') === 'true',
      payout_min: Number(setting('influencer_payout_min')) || 100_000, // 현금 송금 최소액 — 지급 cron(`influencer-payout.ts`)과 같은 설정·같은 기본값. 딜로 받으면 적용 안 됨
      payout_day: resolveCommissionPayoutDay(setting('commission_payout_day')), deal_bonus_pct: Math.max(0, Number(setting('influencer_deal_bonus_pct') ?? 0) || 0), // 📅 2026-11-03 월 정산일(기본 10) — 화면 '다음 지급일'과 같은 값 · 💎 2026-11-25 deal_bonus_pct: 화면이 '딜 +20%' 를 상수로 적어 설정(0)과 달랐다
    },
  })
})

// 🛡️ 2026-05-16: 본인 ranking 조회 (지역별 / 전국)
influencerApp.get('/my-rank', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  const DB = c.env.DB
  // 이번 달 commission 기준 ranking (단순화)
  try {
    const all = await DB.prepare(
      `SELECT influencer_id, COALESCE(SUM(commission_amount), 0) AS total
       FROM influencer_attributions
       WHERE status != 'clawed_back'
         AND created_at >= datetime('now', 'start of month')
       GROUP BY influencer_id
       ORDER BY total DESC`
    ).all<{ influencer_id: string; total: number }>().catch(() => ({ results: [] as any[] }))
    const rank = (all.results || []).findIndex(r => r.influencer_id === userId) + 1
    const my = (all.results || []).find(r => r.influencer_id === userId)
    return c.json({
      success: true,
      data: {
        national_rank: rank > 0 ? rank : null,
        national_total_participants: (all.results || []).length,
        my_commission: my?.total ?? 0,
      },
    })
  } catch {
    return c.json({ success: false }, 503)
  }
})

influencerApp.put('/me', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  // 🛡️ 2026-05-20: `.catch(() => ({}))` 가 T | {} 로 추론되어 모든 필드 접근 시 TS2339.
  //   해결: `({}) as T` 로 단언 → 호출처에서 그대로 destructure.
  type MeBody = {
    business_number?: string
    tax_type?: 'business_income' | 'other_income' | 'unreported'
    bank_name?: string
    bank_account?: string
    account_holder?: string
    payout_method?: 'cash' | 'deal'
    ranking_public?: boolean
  }
  const body = await c.req.json<MeBody>().catch(() => ({} as MeBody))

  // 사업자번호 형식 (10자리 숫자, 선택)
  if (body.business_number && !/^\d{10}$/.test(body.business_number.replace(/-/g, ''))) {
    return c.json({ success: false, error: '사업자번호는 10자리 숫자' }, 400)
  }
  // tax_type whitelist
  if (body.tax_type && !['business_income', 'other_income', 'unreported'].includes(body.tax_type)) {
    return c.json({ success: false, error: 'invalid tax_type' }, 400)
  }
  // payout_method whitelist
  if (body.payout_method && !['cash', 'deal'].includes(body.payout_method)) {
    return c.json({ success: false, error: 'invalid payout_method' }, 400)
  }
  // 계좌번호 (숫자 + 하이픈만)
  if (body.bank_account && !/^[\d-]{5,30}$/.test(body.bank_account)) {
    return c.json({ success: false, error: '잘못된 계좌번호 형식' }, 400)
  }

  // UPSERT
  const existing = await c.env.DB.prepare("SELECT influencer_id FROM influencer_balances WHERE influencer_id = ?").bind(userId).first().catch(() => null)
  if (!existing) {
    await c.env.DB.prepare(
      // 🩸 2026-12-22 — 첫 저장에서 '받는 방법'·'이름 공개' 를 버렸다. 딜을 골라도 현금으로 남았다.
      `INSERT INTO influencer_balances (influencer_id, business_number, tax_type, bank_name, bank_account, account_holder, payout_method, ranking_public, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
    ).bind(
      userId,
      body.business_number || null,
      body.tax_type || 'business_income', // 💸 2026-11-18 SSOT 기본값 3.3%(tax-withholding.ts) — 종전 other_income(8.8%)
      body.bank_name || null,
      body.bank_account || null,
      body.account_holder || null,
      body.payout_method || 'cash',
      body.ranking_public === false ? 0 : 1,
    ).run()
  } else {
    const sets: string[] = []
    const binds: unknown[] = []
    if (body.business_number !== undefined) { sets.push('business_number = ?'); binds.push(body.business_number || null) }
    if (body.tax_type !== undefined) { sets.push('tax_type = ?'); binds.push(body.tax_type) }
    if (body.bank_name !== undefined) { sets.push('bank_name = ?'); binds.push(body.bank_name || null) }
    if (body.bank_account !== undefined) { sets.push('bank_account = ?'); binds.push(body.bank_account || null) }
    if (body.account_holder !== undefined) { sets.push('account_holder = ?'); binds.push(body.account_holder || null) }
    if (body.payout_method !== undefined) { sets.push('payout_method = ?'); binds.push(body.payout_method) }
    if (body.ranking_public !== undefined) { sets.push('ranking_public = ?'); binds.push(body.ranking_public ? 1 : 0) }
    if (sets.length === 0) return c.json({ success: false, error: 'nothing to update' }, 400)
    sets.push("updated_at = datetime('now')")
    binds.push(userId)
    await c.env.DB.prepare(`UPDATE influencer_balances SET ${sets.join(', ')} WHERE influencer_id = ?`).bind(...binds).run()
  }
  return c.json({ success: true })
})

// ───────── 매장 ↔ 인플 협업 deal (Phase 2) ─────────

// 매장이 인플에게 우대 commission 제안
sellerApp.post('/deals/propose', rateLimit({ action: 'deal_propose', max: 30, windowSec: 3600 }), async (c) => {
  const sellerId = getSellerId(c)
  const body = await c.req.json<{ influencer_id: string; commission_pct: number; ends_at?: string; message?: string; requires_content_proof?: unknown }>().catch(() => ({} as any))
  const influencerId = String(body.influencer_id || '').trim()
  const pct = Number(body.commission_pct)
  if (!influencerId || !/^[a-zA-Z0-9_\-:]{1,64}$/.test(influencerId)) {
    return c.json({ success: false, error: 'invalid influencer_id' }, 400)
  }
  // 🛑 2026-08-30 대표 *"자동분은 빼줘"* — 딜 % 에 플랫폼 캡을 걸지 않는다.
  //
  //   `max_influencer_commission_pct`(라이브 2) 는 원래 **자동분**(플랫폼이 얹어 주던 몫)의
  //   상한이었다. 그런데 이 제안 화면이 그 값으로 **딜 % 까지** 막고 있었다. 결과: 매장이
  //   "10% 드릴게요" 를 넣으면 400. 정산 쪽은 2026-08-22 대표 결정으로 이미 딜을 90까지
  //   인정하는데(`calcInfluencerCommissionPct`), 계약을 맺는 문이 2 에서 잠겨 있어
  //   **딜 계약이 라이브에 한 건도 없었다.**
  //
  //   딜은 매장 지갑에서 나가는 매장의 자기 결정이다. 90 은 정책이 아니라 입력 검증선
  //   (100% 를 넘겨 매장이 역마진 나는 값 차단) — 정산 쪽 clamp 와 같은 값이다.
  const pv = await checkStoreInfluencerPct(c.env.DB, sellerId, body.commission_pct)
  if (!pv.ok) return c.json({ success: false, error: pv.error }, 400)
  // 🎬 WP-B: 콘텐츠 인증 조건. 1 이면 인플 링크제출→매장 승인 시 발효(status='active'). proof_status
  //   'pending' 으로 시작해 propose 만으로는 발효 안 됨(기존 무조건부 흐름과 격리).
  const requiresProof = body.requires_content_proof === true || body.requires_content_proof === 1 || body.requires_content_proof === '1' ? 1 : 0
  await c.env.DB.prepare(
    `INSERT INTO seller_influencer_deals (seller_id, influencer_id, commission_pct, ends_at, status, proposed_by, message, requires_content_proof, proof_status)
     VALUES (?, ?, ?, ?, 'proposed', 'seller', ?, ?, ?)
     ON CONFLICT(seller_id, influencer_id) DO UPDATE SET
       commission_pct = excluded.commission_pct,
       ends_at = excluded.ends_at,
       status = 'proposed',
       proposed_by = 'seller',
       message = excluded.message,
       requires_content_proof = excluded.requires_content_proof,
       proof_url = NULL,
       proof_status = excluded.proof_status,
       created_at = datetime('now'),
       responded_at = NULL`
  ).bind(sellerId, influencerId, pct, body.ends_at || null, body.message || null, requiresProof, requiresProof ? 'pending' : null).run()
  await notifyDeal(c, 'seller_proposed', { sellerId, influencerId })
  return c.json({ success: true })
})

// 🎬 WP-B: 인플이 매장의 조건부 제안에 콘텐츠 링크 제출(=수락). status 는 'proposed' 유지 —
//   발효는 매장 승인(approve-proof)에서만. (기존엔 매장→인플 제안 수락 API 부재 = 이 자리를 채움.)
influencerApp.post('/deals/:id/submit-proof', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  const dealId = Number(c.req.param('id'))
  const body = await c.req.json<{ proof_url?: string }>().catch(() => ({} as { proof_url?: string }))
  const url = String(body.proof_url || '').trim()
  if (!/^https:\/\/[^\s]{5,500}$/i.test(url)) return c.json({ success: false, error: '유효한 https 콘텐츠 링크가 필요합니다' }, 400)
  const r = await c.env.DB.prepare(
    `UPDATE seller_influencer_deals SET proof_url = ?, proof_status = 'submitted', responded_at = datetime('now')
     WHERE id = ? AND influencer_id = ? AND proposed_by = 'seller' AND requires_content_proof = 1
       AND status = 'proposed' AND COALESCE(proof_status,'') IN ('pending','rejected')`
  ).bind(url, dealId, userId).run().catch(() => null)
  if (!r || !r.meta?.changes) return c.json({ success: false, error: '제출 가능한 제안이 없습니다' }, 404)
  await notifyDeal(c, 'proof_submitted', dealId)
  return c.json({ success: true })
})

// 🎬 WP-B: 인플이 자기에게 온 우대 제안 목록(콘텐츠 인증 상태 포함). submit-proof 대상 노출용.
influencerApp.get('/deals', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  const { results } = await c.env.DB.prepare(
    `SELECT id, seller_id, commission_pct, ends_at, status, proposed_by, message, created_at, responded_at,
            requires_content_proof, proof_url, proof_status
     FROM seller_influencer_deals WHERE influencer_id = ?
     ORDER BY created_at DESC LIMIT 100`
  ).bind(userId).all().catch(() => ({ results: [] as any[] }))
  return c.json({ success: true, data: results || [] })
})

/** 🎁 표시 전용 — 이 이용권 상세에 "내 링크로 팔리면 N%" 를 띄울지. 결제와 같은 순서(🤝 2026-11-11 `?product_id=` 면 에이전시 계약 먼저). */
influencerApp.get('/deal-for-seller/:sellerId', async (c) => {
  const pct = await dealPctForDisplay(c.env.DB, Number(c.req.param('sellerId')), Number(c.req.query('product_id')), String((c.get('user') as AuthUser).id))
  return c.json({ success: true, data: pct == null ? { active: false } : { active: true, commission_pct: pct } })
})

// 🎬 WP-B: 매장이 인플 콘텐츠 인증 검토 → 승인 시 발효(status='active'). CAS(이중승인 방지).
//   이 UPDATE 가 우대율 발효 트리거 — 이후 판매분만 우대율(판매쿼리 status='active' 게이트), 소급 없음.
sellerApp.post('/deals/:id/approve-proof', async (c) => {
  const sellerId = getSellerId(c)
  const dealId = Number(c.req.param('id'))
  const body = await c.req.json<{ action: 'approve' | 'reject' }>().catch(() => ({ action: 'reject' as const }))
  if (body.action === 'approve') {
    const r = await c.env.DB.prepare(
      `UPDATE seller_influencer_deals SET status = 'active', proof_status = 'approved', responded_at = datetime('now')
       WHERE id = ? AND seller_id = ? AND requires_content_proof = 1 AND proof_status = 'submitted'`
    ).bind(dealId, sellerId).run().catch(() => null)
    if (!r || !r.meta?.changes) return c.json({ success: false, error: '승인 가능한 제출이 없습니다' }, 404)
    await notifyDeal(c, 'proof_approved', dealId)
    return c.json({ success: true, status: 'active' })
  }
  const r = await c.env.DB.prepare(
    `UPDATE seller_influencer_deals SET proof_status = 'rejected', responded_at = datetime('now')
     WHERE id = ? AND seller_id = ? AND proof_status = 'submitted'`
  ).bind(dealId, sellerId).run().catch(() => null)
  if (!r || !r.meta?.changes) return c.json({ success: false, error: '반려 가능한 제출이 없습니다' }, 404)
  await notifyDeal(c, 'proof_rejected', dealId)
  return c.json({ success: true, status: 'rejected' })
})

sellerApp.get('/deals', async (c) => {
  const sellerId = getSellerId(c)
  return c.json({ success: true, data: await listStoreDeals(c.env.DB, sellerId) })
})
sellerApp.get('/deals/requests', async (c) => c.json({ success: true, data: await listDealRequests(c.env.DB, getSellerId(c)) }))

sellerApp.post('/deals/:id/respond', async (c) => {
  const sellerId = getSellerId(c)
  const dealId = Number(c.req.param('id'))
  const body = await c.req.json<{ action: 'accept' | 'reject' }>().catch(() => ({ action: 'reject' as const }))
  const newStatus = body.action === 'accept' ? 'active' : 'rejected'
  const result = await c.env.DB.prepare(
    `UPDATE seller_influencer_deals SET status = ?, responded_at = datetime('now')
     WHERE id = ? AND seller_id = ? AND status = 'proposed' AND proposed_by IN ('influencer', 'code')
       AND COALESCE(requires_content_proof, 0) = 0`
  ).bind(newStatus, dealId, sellerId).run()
  if (!result.meta?.changes) return c.json({ success: false, error: '이미 처리했거나 없는 제안이에요' }, 404)
  await notifyDeal(c, newStatus === 'active' ? 'seller_accepted' : 'seller_rejected', dealId)
  return c.json({ success: true, status: newStatus })
})

// 인플이 매장에 우대 협업 신청
influencerApp.post('/deals/propose', rateLimit({ action: 'deal_propose', max: 30, windowSec: 3600 }), async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  const body = await c.req.json<{ seller_id: number; commission_pct: number; ends_at?: string; message?: string }>().catch(() => ({} as any))
  const sellerId = Number(body.seller_id)
  const pct = Number(body.commission_pct)
  if (!Number.isFinite(sellerId) || sellerId <= 0) return c.json({ success: false, error: 'invalid seller_id' }, 400)
  // 🛑 2026-08-30: 매장측 propose 와 같은 검증선(위 주석 참조). 캡이 아니라 입력 검증이다.
  const pv = await checkStoreInfluencerPct(c.env.DB, sellerId, body.commission_pct); if (!pv.ok) return c.json({ success: false, error: pv.error }, 400)
  // 🛡️ 전수조사 HIGH fix: 매장의 *조건부* 제안(requires_content_proof=1)을 인플 재-propose 가
  //   덮어쓰지 못하게 DO UPDATE 에 WHERE 가드 — 이전엔 proposed_by 만 'influencer' 로 뒤집혀
  //   /respond(무조건부 수락 경로)로 콘텐츠 인증 없이 발효되는 백도어가 있었음.
  const upsert = await c.env.DB.prepare(
    `INSERT INTO seller_influencer_deals (seller_id, influencer_id, commission_pct, ends_at, status, proposed_by, message)
     VALUES (?, ?, ?, ?, 'proposed', 'influencer', ?)
     ON CONFLICT(seller_id, influencer_id) DO UPDATE SET
       commission_pct = excluded.commission_pct, ends_at = excluded.ends_at, status = 'proposed', proposed_by = 'influencer',
       message = excluded.message, created_at = datetime('now'), responded_at = NULL
     WHERE COALESCE(seller_influencer_deals.requires_content_proof, 0) = 0`
  ).bind(sellerId, userId, pct, body.ends_at || null, body.message || null).run()
  if (upsert.meta.changes === 0) {
    return c.json({ success: false, error: '매장의 조건부(콘텐츠 인증) 제안이 진행 중입니다 — 정산 페이지에서 링크를 제출해주세요' }, 409)
  }
  await notifyDeal(c, 'influencer_proposed', { sellerId, influencerId: userId })
  return c.json({ success: true })
})

// 🛡️ 2026-05-16: 인플루언서 성과표 — referral 매출 / 전환율 / 매장별 ranking / 일별 추세
influencerApp.get('/analytics', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  const DB = c.env.DB

  // 1) 총 commission (status 별)
  const summary = await DB.prepare(
    `SELECT
       COUNT(*) AS total_attributions,
       COALESCE(SUM(CASE WHEN status = 'pending' THEN commission_amount ELSE 0 END), 0) AS pending,
       COALESCE(SUM(CASE WHEN status = 'available' THEN commission_amount ELSE 0 END), 0) AS available,
       COALESCE(SUM(CASE WHEN status = 'paid' THEN commission_amount ELSE 0 END), 0) AS paid,
       COALESCE(SUM(CASE WHEN status = 'clawed_back' THEN commission_amount ELSE 0 END), 0) AS clawed_back,
       COALESCE(SUM(commission_amount), 0) AS total
     FROM influencer_attributions WHERE influencer_id = ?`
  ).bind(userId).first().catch(() => null)

  // 2) 매장별 ranking (Top 10)
  const topSellers = await DB.prepare(
    `SELECT a.seller_id, s.name AS seller_name,
            COUNT(*) AS attribution_count,
            COALESCE(SUM(a.commission_amount), 0) AS total_commission
     FROM influencer_attributions a
     LEFT JOIN sellers s ON s.id = a.seller_id
     WHERE a.influencer_id = ? AND a.status != 'clawed_back'
     GROUP BY a.seller_id
     ORDER BY total_commission DESC
     LIMIT 10`
  ).bind(userId).all().catch(() => ({ results: [] as any[] }))

  // 3) 일별 추세 (지난 30일)
  const daily = await DB.prepare(
    `SELECT DATE(created_at) AS d, COUNT(*) AS cnt, COALESCE(SUM(commission_amount), 0) AS amt
     FROM influencer_attributions
     WHERE influencer_id = ? AND created_at >= datetime('now', '-30 days')
     GROUP BY DATE(created_at)
     ORDER BY d DESC`
  ).bind(userId).all().catch(() => ({ results: [] as any[] }))

  // 4) Top product
  const topProducts = await DB.prepare(
    `SELECT a.product_id, p.name AS product_name, p.restaurant_name,
            COUNT(*) AS attribution_count,
            COALESCE(SUM(a.commission_amount), 0) AS total_commission
     FROM influencer_attributions a
     LEFT JOIN products p ON p.id = a.product_id
     WHERE a.influencer_id = ? AND a.status != 'clawed_back'
     GROUP BY a.product_id
     ORDER BY total_commission DESC
     LIMIT 10`
  ).bind(userId).all().catch(() => ({ results: [] as any[] }))

  return c.json({
    success: true,
    data: {
      summary: summary || { total_attributions: 0, pending: 0, available: 0, paid: 0, clawed_back: 0, total: 0 },
      top_sellers: topSellers.results || [],
      top_products: topProducts.results || [],
      daily: daily.results || [],
    },
  })
})

// 인플 측 — 받은/보낸 deal 목록
influencerApp.get('/my-stores', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  // 🗑️ 2026-12-22 '내가 영입한 매장'(보너스 N개월) 조회를 뺐다 — 영입 보상은 2026-10-10 폐지됐고 화면도 더 안 그린다.
  // 협업 deals — 🔗 2026-09-19 (대표 확정 플로우 8·10번): 딜마다 **매장 링크**와 **성과**를 함께 준다.
  //   링크는 매장 단위(`/s/{id}?ref=`) — 매장 공개 페이지가 ref 를 24시간 귀속으로 심어(2026-10-11), 그 뒤 어느 이용권을
  //   사든 이 사람에게 귀속된다. 이용권이 바뀌어도 링크가 안 깨진다. 대표 이용권이 있으면 그 상세 링크도
  //   같이 준다(카톡에 붙일 땐 상품이 보이는 쪽이 낫다). 성과는 `influencer_attributions` 의 내 행
  //   (중개사 몫 행 제외 — 그건 아래 `broker` 에 따로).
  const deals = await c.env.DB.prepare(
    `SELECT d.id, d.seller_id, COALESCE(s.business_name, s.name) AS seller_name, d.commission_pct, d.starts_at, d.ends_at, d.status, d.proposed_by, d.message, d.created_at,
            d.requires_content_proof, d.proof_status, d.proof_url,
            (SELECT p.id FROM products p WHERE p.seller_id = d.seller_id AND p.is_active = 1 AND p.group_buy_status = 'active' ORDER BY p.created_at DESC LIMIT 1) AS featured_product_id,
            (SELECT COUNT(*) FROM influencer_attributions a WHERE a.influencer_id = d.influencer_id AND a.seller_id = d.seller_id AND COALESCE(a.source,'') != 'broker_share' AND a.status != 'clawed_back') AS orders_count,
            (SELECT COALESCE(SUM(a.commission_amount),0) FROM influencer_attributions a WHERE a.influencer_id = d.influencer_id AND a.seller_id = d.seller_id AND COALESCE(a.source,'') != 'broker_share' AND a.status = 'pending') AS pending_krw,
            (SELECT COALESCE(SUM(a.commission_amount),0) FROM influencer_attributions a WHERE a.influencer_id = d.influencer_id AND a.seller_id = d.seller_id AND COALESCE(a.source,'') != 'broker_share' AND a.status IN ('available','paid')) AS confirmed_krw
     FROM seller_influencer_deals d
     LEFT JOIN sellers s ON s.id = d.seller_id
     WHERE d.influencer_id = ?
     ORDER BY d.created_at DESC LIMIT 100`
  ).bind(userId).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] }))
  const ref = encodeURIComponent(userId)
  const dealRows = (deals.results || []).map((d) => ({
    ...d,
    store_link: `https://urdeal.kr/s/${d.seller_id}?ref=${ref}`,
    product_link: d.featured_product_id ? `https://urdeal.kr/pass/${d.featured_product_id}?ref=${ref}` : null,
    orders_count: Number(d.orders_count) || 0,
    pending_krw: Number(d.pending_krw) || 0,
    confirmed_krw: Number(d.confirmed_krw) || 0,
  }))
  // 💸 중개사 몫(내가 중개사인 매장) — 게이트 OFF 면 행이 없어 빈 배열. 있으면 그대로 보여 준다.
  const broker = await c.env.DB.prepare(
    `SELECT a.seller_id, COALESCE(s.business_name, s.name) AS seller_name,
            COUNT(*) AS orders_count,
            COALESCE(SUM(CASE WHEN a.status = 'pending' THEN a.commission_amount ELSE 0 END),0) AS pending_krw,
            COALESCE(SUM(CASE WHEN a.status IN ('available','paid') THEN a.commission_amount ELSE 0 END),0) AS confirmed_krw
       FROM influencer_attributions a LEFT JOIN sellers s ON s.id = a.seller_id
      WHERE a.influencer_id = ? AND a.source = 'broker_share' AND a.status != 'clawed_back'
      GROUP BY a.seller_id ORDER BY confirmed_krw DESC LIMIT 50`
  ).bind(userId).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] }))
  return c.json({ success: true, data: { deals: dealRows, broker: broker.results || [] } })
})

// ───────── 인플 지역 ranking (공개) ─────────

// 🛡️ 2026-05-16: 인플루언서 매장 영입 + commission 매출 ranking — 지역/기간/기준 별
const rankingApp = new Hono<{ Bindings: Env; Variables: MarketingVars }>()

// 공개 endpoint — IP 당 분당 30회 (봇 / 폭증 트래픽 방어)
rankingApp.use('*', rateLimit({ action: 'influencer_rankings', max: 30, windowSec: 60 }))

rankingApp.get('/', async (c) => {
  const DB = c.env.DB
  const region = c.req.query('region') || 'all'         // 'all' / 'seoul' / 'gangnam' / etc.
  const period = c.req.query('period') || 'month'       // 'month' (이번 달) / 'all' (누적)
  const metric = c.req.query('metric') || 'commission'  // 'commission' / 'count'

  // 🛡️ 2026-05-16: KV 캐시 5분 — 공개 endpoint 봇 / 폭증 트래픽 방어
  const kv = (c.env as { SESSION_KV?: KVNamespace }).SESSION_KV
  const cacheKey = `infl_ranking2:${region}:${period}:${metric}`
  if (kv) {
    try {
      const cached = await kv.get(cacheKey)
      if (cached) return c.json(JSON.parse(cached))
    } catch { /* miss */ }
  }

  // 기간 필터
  const timeFilter = period === 'month'
    ? "AND a.created_at >= datetime('now', 'start of month')"
    : ''

  // 지역 필터 — products.restaurant_address LIKE 매칭
  const regionMap: Record<string, string> = {
    seoul: '서울', busan: '부산', incheon: '인천', daegu: '대구', daejeon: '대전',
    gwangju: '광주', ulsan: '울산', sejong: '세종', gyeonggi: '경기',
    gangnam: '강남구', seocho: '서초구', mapo: '마포구', jongno: '종로구', yongsan: '용산구',
    songpa: '송파구', gangdong: '강동구', seongdong: '성동구', gwangjin: '광진구',
  }
  const regionKw = regionMap[region]
  const regionFilter = regionKw ? `AND p.restaurant_address LIKE '%${regionKw}%'` : ''

  const orderBy = metric === 'count' ? 'attribution_count' : 'total_commission'

  try {
    const { results } = await DB.prepare(
      `SELECT a.influencer_id,
              COUNT(*) AS attribution_count,
              COALESCE(SUM(a.commission_amount), 0) AS total_commission,
              COUNT(DISTINCT a.seller_id) AS seller_count,
              COUNT(DISTINCT a.product_id) AS product_count
       FROM influencer_attributions a
       LEFT JOIN products p ON p.id = a.product_id
       WHERE a.status != 'clawed_back'
         ${timeFilter}
         ${regionFilter}
       GROUP BY a.influencer_id
       ORDER BY ${orderBy} DESC
       LIMIT 100`
    ).all<{ influencer_id: string; attribution_count: number; total_commission: number; seller_count: number; product_count: number }>()

    // 🔒 2026-12-22 공개 순위에 이름이 나오는 조건은 **둘 다**: 소개자 프로필을 직접 공개했고(is_open=1) 순위 공개를 끄지 않았다.
    //   종전엔 끄지 않은 모두의 회원 번호와 받은 금액이 로그인 없이 보였다 — 이제 금액·번호는 아예 내려보내지 않는다.
    const names = new Map<string, string>()
    const ids = (results || []).map((r) => r.influencer_id)
    if (ids.length > 0) {
      const { results: open } = await DB.prepare(
        `SELECT u.id, u.handle FROM users u
           JOIN influencer_profiles f ON f.user_id = u.id AND f.is_open = 1
           LEFT JOIN influencer_balances b ON b.influencer_id = u.id
          WHERE COALESCE(b.ranking_public, 1) = 1 AND u.handle IS NOT NULL AND u.id IN (${ids.map(() => '?').join(',')})`
      ).bind(...ids).all<{ id: number; handle: string }>().catch(() => ({ results: [] as { id: number; handle: string }[] }))
      for (const o of open || []) names.set(String(o.id), o.handle)
    }
    const ranked = (results || []).map((r, i) => {
      const handle = names.get(String(r.influencer_id)) ?? null
      return { rank: i + 1, handle, display_name: handle ? `@${handle}` : '비공개', attribution_count: r.attribution_count, seller_count: r.seller_count }
    })

    const response = { success: true, data: ranked, region, period, metric }
    // KV 캐시 저장 (5분)
    if (kv) {
      try { await kv.put(cacheKey, JSON.stringify(response), { expirationTtl: 300 }) } catch { /* silent */ }
    }
    return c.json(response)
  } catch (e) {
    return c.json({ success: false, error: 'ranking_unavailable' }, 503)
  }
})

// ───────── 인플 분쟁 신고 + 어드민 조정 ─────────

influencerApp.post('/disputes', async (c) => {
  const userId = String((c.get('user') as AuthUser).id)
  const body = await c.req.json<{ seller_id?: number; type: 'unfair_block' | 'commission_dispute' | 'other'; description: string }>().catch(() => ({} as any))
  if (!body.type || !['unfair_block', 'commission_dispute', 'other'].includes(body.type)) {
    return c.json({ success: false, error: 'invalid type' }, 400)
  }
  const desc = String(body.description || '').trim().slice(0, 1000)
  if (desc.length < 10) return c.json({ success: false, error: '신고 내용 10자 이상' }, 400)
  await c.env.DB.prepare(
    `INSERT INTO influencer_disputes (influencer_id, seller_id, type, description, status)
     VALUES (?, ?, ?, ?, 'open')`
  ).bind(userId, body.seller_id || null, body.type, desc).run()
  // 어드민 dashboard 알림
  try {
    await c.env.DB.prepare(
      `INSERT INTO dashboard_notifications (recipient_type, recipient_id, type, title, message, link, created_at)
       VALUES ('admin', 'all', 'influencer_dispute', ?, ?, '/admin/influencer-disputes', datetime('now'))`
    ).bind(`⚠️ 인플 분쟁 신고: ${body.type}`, desc.slice(0, 200)).run()
  } catch { /* silent */ }
  return c.json({ success: true })
})

adminApp.get('/disputes', async (c) => {
  const status = c.req.query('status') || 'open'
  const { results } = await c.env.DB.prepare(
    `SELECT d.id, d.influencer_id, d.seller_id, s.name AS seller_name,
            d.type, d.description, d.status, d.resolution, d.created_at, d.resolved_at
     FROM influencer_disputes d
     LEFT JOIN sellers s ON s.id = d.seller_id
     WHERE d.status = ?
     ORDER BY d.created_at DESC LIMIT 200`
  ).bind(status).all().catch(() => ({ results: [] as any[] }))
  return c.json({ success: true, data: results || [] })
})

adminApp.post('/disputes/:id/resolve', async (c) => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json<{ action: 'resolved' | 'rejected'; resolution: string; unblock_influencer?: boolean }>().catch(() => ({} as any))
  if (!['resolved', 'rejected'].includes(body.action)) return c.json({ success: false, error: 'invalid action' }, 400)
  const resolution = String(body.resolution || '').trim().slice(0, 500)
  if (!resolution) return c.json({ success: false, error: '조정 내용 필수' }, 400)

  const dispute = await c.env.DB.prepare("SELECT influencer_id, seller_id FROM influencer_disputes WHERE id = ?").bind(id).first<{ influencer_id: string; seller_id: number | null }>()
  if (!dispute) return c.json({ success: false, error: 'not found' }, 404)

  await c.env.DB.prepare(
    "UPDATE influencer_disputes SET status = ?, resolution = ?, resolved_at = datetime('now') WHERE id = ?"
  ).bind(body.action, resolution, id).run()

  // 차단 해제 옵션 — resolved 면서 unblock_influencer=true
  if (body.action === 'resolved' && body.unblock_influencer && dispute.seller_id) {
    await c.env.DB.prepare(
      "UPDATE seller_blocked_influencers SET unblocked_at = datetime('now') WHERE seller_id = ? AND influencer_id = ? AND unblocked_at IS NULL"
    ).bind(dispute.seller_id, dispute.influencer_id).run()
  }

  // 인플에게 결과 알림 (best-effort)
  try {
    await c.env.DB.prepare(
      `INSERT INTO user_notifications (user_id, type, title, message, link)
       VALUES (?, 'dispute_resolved', ?, ?, '/influencer/settlement')`
    ).bind(dispute.influencer_id, body.action === 'resolved' ? '분쟁 조정 완료' : '분쟁 거절됨', resolution).run()
  } catch { /* silent */ }

  return c.json({ success: true })
})

// ───────── 어드민 — 인플 송금 처리 — `marketing/payouts.ts` 로 분리 (2026-08-31 파일크기 래칫) ─────────
//   ⚠️ 라우트를 **이 인스턴스에** 얹는다 — 저쪽에서 새 Hono 를 만들면 미들웨어가 안 붙는다.
registerAdminPayoutRoutes(adminApp)
// ───────── 소개자 찾기 + 카탈로그 — `marketing/discovery.ts` 로 분리 (2026-08-27 파일크기 래칫) ─────────
//   ⚠️ 라우트를 **이 인스턴스에** 얹는다 — 저쪽에서 새 Hono 를 만들면 requireSeller 가 안 붙는다.
registerDiscoveryRoutes(sellerApp, discoverApp)
// ───────── 🔑 협업 코드 · 딜 조정 · 인플루언서 수락 — `marketing/collab-codes.ts` (2026-09-19 대표 확정 플로우) ─────────
//   ⚠️ 같은 인스턴스에 얹는다 — sellerApp=requireSeller · influencerApp=requireAuth · discoverApp=optionalAuth.
registerCollabCodeRoutes(sellerApp, influencerApp, discoverApp); registerTaxIdRoutes(influencerApp); registerOverseasPayeeRoutes(influencerApp)

export { sellerApp as sellerMarketingRoutes, influencerApp as influencerSettlementRoutes, adminApp as adminPayoutRoutes, discoverApp as influencerDiscoverRoutes, rankingApp as influencerRankingsRoutes }
