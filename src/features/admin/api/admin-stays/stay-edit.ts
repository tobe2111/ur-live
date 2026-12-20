/**
 * 🏨 어드민 숙소 대리 입력 (2026-12-20 플레이가비 세팅 문의 — 대표 *"오빠가 직접 넣어주세요"*)
 *
 *   PUT /admin/stays/:productId/info            — `product_stay_info` 칸(셀러 수정과 **같은 목록** `STAY_INFO_EDIT_FIELDS`)
 *   PUT /admin/stays/:productId/calendar-prices — 날짜별 요금만 덮는다(막은 날·남은 객실 수는 그대로 둔다)
 *
 * 왜 있나: 그날 숙소 소개·시설·취소 정책·좌표를 넣을 화면이 셀러·에이전시 어디에도 없었고, 어드민에도 숙소를 고치는
 * 경로가 없어 **사장님이 보낸 정보를 아무도 페이지에 못 넣었다.** 입력칸은 같은 PR 에서 셀러 화면에 생겼다 —
 * 이 경로는 운영자가 대신 넣어야 할 때(마감이 걸린 세팅 등)를 위한 것이다. 인증은 `adminApp.use('*', requireAdmin())`.
 * 쓸 때마다 감사 로그를 남긴다.
 */
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Env } from '@/worker/types/env'
import { writeAuditLog } from '@/worker/middleware/admin-security'
import { safeError } from '@/worker/utils/safe-error'
import { STAY_INFO_EDIT_FIELDS, STAY_INFO_JSON_FIELDS } from '../../../seller/api/stay-info-fields'
import { cleanStayUseNote, resolveStaySale } from '@/shared/stay-sale-mode'
import { isStayCancelPolicy } from '@/shared/stay-cancel-policy'

export const adminStayEditRoutes = new Hono<{ Bindings: Env }>()

adminStayEditRoutes.put('/stays/:productId/info', cors(), async (c) => {
  try {
    const productId = Number(c.req.param('productId'))
    if (!Number.isInteger(productId) || productId <= 0) return c.json({ success: false, error: 'Invalid productId' }, 400)
    const has = await c.env.DB.prepare('SELECT product_id FROM product_stay_info WHERE product_id = ?').bind(productId).first()
    if (!has) return c.json({ success: false, error: '숙소 정보 없음' }, 404)
    const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>))
    if (body.sale_mode !== undefined) {
      const sale = resolveStaySale(body)
      if (!sale.ok) return c.json({ success: false, error: sale.error }, 400)
      body.sale_mode = sale.sale_mode; body.voucher_validity_days = sale.voucher_validity_days
    }
    if (body.house_rules !== undefined) body.house_rules = cleanStayUseNote(body.house_rules)
    if (body.cancellation_policy !== undefined && !isStayCancelPolicy(body.cancellation_policy)) {
      return c.json({ success: false, error: '알 수 없는 취소 정책' }, 400)
    }
    const sets: string[] = ["updated_at = datetime('now')"]
    const params: unknown[] = []
    const changed: string[] = []
    for (const f of STAY_INFO_EDIT_FIELDS) {
      const v = body[f]
      if (v === undefined) continue
      sets.push(`${f} = ?`); changed.push(f)
      params.push(STAY_INFO_JSON_FIELDS.has(f) && typeof v !== 'string' ? JSON.stringify(v) : v)
    }
    if (!changed.length) return c.json({ success: false, error: '변경 사항 없음' }, 400)
    params.push(productId)
    await c.env.DB.prepare(`UPDATE product_stay_info SET ${sets.join(', ')} WHERE product_id = ?`).bind(...params).run()
    await writeAuditLog(c, { action: 'admin_edit_stay_info', targetType: 'product', targetId: String(productId), after: { fields: changed } })
    return c.json({ success: true, data: { changed } })
  } catch (err) {
    return safeError(c, err, '숙소 정보 저장 중 오류가 발생했습니다', '[admin-stay-edit]')
  }
})

adminStayEditRoutes.put('/stays/:productId/calendar-prices', cors(), async (c) => {
  try {
    const productId = Number(c.req.param('productId'))
    const body = await c.req.json<{ room_id?: number; prices?: Array<{ date?: string; price?: number | null }> }>().catch(() => ({} as { room_id?: number; prices?: Array<{ date?: string; price?: number | null }> }))
    const roomId = Number(body.room_id)
    const prices = Array.isArray(body.prices) ? body.prices : []
    if (!Number.isInteger(productId) || !Number.isInteger(roomId) || !prices.length) return c.json({ success: false, error: 'room_id + prices 필요' }, 400)
    if (prices.length > 366) return c.json({ success: false, error: '한번에 최대 366일까지' }, 400)
    const room = await c.env.DB.prepare('SELECT id, total_inventory FROM product_stay_rooms WHERE id = ? AND product_id = ?')
      .bind(roomId, productId).first<{ id: number; total_inventory: number }>()
    if (!room) return c.json({ success: false, error: '객실 없음' }, 404)
    const stmts = []
    for (const p of prices) {
      if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) continue
      const price = p.price == null ? null : Math.floor(Number(p.price))
      if (price != null && (!Number.isFinite(price) || price < 0 || price > 10_000_000)) continue
      // 요금만 바꾼다 — 이미 있는 줄의 남은 객실·막은 날은 건드리지 않는다.
      stmts.push(c.env.DB.prepare(
        `INSERT INTO product_stay_calendar (room_id, product_id, stay_date, available_count, price_override, is_blocked)
         VALUES (?, ?, ?, ?, ?, 0)
         ON CONFLICT(room_id, stay_date) DO UPDATE SET price_override = excluded.price_override`,
      ).bind(roomId, productId, p.date, Math.max(0, Number(room.total_inventory) || 1), price))
    }
    if (!stmts.length) return c.json({ success: false, error: '유효한 날짜 없음' }, 400)
    await c.env.DB.batch(stmts)
    await writeAuditLog(c, { action: 'admin_edit_stay_prices', targetType: 'product', targetId: String(productId), after: { room_id: roomId, days: stmts.length } })
    return c.json({ success: true, data: { days: stmts.length } })
  } catch (err) {
    return safeError(c, err, '날짜별 요금 저장 중 오류가 발생했습니다', '[admin-stay-edit]')
  }
})
