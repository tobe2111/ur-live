/**
 * 📦 2026-12-14 택배 주문의 시간 경과 처리 — 배송완료 ≠ 구매확정(shared/purchase-confirm.ts).
 *
 * 종전엔 scheduled-cleanup 의 한 문장이 발송 7일 지난 주문을 **배송완료 + 정산확정으로 한꺼번에, 손님에게 아무 말 없이**
 * 바꿨다(대표 감사 1번). 이제 두 단계이고 첫 단계는 손님에게 알린다:
 *   ① 발송 7일 지났는데 추적이 못 잡은 주문 → 배송완료로 **추정** + 알림(못 받았으면 문의·반품).
 *   ② 배송완료 7일 지나도 손님이 확정·반품을 안 했으면 구매확정. 진행 중 반품·교환이 있으면 건너뛴다.
 * ⚠️ 어느 단계도 돈을 움직이지 않는다 — 택배 매출 송금은 원장 보류 14일이 정한다(order-ledger-credit.ts).
 */
import { SHIPPING_DEFAULTS } from '../../shared/constants/policy'
import { AUTO_PURCHASE_CONFIRM_DAYS } from '../../shared/purchase-confirm'
import { ensureReturnKindTable, OPEN_RETURN_SQL } from '../../features/returns/api/return-kind'

export async function runShippingAutoConfirm(DB: D1Database): Promise<{ auto_delivered: number; auto_confirmed: number }> {
  const days = SHIPPING_DEFAULTS.AUTO_DELIVERED_AFTER_DAYS
  let auto_delivered = 0
  const { results: due = [] } = await DB.prepare(`
    SELECT id, user_id, order_number FROM orders
    WHERE status = 'SHIPPING' AND shipped_at < datetime('now', ?)
      AND (settlement_status IS NULL OR settlement_status = 'pending')
    LIMIT 50
  `).bind(`-${days} days`).all<{ id: number; user_id: number | string | null; order_number: string | null }>()
  for (const o of due) {
    // CAS — 추적 cron 이 먼저 잡았으면 0행이라 알림도 안 보낸다(중복 알림 0).
    const r = await DB.prepare(
      "UPDATE orders SET status = 'DELIVERED', delivered_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'SHIPPING'"
    ).bind(o.id).run().catch(() => null)
    if (!r || (r.meta?.changes ?? 0) === 0) continue
    auto_delivered++
    if (o.user_id == null) continue
    try {
      const { notifyUser } = await import('../../lib/notifications')
      await notifyUser(DB, String(o.user_id), 'order_status', '📦 배송완료로 처리했어요',
        `주문 ${o.order_number || o.id} — 발송 ${days}일이 지나 배송완료로 바꿨어요. 아직 못 받으셨으면 주문 내역에서 문의하거나 반품을 신청해 주세요.`, '/my-orders')
    } catch { /* 알림 실패는 상태 변경을 되돌리지 않는다 */ }
  }

  await ensureReturnKindTable(DB) // 📦 교환 발송까지 끝난 교환은 '진행 중'이 아니다 — 그 판정이 옆 표를 본다
  const { meta } = await DB.prepare(`
    UPDATE orders SET settlement_status = 'confirmed', updated_at = datetime('now')
    WHERE status = 'DELIVERED' AND delivered_at < datetime('now', ?)
      AND (settlement_status IS NULL OR settlement_status = 'pending')
      AND NOT EXISTS (SELECT 1 FROM returns r WHERE r.order_id = orders.id AND ${OPEN_RETURN_SQL})
  `).bind(`-${AUTO_PURCHASE_CONFIRM_DAYS} days`).run()
  return { auto_delivered, auto_confirmed: meta.changes ?? 0 }
}
