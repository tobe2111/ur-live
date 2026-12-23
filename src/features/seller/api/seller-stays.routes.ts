/**
 * 🛡️ 2026-05-18: 숙소 (stay_voucher) 공구 — 셀러 측 CRUD foundation.
 *
 * 본 파일은 PR 1 (Foundation) — 후속 PR 들이 활용할 핵심 endpoint 들:
 *   - GET    /stays                                  — 셀러의 숙소 상품 목록
 *   - POST   /stays                                  — 숙소 상품 생성 (products + stay_info)
 *   - GET    /stays/:productId                       — 상세 (stay_info + rooms + 최근 캘린더)
 *   - PUT    /stays/:productId                       — stay_info 수정
 *   - POST   /stays/:productId/rooms                 — 객실 추가
 *   - PUT    /stays/:productId/rooms/:roomId         — 객실 수정
 *   - DELETE /stays/:productId/rooms/:roomId         — 객실 삭제 (예약 없을 시)
 *   - GET    /stays/:productId/calendar              — 가용 캘린더 조회 (range)
 *   - PUT    /stays/:productId/calendar              — 캘린더 bulk update
 *   - GET    /stays/:productId/bookings              — 예약 목록 (셀러용)
 *   - PATCH  /stays/bookings/:bookingId/check-in     — 체크인 처리
 *   - PATCH  /stays/bookings/:bookingId/check-out    — 체크아웃 처리
 *   - PATCH  /stays/bookings/:bookingId/no-show      — 노쇼 처리
 *
 * 인증: src/worker/index.ts 에 mount 시 sellerApp.use('*', requireSeller()) 적용.
 */
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { verifyLogin as verify } from '../../../worker/utils/login-token-policy'
import type { SellerJWTPayload } from '@/lib/seller-shared'
import { swallow } from '@/worker/utils/swallow'
import { safeError } from '@/worker/utils/safe-error';
import { intParam } from '@/shared/pagination'
import { insertStayInfo } from './stay-info-insert'
import { resolveStaySale, cleanStayUseNote } from '@/shared/stay-sale-mode'
import { STAY_INFO_EDIT_FIELDS, STAY_INFO_JSON_FIELDS } from './stay-info-fields'
import { isStayCancelPolicy } from '@/shared/stay-cancel-policy'
import { sellerStayIcalRoutes } from './stay-ical.routes'
import { sellerStayPermitRoutes, notifyStayPermitNeeded } from './stay-permit.routes'

type Bindings = { DB: D1Database; JWT_SECRET: string }
type Vars = { sellerId?: number }

export const sellerStaysRoutes = new Hono<{ Bindings: Bindings; Variables: Vars }>()
sellerStaysRoutes.route('/', sellerStayIcalRoutes) // 🔗 2026-12-23 다른 예약 앱 달력 연결
sellerStaysRoutes.route('/', sellerStayPermitRoutes) // 🏨 2026-12-23 영업신고 서류

