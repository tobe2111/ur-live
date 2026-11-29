/**
 * 🚫📅 이용권 사용 불가 날짜 — 사장님 설정 (2026-11-29). 규칙·저장 형식은 `shared/voucher-unusable-dates.ts`.
 *   마운트: app.route('/api/seller', sellerUnusableDatesRoutes)
 *
 *   GET /products/:id/unusable-dates — 지금 고른 날짜들
 *   PUT /products/:id/unusable-dates { dates: ['2026-12-25', ...] } — 통째로 바꾼다(빈 배열 = 해제)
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
import { readUnusableDates } from '@/worker/utils/voucher-unusable-dates'
import { UNUSABLE_DATES_META_KEY, UNUSABLE_DATES_MAX, normalizeUnusableDates, serializeUnusableDates } from '@/shared/voucher-unusable-dates'

export const sellerUnusableDatesRoutes = new Hono<{ Bindings: Env }>()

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
    return c.json({ success: true, data: { dates: await readUnusableDates(c.env.DB, r.productId!) } })
  } catch (err) {
    return safeError(c, err, '사용 불가 날짜를 불러오지 못했습니다', '[seller-unusable-dates]')
  }
})

sellerUnusableDatesRoutes.put('/products/:id/unusable-dates', rateLimit({ action: 'seller_unusable_dates', max: 60, windowSec: 3600 }), async (c) => {
  try {
    const r = await ownedProduct(c)
    if ('deny' in r && r.deny) return c.json(r.deny.body, r.deny.status)
    const body = await c.req.json<{ dates?: unknown }>().catch(() => ({} as { dates?: unknown }))
    if (!Array.isArray(body.dates)) return c.json({ success: false, error: '날짜 목록이 필요합니다' }, 400)
    if (body.dates.length > UNUSABLE_DATES_MAX) return c.json({ success: false, error: `날짜는 ${UNUSABLE_DATES_MAX}개까지 고를 수 있어요` }, 400)
    const dates = normalizeUnusableDates(body.dates)
    await setSupplyMeta(c.env.DB, r.productId!, { [UNUSABLE_DATES_META_KEY]: dates.length ? serializeUnusableDates(dates) : null })
    return c.json({ success: true, data: { dates } })
  } catch (err) {
    return safeError(c, err, '사용 불가 날짜를 저장하지 못했습니다', '[seller-unusable-dates]')
  }
})
