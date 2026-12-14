/**
 * 🚫📅 이용권 사용 불가 날짜 — 사장님 설정 (2026-11-29). 규칙·저장 형식은 `shared/voucher-unusable-dates.ts`.
 *   마운트: app.route('/api/seller', sellerUnusableDatesRoutes)
 *
 *   GET /products/:id/unusable-dates — 지금 고른 날짜들
 *   PUT /products/:id/unusable-dates { dates: ['2026-12-25', ...], weekdays?, open_dates? } — 통째로 바꾼다(빈 배열 = 해제)
 *     `open_dates`(2026-12-14) = 매주 쉬는 요일이라도 여는 날. 보낸 때만 바꾼다(옛 화면이 지우지 않게).
 *
 * 왜 따로인가: 상품 등록·수정 라우트(`seller-orders.routes.ts`)는 파일 크기 래칫에 동결돼 있다. 화면은 상품을
 * 저장한 직후 이 경로를 한 번 더 부른다(등록 화면 · 수정 화면 모두).
 * 🔐 그 상품이 **지금 토큰의 매장 것**일 때만 — 남의 이용권 날짜는 읽지도 쓰지도 못한다.
 */
import { Hono, type Context } from 'hono'
import type { Env } from '@/worker/types/env'
import { safeError } from '@/worker/utils/safe-error'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { getSellerIdFromToken } from '@/lib/seller-shared'
import { setSupplyMeta } from '@/worker/utils/product-supply-meta'
import { readUnusableDates, readUnusableWeekdays, readOpenDates } from '@/worker/utils/voucher-unusable-dates'
import { UNUSABLE_DATES_META_KEY, UNUSABLE_DATES_MAX, UNUSABLE_WEEKDAYS_META_KEY, OPEN_DATES_META_KEY, normalizeUnusableDates, normalizeUnusableWeekdays, serializeUnusableDates, serializeUnusableWeekdays } from '@/shared/voucher-unusable-dates'

export const sellerUnusableDatesRoutes = new Hono<{ Bindings: Env }>()

function openDatesError(v: unknown): string | null {
  if (!Array.isArray(v)) return '영업하는 날짜 목록이 필요합니다'
  if (v.length > UNUSABLE_DATES_MAX) return `날짜는 ${UNUSABLE_DATES_MAX}개까지 고를 수 있어요`
  return null
}
/** 저장값 — 사용 불가 날짜와 겹치는 날은 뺀다(막는 쪽이 이긴다). 비면 null(키 삭제). */
function openDatesValue(v: unknown, closed: readonly string[]): string | null {
  const open = normalizeUnusableDates(v).filter((d) => !closed.includes(d))
  return open.length ? serializeUnusableDates(open) : null
}

async function ownedProduct(c: Context<{ Bindings: Env }>) {
  // 상품 등록 라우트와 같은 기준 — 승인 대기 매장도 이용권을 올리므로 날짜도 정할 수 있어야 한다. 소유는 아래에서 본다.
  const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET)
  if (!sellerId) return { deny: { body: { success: false, error: '셀러 인증이 필요합니다' }, status: 401 as const } }
  const productId = Number(c.req.param('id'))
  if (!Number.isInteger(productId) || productId <= 0) return { deny: { body: { success: false, error: '잘못된 상품입니다' }, status: 400 as const } }
  const row = await c.env.DB.prepare('SELECT seller_id FROM products WHERE id = ? LIMIT 1')
    .bind(productId).first<{ seller_id: number | null }>()
  if (!row || Number(row.seller_id) !== Number(sellerId)) {
    return { deny: { body: { success: false, error: '상품을 찾을 수 없습니다' }, status: 404 as const } }
  }
  return { productId }
}

sellerUnusableDatesRoutes.get('/products/:id/unusable-dates', async (c) => {
  try {
    const r = await ownedProduct(c)
    if ('deny' in r && r.deny) return c.json(r.deny.body, r.deny.status)
    const [dates, weekdays, open_dates] = await Promise.all([readUnusableDates(c.env.DB, r.productId!), readUnusableWeekdays(c.env.DB, r.productId!), readOpenDates(c.env.DB, r.productId!)])
    return c.json({ success: true, data: { dates, weekdays, open_dates } })
  } catch (err) {
    return safeError(c, err, '사용 불가 날짜를 불러오지 못했습니다', '[seller-unusable-dates]')
  }
})