// ─── 공통 헬퍼 — sellerId 추출 + 검증 ────────────────────────────────────
async function getSellerId(c: { env: Bindings; req: { header: (k: string) => string | undefined } }): Promise<number | null> {
  const auth = c.req.header('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return null
  try {
    const payload = await verify(auth.substring(7), c.env.JWT_SECRET, 'HS256') as SellerJWTPayload
    return Number(payload.seller_id) || null
  } catch { return null }
}

async function ensureOwnsProduct(c: { env: Bindings }, productId: number, sellerId: number): Promise<boolean> {
  // 🛡️ 2026-05-20: 멱등 가드 — 이미 검증된 컨텍스트는 통과 (memoize-ensure 패턴).
  if (_done_ensureOwnsProduct.has(c)) return true
  _done_ensureOwnsProduct.add(c)
  const row = await c.env.DB.prepare('SELECT seller_id FROM products WHERE id = ?')
    .bind(productId).first<{ seller_id: number }>()
  return row?.seller_id === sellerId
}

function diffNights(checkIn: string, checkOut: string): number {
  const a = new Date(checkIn).getTime()
  const b = new Date(checkOut).getTime()
  return Math.max(1, Math.round((b - a) / (24 * 3600 * 1000)))
}

// ─── 1. 셀러 숙소 상품 목록 ────────────────────────────────────────────
sellerStaysRoutes.get('/stays', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const rows = await c.env.DB.prepare(
      `SELECT p.id, p.name, p.image_url, p.price, p.is_active, p.group_buy_status,
              psi.property_type, psi.region_sido, psi.region_sigungu,
              psi.star_rating, psi.total_rooms,
              (SELECT COUNT(*) FROM product_stay_rooms r WHERE r.product_id = p.id AND r.is_active = 1) as room_count,
              (SELECT COUNT(*) FROM stay_bookings sb WHERE sb.product_id = p.id AND sb.status IN ('confirmed','checked_in')) as active_bookings
         FROM products p
         LEFT JOIN product_stay_info psi ON psi.product_id = p.id
        WHERE p.seller_id = ?
          AND p.category = 'stay_voucher'
        ORDER BY p.created_at DESC`
    ).bind(sellerId).all<Record<string, unknown>>().catch(() => ({ results: [] }))
    return c.json({ success: true, data: rows.results || [] })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 2. 숙소 상품 생성 (products + stay_info 동시) ─────────────────────
sellerStaysRoutes.post('/stays', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const body = await c.req.json<Record<string, any>>()
    const { name, description, image_url } = body

    if (!name || typeof name !== 'string' || name.length < 2) {
      return c.json({ success: false, error: '상품명은 2자 이상 필요합니다' }, 400)
    }

    // 🗑️ 2026-11-18 셀러 등급제 철거(대표 "셀러 등급제는 아예 없애줘") — 등급별 월 한도·소개 할인 등급 제한도 함께 없어졌다.

    // 1. products 테이블 INSERT (카테고리 강제 'stay_voucher')
    const insertProduct = await c.env.DB.prepare(
      `INSERT INTO products (
         seller_id, name, description, image_url, price,
         category, product_type, is_active,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, 0, 'stay_voucher', 'featured', 1,
                 datetime('now'), datetime('now'))`
    ).bind(sellerId, name, description || '', image_url || '').run()

    const productId = Number(insertProduct.meta.last_row_id)
    if (!productId) {
      return c.json({ success: false, error: '상품 생성 실패' }, 500)
    }

    // 2. product_stay_info INSERT (1:1) — 🏨 2026-11-03 helper 로(이용권 등록 위저드도 같은 INSERT 를 쓴다)
    await insertStayInfo(c.env.DB, productId, body)

    return c.json({ success: true, data: { product_id: productId } })
  } catch (err) {
    if (import.meta.env.DEV) console.error('[Seller Stays] create error:', err)
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 3. 숙소 상세 (stay_info + rooms + 최근 30일 캘린더) ────────────────
// 🏨 2026-11-03 숙소 통일 ①: 이용권 등록 위저드가 `POST /api/seller/products`(category=stay_voucher)로 만든
//   상품에 숙소 정보를 붙인다 — 매장·사진·사장님 링크·매장 프로필은 일반 이용권과 같은 길로 이미 저장됐다.
//   멱등: 이미 붙어 있으면 409 없이 그대로 성공(위저드 재시도).
sellerStaysRoutes.post('/stays/:productId/info', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    if (!Number.isFinite(productId) || productId <= 0) return c.json({ success: false, error: 'Invalid productId' }, 400)
    if (!(await ensureOwnsProduct(c, productId, sellerId))) return c.json({ success: false, error: '권한 없음' }, 403)
    const cat = await c.env.DB.prepare('SELECT category FROM products WHERE id = ?').bind(productId).first<{ category: string | null }>()
    if (cat?.category !== 'stay_voucher') return c.json({ success: false, error: '숙소 이용권이 아니에요' }, 400)
    const exists = await c.env.DB.prepare('SELECT 1 AS x FROM product_stay_info WHERE product_id = ?').bind(productId).first()
    if (exists) return c.json({ success: true, data: { product_id: productId, already: true } })
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>))
    // 🏨 2026-11-24 결재(대표 "추천대로 진행"): 판매 방식을 사장님이 고른다. 종전엔 여기서 `date` 로 고정해 저장했다.
    //   먼저 판매(`voucher`·`both`)는 유효기간 3·6·12개월이 필수 — 판정은 화면과 같은 `resolveStaySale`.
    const sale = resolveStaySale(body)
    if (!sale.ok) return c.json({ success: false, error: sale.error }, 400)
    // 소개 할인·수수료(옛 숙소 방식)는 받지 않는다 — 소개 적립은 이용권과 같은 길(딜 N% 약정)로 간다.
    await insertStayInfo(c.env.DB, productId, { ...body, referral_enabled: 0, influencer_discount_pct: 0, influencer_commission_pct: 0,
      sale_mode: sale.sale_mode, voucher_validity_days: sale.voucher_validity_days, house_rules: cleanStayUseNote(body.house_rules) })
    await notifyStayPermitNeeded(c.env.DB, productId, sellerId) // 🏨 등록 직후 할 일: 영업신고 서류
    return c.json({ success: true, data: { product_id: productId } })
  } catch (err) {
    return safeError(c, err, '숙소 정보를 저장하지 못했어요', '[seller-stays]')
  }
})

