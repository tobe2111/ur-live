/**
 * 🗓️ 시간 예약의 두 관문 (2026-12-24)
 *
 * 🩸 종전 `POST /api/appointments/book` 은 주문을 **전혀 보지 않았다**(남의 주문·다른 상품·이미 쓴 이용권도 통과).
 *   취소는 예약에 적힌 주문을 전액 돌려주므로, 다 쓴 이용권의 주문으로 예약을 잡고 취소하면 돈이 나갔다.
 *   돌려준 뒤에도 이용권은 '미사용' 으로 남았다(자기 손으로 짠 환불이라 이용권·커미션을 안 되돌렸다).
 *   라이브 예약은 0건이라 악용은 없었다.
 * ⇒ 잡을 때는 "내가 산, 아직 안 쓴, 이 상품의 주문" 만 받고, 취소 환불은 주문 취소와 같은 규칙·같은 함수를 지난다.
 */
import { voucherOrderSelfCancelBlock } from '../../../worker/utils/order-refund-guards'
import { refundOrderFully } from '../../../worker/utils/order-refund'

const KST = 9 * 3600_000
/** 한국 시각의 오늘 날짜와 지금 시:분. */
export function kstNow(now = Date.now()): { date: string; time: string } {
  const s = new Date(now + KST).toISOString()
  return { date: s.slice(0, 10), time: s.slice(11, 16) }
}
/** 이미 지난 시간인가(한국 시각). */
export function slotPassed(date: string, start: string, now = Date.now()): boolean {
  const k = kstNow(now)
  return date < k.date || (date === k.date && start <= k.time)
}

/** 예약을 잡아도 되는 주문인가. 막을 이유(문구) 또는 null. 조회 실패는 막는다. */
export async function appointmentOrderBlock(DB: D1Database, p: { orderId: number | null; userId: string; productId: number }): Promise<string | null> {
  const no = '이 상품을 산 주문에서만 예약할 수 있어요'
  if (p.orderId === null || !Number.isInteger(p.orderId) || p.orderId <= 0) return no
  const row = await DB.prepare(
    `SELECT (SELECT COUNT(*) FROM vouchers v WHERE v.order_id = o.id AND v.product_id = ?) AS total,
            (SELECT COUNT(*) FROM vouchers v WHERE v.order_id = o.id AND v.product_id = ? AND LOWER(v.status) = 'unused') AS live,
            (SELECT COUNT(*) FROM appointment_bookings a WHERE a.order_id = o.id AND a.product_id = ? AND a.status = 'confirmed') AS booked
       FROM orders o
      WHERE o.id = ? AND o.user_id = ? AND UPPER(o.status) IN ('PAID', 'DONE', 'DELIVERED')
        AND EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.product_id = ?)`,
  ).bind(p.productId, p.productId, p.productId, p.orderId, p.userId, p.productId)
    .first<{ total: number; live: number; booked: number }>().catch(() => null)
  if (!row) return no
  if (Number(row.total) > 0 && Number(row.live) === 0) return '이미 쓴 이용권이라 예약할 수 없어요'
  if (Number(row.booked) > 0) return '이미 예약을 잡은 이용권이에요'
  return null
}

export interface AppointmentRefund { method: 'deal' | 'toss' | 'none'; amount?: number; status: string }

/**
 * 예약 취소의 환불. 손님이 주문을 취소할 때와 **같은 규칙**(미사용 · 구매 7일 안)을 지나고, 되돌리기도 같은 함수가 한다
 * (카드/딜 · 이용권 · 커미션). 규칙에 걸리면 돈은 그대로 두고 예약만 풀린다 — 이용권이 남아 있으면 다시 잡을 수 있다.
 */
export async function refundCancelledAppointment(
  DB: D1Database, env: { TOSS_SECRET_KEY?: string },
  p: { appointmentId: number; orderId: number; userId: string; reason: string },
): Promise<AppointmentRefund> {
  const order = await DB.prepare('SELECT id, payment_method, user_id FROM orders WHERE id = ?')
    .bind(p.orderId).first<{ id: number; payment_method: string | null; user_id: string }>()
  if (!order || String(order.user_id) !== p.userId) return { method: 'none', status: 'no_order' }
  const block = await voucherOrderSelfCancelBlock(DB, Number(order.id), {})
  if (block) return { method: 'none', status: 'kept' }
  const method = String(order.payment_method || '').toLowerCase().startsWith('deal') ? 'deal' : 'toss'
  const r = await refundOrderFully(DB, env, Number(order.id), { reason: p.reason })
  const status = !r.ok ? 'failed' : r.already ? 'already_refunded' : 'refunded'
  await DB.prepare(`UPDATE appointment_bookings SET refund_status = ?, refund_processed_at = datetime('now') WHERE id = ?`)
    .bind(r.ok ? 'refunded' : 'failed', p.appointmentId).run()
  return { method, amount: r.refundAmount, status }
}