sellerUnusableDatesRoutes.put('/products/:id/unusable-dates', rateLimit({ action: 'seller_unusable_dates', max: 60, windowSec: 3600 }), async (c) => {
  try {
    const r = await ownedProduct(c)
    if ('deny' in r && r.deny) return c.json(r.deny.body, r.deny.status)
    const body = await c.req.json<{ dates?: unknown; weekdays?: unknown; open_dates?: unknown }>().catch(() => ({} as { dates?: unknown; weekdays?: unknown; open_dates?: unknown }))
    if (!Array.isArray(body.dates)) return c.json({ success: false, error: '날짜 목록이 필요합니다' }, 400)
    if (body.dates.length > UNUSABLE_DATES_MAX) return c.json({ success: false, error: `날짜는 ${UNUSABLE_DATES_MAX}개까지 고를 수 있어요` }, 400)
    const dates = normalizeUnusableDates(body.dates)
    // 🗓️ 2026-12-08 매주 쉬는 요일 — 보낸 때만 바꾼다(옛 화면이 날짜만 보내도 요일 설정이 지워지지 않게).
    const patch: Record<string, string | null> = { [UNUSABLE_DATES_META_KEY]: dates.length ? serializeUnusableDates(dates) : null }
    if (body.weekdays !== undefined) {
      if (!Array.isArray(body.weekdays)) return c.json({ success: false, error: '요일 목록이 필요합니다' }, 400)
      const wd = normalizeUnusableWeekdays(body.weekdays)
      patch[UNUSABLE_WEEKDAYS_META_KEY] = wd.length ? serializeUnusableWeekdays(wd) : null
    }
    // 🟢 2026-12-14 예외로 영업하는 날짜 — 이것도 보낸 때만. 사용 불가 날짜와 겹치는 날은 막는 쪽이 이기므로 저장하지 않는다.
    if (body.open_dates !== undefined) {
      const err = openDatesError(body.open_dates)
      if (err) return c.json({ success: false, error: err }, 400)
      patch[OPEN_DATES_META_KEY] = openDatesValue(body.open_dates, dates)
    }
    await setSupplyMeta(c.env.DB, r.productId!, patch)
    const [weekdays, open_dates] = await Promise.all([readUnusableWeekdays(c.env.DB, r.productId!), readOpenDates(c.env.DB, r.productId!)])
    return c.json({ success: true, data: { dates, weekdays, open_dates } })
  } catch (err) {
    return safeError(c, err, '사용 불가 날짜를 저장하지 못했습니다', '[seller-unusable-dates]')
  }
})

/**
 * 🛠️ 2026-12-08 어드민 대리 설정 — 매장·에이전시가 전화·카톡으로 휴무를 알려 오면 운영이 바로 넣는다
 *   (휴일도 부산점: 12월 수·목 6일이 빠져 그날 QR 이 열려 있었다). adminApp 아래 마운트 → requireAdmin·IP 화이트리스트·감사 상속.
 *   PUT /products/:id/unusable-dates { dates, weekdays } — 판매자 경로와 같은 규칙·같은 저장.
 */
export const adminUnusableDatesRoutes = new Hono<{ Bindings: Env }>()

adminUnusableDatesRoutes.put('/products/:id/unusable-dates', rateLimit({ action: 'admin_unusable_dates', max: 120, windowSec: 3600 }), async (c) => {
  try {
    const productId = Number(c.req.param('id'))
    if (!Number.isInteger(productId) || productId <= 0) return c.json({ success: false, error: '잘못된 상품입니다' }, 400)
    const exists = await c.env.DB.prepare('SELECT id FROM products WHERE id = ? LIMIT 1').bind(productId).first()
    if (!exists) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    const body = await c.req.json<{ dates?: unknown; weekdays?: unknown; open_dates?: unknown }>().catch(() => ({} as { dates?: unknown; weekdays?: unknown; open_dates?: unknown }))
    if (!Array.isArray(body.dates) || !Array.isArray(body.weekdays)) return c.json({ success: false, error: '날짜·요일 목록이 필요합니다' }, 400)
    if (body.dates.length > UNUSABLE_DATES_MAX) return c.json({ success: false, error: `날짜는 ${UNUSABLE_DATES_MAX}개까지 고를 수 있어요` }, 400)
    const dates = normalizeUnusableDates(body.dates)
    const weekdays = normalizeUnusableWeekdays(body.weekdays)
    const patch: Record<string, string | null> = {
      [UNUSABLE_DATES_META_KEY]: dates.length ? serializeUnusableDates(dates) : null,
      [UNUSABLE_WEEKDAYS_META_KEY]: weekdays.length ? serializeUnusableWeekdays(weekdays) : null,
    }
    if (body.open_dates !== undefined) { // 🟢 예외로 영업하는 날짜 — 보낸 때만
      const err = openDatesError(body.open_dates)
      if (err) return c.json({ success: false, error: err }, 400)
      patch[OPEN_DATES_META_KEY] = openDatesValue(body.open_dates, dates)
    }
    await setSupplyMeta(c.env.DB, productId, patch)
    return c.json({ success: true, data: { dates, weekdays, open_dates: await readOpenDates(c.env.DB, productId) } })
  } catch (err) {
    return safeError(c, err, '사용 불가 날짜를 저장하지 못했습니다', '[admin-unusable-dates]')
  }
})

