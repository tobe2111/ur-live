/**
 * 📅 GET /api/seller/analytics/month?month=YYYY-MM — 매출 화면이 쓰는 **한 번의 요청** (2026-12-23)
 *   하루하루 매출 · 지난달과 견줌 · 이용권별 판매 · 손님. 달·하루·"무엇이 매출인가" 는 `shared/sales-month.ts` 한 곳에서 정한다.
 * 💰 읽기 전용 집계다(결제·정산·원장 무접촉).
 */
import type { D1Database } from '@cloudflare/workers-types'
import { PAID_ORDER_SQL, monthRange, previousRange, type SalesMonth } from '../../../shared/sales-month'

const n = (v: unknown) => Number(v) || 0

export async function readSalesMonth(DB: D1Database, sellerId: number, month: string, now = Date.now()): Promise<SalesMonth> {
  const cur = monthRange(month)
  const prev = previousRange(month, now)
  const paid = `o.seller_id = ? AND o.status IN ${PAID_ORDER_SQL}`
  const [days, before, products, buyers, top, first, active] = await Promise.all([
    DB.prepare(
      `SELECT DATE(o.created_at, '+9 hours') AS date, COALESCE(SUM(o.total_amount), 0) AS revenue, COUNT(*) AS orders
         FROM orders o WHERE ${paid} AND o.created_at >= ? AND o.created_at < ?
        GROUP BY DATE(o.created_at, '+9 hours') ORDER BY date`,
    ).bind(sellerId, cur.from, cur.to).all<{ date: string; revenue: number; orders: number }>(),
    DB.prepare(`SELECT COALESCE(SUM(o.total_amount), 0) AS revenue, COUNT(*) AS orders FROM orders o WHERE ${paid} AND o.created_at >= ? AND o.created_at < ?`)
      .bind(sellerId, prev.from, prev.to).first<{ revenue: number; orders: number }>(),
    DB.prepare(
      `SELECT oi.product_id AS id, COALESCE(MAX(p.name), MAX(oi.product_name)) AS name, COALESCE(SUM(oi.quantity), 0) AS sold
         FROM orders o JOIN order_items oi ON oi.order_id = o.id LEFT JOIN products p ON p.id = oi.product_id
        WHERE ${paid} AND o.created_at >= ? AND o.created_at < ?
        GROUP BY oi.product_id ORDER BY sold DESC, id DESC LIMIT 20`,
    ).bind(sellerId, cur.from, cur.to).all<{ id: number; name: string | null; sold: number }>(),
    DB.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN cnt > 1 THEN 1 ELSE 0 END) AS repeat_buyers FROM (SELECT o.user_id, COUNT(*) AS cnt FROM orders o WHERE ${paid} GROUP BY o.user_id)`)
      .bind(sellerId).first<{ total: number; repeat_buyers: number }>(),
    DB.prepare(
      `SELECT COALESCE(NULLIF(MAX(o.shipping_name), ''), MAX(u.name)) AS name, COUNT(*) AS orders, COALESCE(SUM(o.total_amount), 0) AS spent
         FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE ${paid}
        GROUP BY o.user_id ORDER BY spent DESC LIMIT 5`,
    ).bind(sellerId).all<{ name: string | null; orders: number; spent: number }>(),
    DB.prepare(`SELECT MIN(DATE(o.created_at, '+9 hours')) AS d FROM orders o WHERE ${paid}`).bind(sellerId).first<{ d: string | null }>(),
    DB.prepare('SELECT COUNT(*) AS c FROM products WHERE seller_id = ? AND is_active = 1').bind(sellerId).first<{ c: number }>(),
  ])
  return {
    month,
    days: (days.results || []).map((r) => ({ date: r.date, revenue: n(r.revenue), orders: n(r.orders) })),
    prev: { revenue: n(before?.revenue), orders: n(before?.orders), partial: prev.partial },
    products: (products.results || []).map((r) => ({ id: n(r.id), name: r.name || '이용권', sold: n(r.sold) })),
    customers: {
      total: n(buyers?.total), repeat: n(buyers?.repeat_buyers),
      top: (top.results || []).map((r) => ({ name: r.name, orders: n(r.orders), spent: n(r.spent) })),
    },
    first_month: first?.d ? first.d.slice(0, 7) : null,
    active_products: n(active?.c),
  }
}
