/**
 * 🎟️ 주문마다 산 이용권이 몇 장 남았고 몇 장 썼는지 — 주문내역이 "사용하세요" 를 다 쓴·취소한 주문에 붙이지 않게 (2026-12-26).
 *   판정은 화면 쪽 `shared/order-pass.ts` 한 곳. 여기는 세기만 한다(읽기 전용). 색인 `idx_vouchers_order`.
 *   못 세면 `passes` 를 싣지 않는다 — 화면은 모르는 것을 "다 썼다" 고 말하지 않는다.
 */
import type { D1Database } from '@cloudflare/workers-types'
import type { OrderPasses } from '../../shared/order-pass'
import { chunkForBinds } from '../../shared/db/d1-binds'

type Row = Record<string, unknown>

export async function attachOrderPasses<T extends { id: string }>(DB: D1Database, orders: T[], rows: Row[]): Promise<T[]> {
  if (orders.length === 0) return orders
  const live = "status = 'unused' AND (expires_at IS NULL OR expires_at = '' OR datetime(expires_at) >= datetime('now'))"
  // 한 번에 100건이 넘는 목록도 센다 — 묶음 하나가 실패하면 그 주문들만 '모름' 으로 남는다.
  const counted = await Promise.all(chunkForBinds(orders.map((o) => o.id), 0).map((ids) => DB.prepare(
    `SELECT order_id,
            SUM(CASE WHEN ${live} THEN 1 ELSE 0 END) AS usable,
            SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) AS used,
            SUM(CASE WHEN status = 'expired' OR (status = 'unused' AND NOT (${live})) THEN 1 ELSE 0 END) AS expired,
            SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) AS refunded
       FROM vouchers WHERE order_id IN (${ids.map(() => '?').join(',')}) GROUP BY order_id`,
  ).bind(...ids).all<Row>().catch(() => null)))
  const passes = new Map(counted.flatMap((c) => c?.results ?? []).map((r) => [String(r.order_id), {
    usable: Number(r.usable) || 0, used: Number(r.used) || 0, expired: Number(r.expired) || 0, refunded: Number(r.refunded) || 0,
  } satisfies OrderPasses]))
  const stay = new Map(rows.map((r) => [String(r.id), Number(r.stay_booking_id) || undefined]))
  return orders.map((o) => ({ ...o, passes: passes.get(String(o.id)), stay_booking_id: stay.get(String(o.id)) }))
}
