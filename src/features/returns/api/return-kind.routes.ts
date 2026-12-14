/**
 * 📦 2026-12-14 취소 요청(준비중) · 교환 발송 — `returns.routes.ts`(동결 파일)를 키우지 않으려고 따로 둔다.
 *   배럴(`./index.ts`)이 같은 `/api/returns` 아래에 합친다.
 *
 *   POST /cancel-request         손님: 준비중 주문 취소 요청
 *   PUT  /:id/approve-cancel     판매자·어드민: 취소 요청 승인 = 전액 환불(refundOrderFully SSOT)
 *   PUT  /:id/exchange-ship      판매자·어드민: 검수 끝난 교환 건에 새 상품 송장 등록(환불 없음)
 *
 * 💸 머니: approve-cancel 만 돈을 움직인다 — 반품 건을 먼저 선점(requested→approved)하고
 *   환불이 실패하면 되돌린다(claim-before-credit). 환불 자체는 `refundOrderFully` 가
 *   주문 CAS·딜 복원·쿠폰·커미션 역전까지 한다(직접 Toss 호출 0).
 */
import { Hono } from 'hono'
import type { Env } from '../../../worker/types/env'
import { requireAuth, requireUser, getCurrentUser } from '../../../worker/middleware/auth'
import { adminRbacMiddleware } from '../../../worker/middleware/admin-rbac'
import { rateLimit } from '../../../worker/middleware/rate-limit'
import { safeError } from '../../../worker/utils/safe-error'
import { swallow } from '../../../worker/utils/swallow'
import { createDashboardNotification } from '../../notifications/api/dashboard-notifications.routes'
import { canRequestCancel, getReturnKind, setReturnKind, ensureReturnKindTable, OPEN_RETURN_SQL } from './return-kind'

export const returnKindRoutes = new Hono<{ Bindings: Env }>()
for (const p of ['/:id/approve-cancel', '/:id/exchange-ship']) returnKindRoutes.use(p, adminRbacMiddleware())

const notify = async (DB: D1Database, userId: string | number | null, type: string, title: string, msg: string) => {
  if (userId == null) return
  try {
    const { notifyUser } = await import('../../../lib/notifications')
    await notifyUser(DB, String(userId), type, title, msg, '/my-returns')
  } catch { /* fire and forget */ }
}

returnKindRoutes.post('/cancel-request', rateLimit({ action: 'return_request', max: 10, windowSec: 3600 }), requireUser(), async (c) => {
  try {
    const user = getCurrentUser(c)
    if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401)
    const { DB } = c.env
    await ensureReturnKindTable(DB)
    const body = await c.req.json<{ order_id?: number; reason?: string; detail_reason?: string }>().catch(() => ({} as { order_id?: number; reason?: string; detail_reason?: string }))
    const orderId = Number(body.order_id)
    const reason = String(body.reason || '').trim().slice(0, 100)
    if (!Number.isInteger(orderId) || orderId <= 0 || !reason) return c.json({ success: false, error: '주문과 취소 사유를 골라 주세요' }, 400)

    const order = await DB.prepare('SELECT id, order_number, user_id, seller_id, status, total_amount FROM orders WHERE id = ?')
      .bind(orderId).first<{ id: number; order_number: string; user_id: string; seller_id: number | null; status: string; total_amount: number | null }>()
    if (!order) return c.json({ success: false, error: '주문을 찾을 수 없습니다' }, 404)
    if (String(order.user_id) !== String(user.id)) return c.json({ success: false, error: '본인의 주문만 취소 요청할 수 있습니다' }, 403)
    const elig = canRequestCancel(order.status)
    if (!elig.ok) return c.json({ success: false, error: elig.error }, 400)

    const open = await DB.prepare(`SELECT r.id FROM returns r WHERE r.order_id = ? AND ${OPEN_RETURN_SQL}`).bind(orderId).first()
    if (open) return c.json({ success: false, error: '이미 진행 중인 요청이 있어요' }, 400)

    const ins = await DB.prepare(`INSERT INTO returns (order_id, order_number, user_id, seller_id, status, reason, detail_reason, refund_amount) VALUES (?, ?, ?, ?, 'requested', ?, ?, ?)`)
      .bind(orderId, order.order_number, String(user.id), order.seller_id, reason, body.detail_reason ? String(body.detail_reason).slice(0, 1000) : null, order.total_amount ?? 0).run()
    const returnId = Number(ins.meta?.last_row_id)
    await setReturnKind(DB, returnId, 'cancel')

    createDashboardNotification(DB, 'admin', null, 'return_request', '취소 요청', `주문: ${order.order_number}`, '/admin/returns').catch(swallow('returns:cancel-request'))
    if (order.seller_id) createDashboardNotification(DB, 'seller', String(order.seller_id), 'return_request', '취소 요청 접수', `발송 전이면 '취소 승인'을 눌러 주세요 · 주문: ${order.order_number}`, '/seller/returns').catch(swallow('returns:cancel-request'))
    return c.json({ success: true, message: '취소 요청을 보냈어요', data: { id: returnId } })
  } catch (err) {
    return safeError(c, err, '취소 요청 처리 중 오류가 발생했습니다', '[returns:cancel-request]')
  }
})

async function loadForActor(c: { env: Env }, returnId: string, user: { id: string | number; type?: string }) {
  const row = await c.env.DB.prepare('SELECT id, order_id, user_id, seller_id, status, reason FROM returns WHERE id = ?')
    .bind(returnId).first<{ id: number; order_id: number; user_id: string | number | null; seller_id: number | null; status: string; reason: string }>()
  if (!row) return { error: '요청을 찾을 수 없습니다', status: 404 as const }
  if (user.type !== 'admin' && Number(row.seller_id) !== Number(user.id)) return { error: 'forbidden', status: 403 as const }
  return { row }
}

