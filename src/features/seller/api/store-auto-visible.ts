/**
 * 🌙 **국세청 세 가지가 맞으면 승인 전에도 메인에 보인다** (2026-12-13 대표 결정 *"1번 안전한 방식"*)
 *
 * 12-02 새벽 가입 사장님이 승인 대기(손님에게 안 보임) 상태에서 52분 만에 매장을 닫았다.
 * 사람이 자는 시간엔 승인이 아침까지 밀린다. 그래서 **노출만** 앞당긴다:
 *
 *   • 조건(전부): 승인 대기(`pending`) · 등록증 사진 제출 · 사업자번호가 다른 매장과 겹치지 않음 ·
 *     국세청 진위확인에서 **번호 + 대표자 이름 + 개업일이 모두 일치**(`01`) · **계속사업자**.
 *   • 효과: `seller_meta.auto_visible_at` 표식 → `approvedStatusSql` 이 그 매장 상품을 메인에 낸다.
 *   • 그대로 두는 것: `sellers.status` 는 **pending** 그대로 — 정산(`isPayoutEligibleSellerStatus`)은
 *     여전히 사람이 등록증을 보고 승인한 뒤에만 열린다. 결제·정산 코드는 건드리지 않았다.
 *   • 국세청이 안 맞거나 응답이 없거나 키가 없으면 → 지금처럼 사람 확인(아무것도 바꾸지 않는다).
 *   • 어드민이 반려하면 status='rejected' 라 표식이 있어도 다시 가려진다.
 *
 * 🩸 왜 "번호만" 이 아닌가: 2026-08 이전엔 번호만 맞으면 자동 승인했고, 공개된 남의 번호로 가짜 매장
 *   (id=14)이 통과했다. 대표자 이름·개업일은 등록증에 있는 값이라 문턱이 훨씬 높다. 그래도 추측 대입을
 *   막으려고 시간당 5번으로 묶는다.
 */
import type { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { getSellerIdFromToken } from '@/lib/seller-shared'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { getSellerMeta, setSellerMeta } from '@/worker/utils/seller-meta'
import { ntsValidateBusiness } from '@/worker/utils/nts-business-verify'
import { BUSINESS_NUMBER_META_KEY, normalizeBno } from '@/worker/utils/seller-business-number'
import { AUTO_VISIBLE_META_KEY } from '@/shared/db/consumer-visible-product'
import { scheduleAdminEvent } from '@/worker/utils/admin-event-notify'
import { safeError } from '@/worker/utils/safe-error'

export type AutoVisibleReason = 'granted' | 'already' | 'not_pending' | 'no_cert' | 'no_bno' | 'duplicate' | 'mismatch' | 'manual'

/** 국세청 결과 → 자동 노출 여부. 순수 함수 — 표로 잰다. */
export function autoVisibleFromNts(r: { ok: boolean; valid: string | null; status?: string | null }): 'granted' | 'mismatch' | 'manual' {
  if (!r.ok) return 'manual'                       // 키 없음·시간 초과·HTTP 오류 → 사람 확인
  if (r.valid === '02') return 'mismatch'
  if (r.valid === '01' && r.status === '계속사업자') return 'granted'
  return 'manual'                                  // 휴업·폐업·조회 불가
}

/** 사장님 화면에 보일 한 줄. */
export function autoVisibleMessage(reason: AutoVisibleReason): string {
  switch (reason) {
    case 'granted': case 'already': return '국세청 확인이 맞아서 지금부터 손님에게 보여요. 정산은 담당 확인 뒤에 시작돼요.'
    case 'mismatch': return '국세청 정보와 맞지 않아요. 담당이 등록증을 보고 확인할게요.'
    default: return '담당이 등록증을 보고 확인할게요. 보통 하루 안에 확인해요.'
  }
}

export function registerStoreAutoVisibleRoutes(app: Hono<{ Bindings: Env }>): void {
  app.post('/stores/auto-visible', rateLimit({ action: 'store_auto_visible', max: 5, windowSec: 3600 }), async (c) => {
    try {
      const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET)
      if (!sellerId) return c.json({ success: false, error: '로그인이 필요합니다' }, 401)
      const body = await c.req.json<{ representative?: unknown; start_date?: unknown }>().catch(() => ({} as { representative?: unknown; start_date?: unknown }))
      const representative = String(body?.representative ?? '').trim().slice(0, 50)
      const startDate = String(body?.start_date ?? '').replace(/[^0-9]/g, '')
      if (!representative || !/^\d{8}$/.test(startDate)) return c.json({ success: false, error: '대표자 이름과 개업일(8자리)을 적어 주세요' }, 400)

      const done = (reason: AutoVisibleReason) => c.json({ success: true, data: { granted: reason === 'granted' || reason === 'already', reason, message: autoVisibleMessage(reason) } })
      const DB = c.env.DB
      const s = await DB.prepare('SELECT id, status, business_name, name, business_number, business_registration_image_url FROM sellers WHERE id = ? LIMIT 1')
        .bind(sellerId).first<{ id: number; status: string | null; business_name: string | null; name: string | null; business_number: string | null; business_registration_image_url: string | null }>()
      if (!s || s.status !== 'pending') return done('not_pending')
      const meta = (await getSellerMeta(DB, [sellerId]).catch(() => new Map<number, Record<string, string>>())).get(sellerId) || {}
      if (meta[AUTO_VISIBLE_META_KEY]) return done('already')
      if (!String(s.business_registration_image_url || meta.business_cert_url || '').trim()) return done('no_cert')
      const bno = normalizeBno(s.business_number) || normalizeBno(meta[BUSINESS_NUMBER_META_KEY])
      if (!/^\d{10}$/.test(bno)) return done('no_bno')

      // 같은 번호를 쓰는 다른 매장(정지 제외)이 있으면 사람이 본다 — 남의 번호 재사용을 자동으로 통과시키지 않는다.
      const dup = await DB.prepare(
        `SELECT s.id FROM sellers s WHERE s.id != ? AND COALESCE(s.status, '') != 'suspended'
           AND (s.business_number = ? OR EXISTS (SELECT 1 FROM seller_meta m WHERE m.seller_id = s.id AND m.key = ? AND m.value = ?)) LIMIT 1`,
      ).bind(sellerId, bno, BUSINESS_NUMBER_META_KEY, bno).first<{ id: number }>().catch(() => null)
      if (dup) return done('duplicate')

      const key = c.env.PUBLIC_DATA_SERVICE_KEY || (c.env as unknown as Record<string, string | undefined>).NTS_API_KEY
      const r = await ntsValidateBusiness(key, { businessNumber: bno, representative, startDate })
      const verdict = autoVisibleFromNts(r)
      if (verdict !== 'granted') return done(verdict)

      await setSellerMeta(DB, sellerId, { [AUTO_VISIBLE_META_KEY]: new Date().toISOString(), nts_checked: '1' })
      await scheduleAdminEvent(c, DB, {
        type: 'store_auto_visible', title: '국세청 확인으로 먼저 노출된 매장',
        message: `${String(s.business_name || s.name || '새 매장').slice(0, 40)} · 승인 대기 그대로(정산은 승인 뒤) — 등록증을 확인해 주세요`, link: '/admin/seller-approval',
      }).catch(() => { /* 알림 실패는 노출을 막지 않는다 */ })
      return done('granted')
    } catch (err) {
      return safeError(c, err, '확인 중 오류가 발생했습니다', '[store-auto-visible]')
    }
  })
}