sellerStaysRoutes.get('/stays/:productId', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    if (!Number.isFinite(productId)) return c.json({ success: false, error: 'Invalid productId' }, 400)
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }

    const product = await c.env.DB.prepare(
      `SELECT p.id, p.name, p.description, p.image_url, p.is_active, p.group_buy_status,
              psi.*
         FROM products p
         LEFT JOIN product_stay_info psi ON psi.product_id = p.id
        WHERE p.id = ?`
    ).bind(productId).first<Record<string, unknown>>()
    if (!product) return c.json({ success: false, error: '상품 없음' }, 404)

    const rooms = await c.env.DB.prepare(
      `SELECT * FROM product_stay_rooms WHERE product_id = ? ORDER BY display_order, id`
    ).bind(productId).all<Record<string, unknown>>().catch(() => ({ results: [] }))

    // 향후 60일 캘린더 (room_id 별 그룹)
    const today = new Date().toISOString().slice(0, 10)
    const calendar = await c.env.DB.prepare(
      `SELECT * FROM product_stay_calendar
        WHERE product_id = ? AND stay_date >= ?
        ORDER BY stay_date LIMIT 1000`
    ).bind(productId, today).all<Record<string, unknown>>().catch(() => ({ results: [] }))

    return c.json({
      success: true,
      data: {
        product,
        rooms: rooms.results || [],
        calendar: calendar.results || [],
      },
    })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 4. stay_info 수정 ─────────────────────────────────────────────────
sellerStaysRoutes.put('/stays/:productId', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    if (!Number.isFinite(productId)) return c.json({ success: false, error: 'Invalid productId' }, 400)
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }
    const body = await c.req.json<Record<string, any>>()
    // 🏨 2026-11-24: 판매 방식을 바꿀 때도 등록과 같은 규칙 — 먼저 판매면 유효기간 3·6·12개월 필수.
    if (body.sale_mode !== undefined) {
      const sale = resolveStaySale(body)
      if (!sale.ok) return c.json({ success: false, error: sale.error }, 400)
      body.sale_mode = sale.sale_mode; body.voucher_validity_days = sale.voucher_validity_days
    }
    if (body.house_rules !== undefined) body.house_rules = cleanStayUseNote(body.house_rules)
    if (body.cancellation_policy !== undefined && !isStayCancelPolicy(body.cancellation_policy)) body.cancellation_policy = 'standard' // 환불 계산이 아는 값만

    const fields = STAY_INFO_EDIT_FIELDS // 🏨 2026-12-20 어드민 대리 입력과 같은 목록(`stay-info-fields.ts`)
    const setParts: string[] = ["updated_at = datetime('now')"]
    const params: unknown[] = []
    for (const f of fields) {
      if (body[f] !== undefined) {
        setParts.push(`${f} = ?`)
        const v = body[f]
        params.push(STAY_INFO_JSON_FIELDS.has(f) && typeof v !== 'string' ? JSON.stringify(v) : v)
      }
    }
    if (setParts.length === 1) return c.json({ success: false, error: '변경 사항 없음' }, 400)
    params.push(productId)

    await c.env.DB.prepare(
      `UPDATE product_stay_info SET ${setParts.join(', ')} WHERE product_id = ?`
    ).bind(...params).run()

    // products.name / description / image_url 도 같이 업데이트 가능.
    if (body.name || body.description !== undefined || body.image_url !== undefined) {
      const pSets: string[] = ["updated_at = datetime('now')"]
      const pParams: unknown[] = []
      if (body.name) { pSets.push('name = ?'); pParams.push(body.name) }
      if (body.description !== undefined) { pSets.push('description = ?'); pParams.push(body.description) }
      if (body.image_url !== undefined) { pSets.push('image_url = ?'); pParams.push(body.image_url) }
      pParams.push(productId)
      await c.env.DB.prepare(`UPDATE products SET ${pSets.join(', ')} WHERE id = ?`).bind(...pParams).run()
    }

    return c.json({ success: true })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 5. 객실 추가 ──────────────────────────────────────────────────────