returnKindRoutes.put('/:id/approve-cancel', rateLimit({ action: 'refund', max: 10, windowSec: 3600 }), requireAuth(), async (c) => {
  try {
    const user = getCurrentUser(c)
    if (!user || (user.type !== 'seller' && user.type !== 'admin')) return c.json({ success: false, error: 'forbidden' }, 403)
    const { DB } = c.env
    const returnId = c.req.param('id')!
    const got = await loadForActor(c, returnId, user)
    if ('error' in got) return c.json({ success: false, error: got.error }, got.status)
    const { row } = got
    const kind = await getReturnKind(DB, returnId)
    if (kind.request_type !== 'cancel') return c.json({ success: false, error: '취소 요청이 아닙니다' }, 400)
    if (row.status !== 'requested') return c.json({ success: false, error: '이미 처리된 요청입니다' }, 409)

    const order = await DB.prepare('SELECT status FROM orders WHERE id = ?').bind(row.order_id).first<{ status: string }>()
    if (String(order?.status || '').toUpperCase() !== 'PREPARING') {
      return c.json({ success: false, error: '이미 발송했거나 준비중이 아닌 주문이에요. 요청을 거절하고 받은 뒤 반품으로 안내해 주세요.', code: 'NOT_PREPARING' }, 409)
    }

    // ① 선점 — 동시에 두 번 눌러도 환불은 한 번
    const claim = await DB.prepare(`UPDATE returns SET status = 'approved', approved_at = datetime('now') WHERE id = ? AND status = 'requested'`).bind(returnId).run()
    if ((claim.meta?.changes ?? 0) === 0) return c.json({ success: false, error: '이미 처리 중인 요청입니다' }, 409)

    // ② 환불 — SSOT. 실패하면 선점을 되돌려 다시 누를 수 있게 한다.
    const { refundOrderFully } = await import('../../../worker/utils/order-refund')
    const r = await refundOrderFully(DB, c.env, row.order_id, { reason: `취소 요청 승인: ${row.reason}`, ...(user.type === 'admin' ? {} : { expectSellerId: user.id }) })
    if (!r.ok) {
      await DB.prepare(`UPDATE returns SET status = 'requested', approved_at = NULL WHERE id = ? AND status = 'approved'`).bind(returnId).run().catch(swallow('returns:approve-cancel-revert'))
      return c.json({ success: false, error: r.error || '환불 처리에 실패했습니다', code: r.code }, (r.status || 400) as 400)
    }
    await DB.prepare(`UPDATE returns SET status = 'refunded', refunded_at = datetime('now') WHERE id = ? AND status = 'approved'`).bind(returnId).run()
    await notify(DB, row.user_id, 'return_approved', '취소 완료', '요청하신 주문 취소가 승인되어 환불되었어요.')
    return c.json({ success: true, message: '취소를 승인하고 환불했어요' })
  } catch (err) {
    return safeError(c, err, '취소 승인 처리 중 오류가 발생했습니다', '[returns:approve-cancel]')
  }
})

returnKindRoutes.put('/:id/exchange-ship', rateLimit({ action: 'return_inspect', max: 60, windowSec: 60 }), requireAuth(), async (c) => {
  try {
    const user = getCurrentUser(c)
    if (!user || (user.type !== 'seller' && user.type !== 'admin')) return c.json({ success: false, error: 'forbidden' }, 403)
    const { DB } = c.env
    const returnId = c.req.param('id')!
    const body = await c.req.json<{ shipping_company?: string; tracking_number?: string }>().catch(() => ({} as { shipping_company?: string; tracking_number?: string }))
    const tracking = String(body.tracking_number || '').replace(/\s+/g, '').slice(0, 40)
    if (!tracking || !body.shipping_company) return c.json({ success: false, error: '택배사와 송장번호를 입력해 주세요' }, 400)
    const got = await loadForActor(c, returnId, user)
    if ('error' in got) return c.json({ success: false, error: got.error }, got.status)
    const kind = await getReturnKind(DB, returnId)
    if (kind.request_type !== 'exchange') return c.json({ success: false, error: '교환 요청이 아닙니다' }, 400)
    if (got.row.status !== 'inspected') return c.json({ success: false, error: '돌아온 상품 검수를 마친 교환만 발송할 수 있어요' }, 400)

    const { normalizeCourierKey } = await import('../../../worker/utils/courier-codes')
    const courier = normalizeCourierKey(body.shipping_company) || String(body.shipping_company).trim().slice(0, 40)
    const up = await DB.prepare(`UPDATE return_request_meta SET exchange_courier = ?, exchange_tracking = ?, exchanged_at = datetime('now') WHERE return_id = ? AND exchanged_at IS NULL`)
      .bind(courier, tracking, Number(returnId)).run()
    if ((up.meta?.changes ?? 0) === 0) return c.json({ success: false, error: '이미 발송 처리된 교환입니다' }, 409)
    await notify(DB, got.row.user_id, 'order_status', '교환 상품을 보냈어요', `송장번호 ${tracking}`)
    return c.json({ success: true, message: '교환 상품 발송을 등록했어요' })
  } catch (err) {
    return safeError(c, err, '교환 발송 처리 중 오류가 발생했습니다', '[returns:exchange-ship]')
  }
})