sellerStaysRoutes.post('/stays/:productId/rooms', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    if (!Number.isFinite(productId)) return c.json({ success: false, error: 'Invalid productId' }, 400)
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }
    const body = await c.req.json<Record<string, any>>()
    const {
      name, description, display_order,
      base_guests, max_guests, extra_guest_fee, bed_config, room_size_sqm,
      base_price_weekday, base_price_weekend, base_price_holiday,
      total_inventory, amenities, image_urls,
    } = body

    if (!name || typeof name !== 'string') return c.json({ success: false, error: '객실명 필수' }, 400)
    if (!Number.isFinite(Number(base_price_weekday)) || Number(base_price_weekday) < 0) {
      return c.json({ success: false, error: '평일 가격이 올바르지 않습니다' }, 400)
    }
    if (!Number.isFinite(Number(base_price_weekend)) || Number(base_price_weekend) < 0) {
      return c.json({ success: false, error: '주말 가격이 올바르지 않습니다' }, 400)
    }

    const result = await c.env.DB.prepare(
      `INSERT INTO product_stay_rooms (
         product_id, name, description, display_order,
         base_guests, max_guests, extra_guest_fee, bed_config, room_size_sqm,
         base_price_weekday, base_price_weekend, base_price_holiday,
         total_inventory, amenities, image_urls, is_active
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).bind(
      productId, name, description || null, Number(display_order) || 0,
      Math.max(1, Number(base_guests) || 2),
      Math.max(1, Number(max_guests) || 2),
      Math.max(0, Number(extra_guest_fee) || 0),
      bed_config || null,
      room_size_sqm != null ? Number(room_size_sqm) : null,
      Math.floor(Number(base_price_weekday)),
      Math.floor(Number(base_price_weekend)),
      base_price_holiday != null ? Math.floor(Number(base_price_holiday)) : null,
      Math.max(1, Number(total_inventory) || 1),
      typeof amenities === 'string' ? amenities : JSON.stringify(amenities || []),
      typeof image_urls === 'string' ? image_urls : JSON.stringify(image_urls || []),
    ).run()

    return c.json({ success: true, data: { room_id: Number(result.meta.last_row_id) } })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 6. 객실 수정 ──────────────────────────────────────────────────────
sellerStaysRoutes.put('/stays/:productId/rooms/:roomId', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    const roomId = Number(c.req.param('roomId'))
    if (!Number.isFinite(productId) || !Number.isFinite(roomId)) {
      return c.json({ success: false, error: 'Invalid ID' }, 400)
    }
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }
    const body = await c.req.json<Record<string, any>>()

    const fields = [
      'name','description','display_order','base_guests','max_guests','extra_guest_fee',
      'bed_config','room_size_sqm',
      'base_price_weekday','base_price_weekend','base_price_holiday',
      'total_inventory','amenities','image_urls','is_active',
    ]
    const setParts: string[] = ["updated_at = datetime('now')"]
    const params: unknown[] = []
    for (const f of fields) {
      if (body[f] !== undefined) {
        setParts.push(`${f} = ?`)
        const v = body[f]
        params.push((f === 'amenities' || f === 'image_urls') && typeof v !== 'string'
          ? JSON.stringify(v)
          : (f === 'is_active' ? (v ? 1 : 0) : v))
      }
    }
    if (setParts.length === 1) return c.json({ success: false, error: '변경 사항 없음' }, 400)
    params.push(roomId, productId)

    await c.env.DB.prepare(
      `UPDATE product_stay_rooms SET ${setParts.join(', ')} WHERE id = ? AND product_id = ?`
    ).bind(...params).run()
    return c.json({ success: true })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 7. 객실 삭제 (활성 예약 없을 시) ──────────────────────────────────
sellerStaysRoutes.delete('/stays/:productId/rooms/:roomId', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    const roomId = Number(c.req.param('roomId'))
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }
    const active = await c.env.DB.prepare(
      `SELECT COUNT(*) as cnt FROM stay_bookings WHERE room_id = ? AND status IN ('pending','confirmed','checked_in')`
    ).bind(roomId).first<{ cnt: number }>()
    if (active && active.cnt > 0) {
      return c.json({ success: false, error: `진행 중인 예약 ${active.cnt}건 — 비활성화만 가능` }, 400)
    }
    await c.env.DB.prepare('DELETE FROM product_stay_rooms WHERE id = ? AND product_id = ?')
      .bind(roomId, productId).run()
    return c.json({ success: true })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 8. 캘린더 조회 (range) ────────────────────────────────────────────
sellerStaysRoutes.get('/stays/:productId/calendar', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }
    const from = c.req.query('from') || new Date().toISOString().slice(0, 10)
    const to = c.req.query('to') || new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)

    const rows = await c.env.DB.prepare(
      `SELECT * FROM product_stay_calendar
        WHERE product_id = ? AND stay_date BETWEEN ? AND ?
        ORDER BY stay_date, room_id`
    ).bind(productId, from, to).all<Record<string, unknown>>().catch(() => ({ results: [] }))
    return c.json({ success: true, data: rows.results || [] })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 9. 캘린더 bulk update — 날짜 범위 + 객실 단위 ────────────────────
//   body: { room_id, dates: [{date, available_count, price_override?, is_blocked?, blocked_reason?}] }
sellerStaysRoutes.put('/stays/:productId/calendar', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }
    const body = await c.req.json<{ room_id?: number; dates?: Array<{ date: string; available_count?: number; price_override?: number; is_blocked?: boolean; blocked_reason?: string }> }>()
    const roomId = Number(body.room_id)
    const dates = Array.isArray(body.dates) ? body.dates : []
    if (!Number.isFinite(roomId) || dates.length === 0) {
      return c.json({ success: false, error: 'room_id + dates 필요' }, 400)
    }
    if (dates.length > 365) return c.json({ success: false, error: '한번에 최대 365일까지' }, 400)

    const room = await c.env.DB.prepare('SELECT id FROM product_stay_rooms WHERE id = ? AND product_id = ?')
      .bind(roomId, productId).first<{ id: number }>()
    if (!room) return c.json({ success: false, error: '객실 없음' }, 404)

    // 1건씩 UPSERT (D1 batch 권장).
    for (const d of dates) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue
      const available = Math.max(0, Number(d.available_count) || 0)
      const priceOverride = d.price_override != null && Number.isFinite(Number(d.price_override))
        ? Math.floor(Number(d.price_override)) : null
      const blocked = d.is_blocked ? 1 : 0
      await c.env.DB.prepare(
        `INSERT INTO product_stay_calendar (room_id, product_id, stay_date, available_count, price_override, is_blocked, blocked_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(room_id, stay_date) DO UPDATE SET
           available_count = excluded.available_count,
           price_override = excluded.price_override,
           is_blocked = excluded.is_blocked,
           blocked_reason = excluded.blocked_reason,
           updated_at = datetime('now')`
      ).bind(roomId, productId, d.date, available, priceOverride, blocked, d.blocked_reason || null).run()
        .catch(swallow('seller:stays:calendar-upsert'))
    }
    return c.json({ success: true, data: { updated: dates.length } })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 10. 셀러의 예약 목록 ──────────────────────────────────────────────
sellerStaysRoutes.get('/stays/:productId/bookings', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const productId = Number(c.req.param('productId'))
    if (!(await ensureOwnsProduct(c, productId, sellerId))) {
      return c.json({ success: false, error: '권한 없음' }, 403)
    }
    const status = c.req.query('status') // 'confirmed', 'checked_in' 등
    const from = c.req.query('from')      // 'YYYY-MM-DD'
    const to = c.req.query('to')

    let sql = `SELECT b.*, r.name as room_name
                 FROM stay_bookings b
                 LEFT JOIN product_stay_rooms r ON r.id = b.room_id
                WHERE b.product_id = ? AND b.seller_id = ?`
    const params: unknown[] = [productId, sellerId]
    if (status) { sql += ' AND b.status = ?'; params.push(status) }
    if (from) { sql += ' AND b.check_in_date >= ?'; params.push(from) }
    if (to) { sql += ' AND b.check_in_date <= ?'; params.push(to) }
    sql += ' ORDER BY b.check_in_date DESC LIMIT 200'

    const rows = await c.env.DB.prepare(sql).bind(...params)
      .all<Record<string, unknown>>().catch(() => ({ results: [] }))
    return c.json({ success: true, data: rows.results || [] })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 11-13. 예약 상태 전이 (check-in / check-out / no-show) ────────────
async function transitionBooking(
  c: { env: Bindings; req: { header: (k: string) => string | undefined; param: (k: string) => string } & { json?: () => Promise<unknown> }; json: (data: unknown, status?: number) => Response },
  targetStatus: string,
  allowFrom: string[]
) {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    // 🛡️ 2026-05-18: CHECK 제약 대체 — 잘못된 status 호출 시 즉시 throw(dynamic import 라 직접 검사).
    const stayStatus = await import('../../../worker/utils/stay-status')
    if (!(stayStatus.STAY_BOOKING_STATUS as readonly string[]).includes(targetStatus)) {
      throw new Error(`invalid stay_bookings.status: ${targetStatus}`)
    }
    const bookingId = Number(c.req.param('bookingId'))
    if (!Number.isFinite(bookingId)) return c.json({ success: false, error: 'Invalid bookingId' }, 400)

    const booking = await c.env.DB.prepare(
      'SELECT id, seller_id, status FROM stay_bookings WHERE id = ?'
    ).bind(bookingId).first<{ id: number; seller_id: number; status: string }>()
    if (!booking) return c.json({ success: false, error: '예약 없음' }, 404)
    if (booking.seller_id !== sellerId) return c.json({ success: false, error: '권한 없음' }, 403)
    if (!allowFrom.includes(booking.status)) {
      return c.json({ success: false, error: `현재 상태 '${booking.status}' 에서 '${targetStatus}' 전이 불가` }, 400)
    }

    const setExtras: string[] = []
    const now = "datetime('now')"
    if (targetStatus === 'checked_in') {
      setExtras.push(`checked_in_at = ${now}`, `checked_in_by = ${sellerId}`)
    } else if (targetStatus === 'checked_out') {
      setExtras.push(`checked_out_at = ${now}`)
    } else if (targetStatus === 'no_show') {
      setExtras.push(`no_show_marked_at = ${now}`, `no_show_marked_by = ${sellerId}`)
    }

    // 🛡️ 2026-12-21 CAS — 읽은 상태 그대로일 때만 바꾼다(손님 취소·이용권 스캔과 겹치면 진 쪽은 409).
    const moved = await c.env.DB.prepare(
      `UPDATE stay_bookings
          SET status = ?, updated_at = datetime('now')${setExtras.length ? ', ' + setExtras.join(', ') : ''}
        WHERE id = ? AND status = ?`
    ).bind(targetStatus, bookingId, booking.status).run()
    if ((moved.meta?.changes ?? 0) === 0) return c.json({ success: false, error: '예약 상태가 방금 바뀌었어요. 새로고침해 주세요' }, 409)

    await c.env.DB.prepare(
      `INSERT INTO stay_booking_status_log (booking_id, prev_status, new_status, changed_by_role, changed_by_id, reason)
       VALUES (?, ?, ?, 'seller', ?, NULL)`
    ).bind(bookingId, booking.status, targetStatus, sellerId).run().catch(swallow('stay:status-log'))

    // 🏡 숙소=이용권 통일 — 손으로 체크인해도 묶인 이용권을 같이 사용 처리(재스캔 방지 + 정산 원장).
    const ctx = (c as unknown as { executionCtx?: { waitUntil?: (p: Promise<unknown>) => void } }).executionCtx
    if (targetStatus === 'checked_in') await (await import('../../group-buy/api/stay-voucher-unify')).settleStayVoucherAfterManual(c.env.DB, { bookingId, sellerId, waitUntil: (p) => { ctx?.waitUntil?.(p) } })

    return c.json({ success: true })
  } catch (err) {
    // helper 함수 — c 는 부분 mock. safeError 직접 못 씀.
    console.error('[seller-stays:transition] error:', err)
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500)
  }
}

// 🛡️ 2026-05-18: voucher 모드 사용 처리 — body { check_in_date, check_out_date } → voucher_used_* 기록 + checked_out.
sellerStaysRoutes.patch('/stays/bookings/:bookingId/use-voucher', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const bookingId = Number(c.req.param('bookingId'))
    if (!Number.isFinite(bookingId)) return c.json({ success: false, error: 'Invalid bookingId' }, 400)

    const booking = await c.env.DB.prepare(
      'SELECT id, seller_id, status, sale_mode, voucher_expires_at, voucher_used_at FROM stay_bookings WHERE id = ?'
    ).bind(bookingId).first<{
      id: number; seller_id: number; status: string;
      sale_mode: string | null; voucher_expires_at: string | null; voucher_used_at: string | null;
    }>()
    if (!booking) return c.json({ success: false, error: '예약 없음' }, 404)
    if (booking.seller_id !== sellerId) return c.json({ success: false, error: '권한 없음' }, 403)
    if (booking.sale_mode !== 'voucher') return c.json({ success: false, error: 'voucher 모드 예약만 가능' }, 400)
    if (booking.voucher_used_at) return c.json({ success: false, error: '이미 사용된 voucher' }, 400)
    if (booking.status !== 'confirmed') return c.json({ success: false, error: '결제 완료된 예약만 사용 가능' }, 400)
    if (booking.voucher_expires_at && new Date(booking.voucher_expires_at) < new Date()) {
      return c.json({ success: false, error: '만료된 voucher' }, 400)
    }

    const body = await c.req.json<{ check_in_date?: string; check_out_date?: string }>()
      .catch(() => ({} as { check_in_date?: string; check_out_date?: string }))
    const usedCheckIn = String(body?.check_in_date || '').trim()
    const usedCheckOut = String(body?.check_out_date || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(usedCheckIn) || !/^\d{4}-\d{2}-\d{2}$/.test(usedCheckOut)) {
      return c.json({ success: false, error: '실제 체크인/체크아웃 날짜 필요' }, 400)
    }

    await c.env.DB.prepare(
      `UPDATE stay_bookings
          SET voucher_used_at = datetime('now'),
              voucher_used_check_in = ?,
              voucher_used_check_out = ?,
              status = 'checked_out',
              checked_in_at = COALESCE(checked_in_at, datetime('now')),
              checked_in_by = COALESCE(checked_in_by, ?),
              checked_out_at = datetime('now'),
              updated_at = datetime('now')
        WHERE id = ?`
    ).bind(usedCheckIn, usedCheckOut, sellerId, bookingId).run()

    await c.env.DB.prepare(
      `INSERT INTO stay_booking_status_log (booking_id, prev_status, new_status, changed_by_role, changed_by_id, reason)
       VALUES (?, ?, 'checked_out', 'seller', ?, 'voucher 사용 — 실제 체크인-체크아웃')`
    ).bind(bookingId, booking.status, sellerId).run().catch(() => { /* noop */ })

    // 🏡 숙소=이용권 통일 — 숙박권 수동 사용도 묶인 이용권을 같이 사용 처리(정산 원장 포함).
    await (await import('../../group-buy/api/stay-voucher-unify')).settleStayVoucherAfterManual(c.env.DB, { bookingId, sellerId, waitUntil: (p) => c.executionCtx.waitUntil(p) })

    return c.json({ success: true })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

sellerStaysRoutes.patch('/stays/bookings/:bookingId/check-in',
  cors(), (c) => transitionBooking(c, 'checked_in', ['confirmed']))
sellerStaysRoutes.patch('/stays/bookings/:bookingId/check-out',
  cors(), (c) => transitionBooking(c, 'checked_out', ['checked_in']))
sellerStaysRoutes.patch('/stays/bookings/:bookingId/no-show',
  cors(), (c) => transitionBooking(c, 'no_show', ['confirmed']))

// 🏡 2026-12-21 사장님 취소(매장 사정 — 오버부킹·시설 문제) — 언제나 **전액 환불**. 이미 체크인(이용권 사용)된 예약은 거절.
//   뼈대는 어드민 환불과 공용(stay-refund-core.ts): 이용권 선점 · 예약 CAS · 다객실 금액 · 회수 · 재고 · 손님 알림.
sellerStaysRoutes.patch('/stays/bookings/:bookingId/cancel', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const bookingId = Number(c.req.param('bookingId'))
    if (!Number.isFinite(bookingId)) return c.json({ success: false, error: 'Invalid bookingId' }, 400)
    const body = await c.req.json<{ reason?: string }>().catch(() => ({} as { reason?: string }))
    const reason = String(body?.reason || '').trim().slice(0, 300)
    if (reason.length < 2) return c.json({ success: false, error: '취소 사유를 적어 주세요' }, 400)
    const { runStayRefund } = await import('../../group-buy/api/stay-refund-core')
    const r = await runStayRefund(c.env.DB, {
      bookingId, actor: 'seller', actorId: sellerId, sellerId, reason,
      tossEnv: c.env as unknown as { TOSS_SECRET_KEY?: string },
      waitUntil: (p) => { try { c.executionCtx.waitUntil(p) } catch { /* no ctx */ } },
    })
    if (!r.ok) return c.json({ success: false, code: r.code, error: r.error }, r.httpStatus)
    return c.json({ success: true, data: { refund_amount: r.refundAmount, refund_done: r.refundDone, refund_error: r.refundError } })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 14. 셀러 숙소 KPI (대시보드용 — OCC, ADR, RevPAR) ────────────────
//   OCC (Occupancy Rate) = 예약된 객실-일 / 전체 객실-일 × 100
//   ADR (Average Daily Rate) = 총 매출 / 예약된 객실-일
//   RevPAR (Revenue Per Available Room) = 총 매출 / 전체 객실-일 = OCC × ADR
sellerStaysRoutes.get('/stays-kpi', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const days = Math.min(90, Math.max(1, intParam(c.req.query('days'), 30)))
    const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)

    // 1) 총 객실 수 (셀러 전체).
    const totalRoomsRow = await c.env.DB.prepare(
      `SELECT COALESCE(SUM(r.total_inventory), 0) as n
         FROM product_stay_rooms r
         INNER JOIN products p ON p.id = r.product_id
        WHERE p.seller_id = ? AND r.is_active = 1`
    ).bind(sellerId).first<{ n: number }>()
    const totalRooms = totalRoomsRow?.n || 0

    // 2) 기간 내 예약된 객실-일 + 매출.
    const bookingRow = await c.env.DB.prepare(
      `SELECT COUNT(*) as bookings,
              COALESCE(SUM(nights), 0) as room_nights,
              COALESCE(SUM(total_amount), 0) as revenue
         FROM stay_bookings
        WHERE seller_id = ?
          AND status IN ('confirmed','checked_in','checked_out')
          AND check_in_date >= ?`
    ).bind(sellerId, since).first<{ bookings: number; room_nights: number; revenue: number }>()

    const bookings = bookingRow?.bookings || 0
    const roomNights = bookingRow?.room_nights || 0
    const revenue = bookingRow?.revenue || 0

    // 3) 노쇼/취소.
    const noShowRow = await c.env.DB.prepare(
      `SELECT
         SUM(CASE WHEN status='no_show' THEN 1 ELSE 0 END) as no_show,
         SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) as cancelled,
         SUM(CASE WHEN status='refunded' THEN 1 ELSE 0 END) as refunded,
         SUM(CASE WHEN status='dispute' THEN 1 ELSE 0 END) as dispute
       FROM stay_bookings
      WHERE seller_id = ? AND check_in_date >= ?`
    ).bind(sellerId, since).first<{ no_show: number; cancelled: number; refunded: number; dispute: number }>()

    // 4) OCC / ADR / RevPAR 계산.
    const availableRoomNights = totalRooms * days
    const occ = availableRoomNights > 0 ? (roomNights / availableRoomNights) * 100 : 0
    const adr = roomNights > 0 ? Math.round(revenue / roomNights) : 0
    const revpar = availableRoomNights > 0 ? Math.round(revenue / availableRoomNights) : 0

    // 5) 평균 평점.
    const ratingRow = await c.env.DB.prepare(
      `SELECT AVG(r.rating_overall) as avg, COUNT(*) as cnt
         FROM stay_booking_reviews r
         INNER JOIN products p ON p.id = r.product_id
        WHERE p.seller_id = ? AND r.is_visible = 1`
    ).bind(sellerId).first<{ avg: number | null; cnt: number }>()

    return c.json({
      success: true,
      data: {
        period_days: days,
        total_rooms: totalRooms,
        available_room_nights: availableRoomNights,
        bookings,
        room_nights: roomNights,
        revenue,
        occupancy_rate: Math.round(occ * 10) / 10,    // 소수점 1자리
        adr,
        revpar,
        no_show_count: noShowRow?.no_show || 0,
        cancelled_count: noShowRow?.cancelled || 0,
        refunded_count: noShowRow?.refunded || 0,
        dispute_count: noShowRow?.dispute || 0,
        avg_rating: ratingRow?.avg || null,
        review_count: ratingRow?.cnt || 0,
      },
    })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 15. 셀러 전체 예약 (모든 숙소 통합) ──────────────────────────────
sellerStaysRoutes.get('/stays-bookings', cors(), async (c) => {
  const sellerId = await getSellerId(c)
  if (!sellerId) return c.json({ success: false, error: '인증 필요' }, 401)
  try {
    const status = c.req.query('status')
    const from = c.req.query('from')
    const to = c.req.query('to')

    let sql = `SELECT b.*, p.name as product_name, r.name as room_name
                 FROM stay_bookings b
                 LEFT JOIN products p ON p.id = b.product_id
                 LEFT JOIN product_stay_rooms r ON r.id = b.room_id
                WHERE b.seller_id = ?`
    const params: unknown[] = [sellerId]
    if (status) { sql += ' AND b.status = ?'; params.push(status) }
    if (from) { sql += ' AND b.check_in_date >= ?'; params.push(from) }
    if (to) { sql += ' AND b.check_in_date <= ?'; params.push(to) }
    sql += ' ORDER BY b.check_in_date DESC LIMIT 200'

    const rows = await c.env.DB.prepare(sql).bind(...params)
      .all<Record<string, unknown>>().catch(() => ({ results: [] }))
    return c.json({ success: true, data: rows.results || [] })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})

// ─── 16. 어메니티 lookup (셀러 등록 폼에서 표시용) ──────────────────
sellerStaysRoutes.get('/stays-amenities', cors(), async (c) => {
  try {
    const rows = await c.env.DB.prepare(
      `SELECT code, label_ko, label_en, icon_emoji, category
         FROM stay_property_amenities
        WHERE is_active = 1 ORDER BY display_order, code`
    ).all<Record<string, unknown>>().catch(() => ({ results: [] }))
    return c.json({ success: true, data: rows.results || [] })
  } catch (err) {
    return safeError(c, err, '요청 처리 중 오류가 발생했습니다', '[seller-stays]')
  }
})


// 🛡️ 2026-05-19: ensure* per-worker 메모이제이션 (파일 끝).
const _done_ensureOwnsProduct = new WeakSet<object>()
