/** GET /api/points/history 의 조회 — `points.routes.ts`(큰 파일)에서 분리(2026-12-26). 규칙은 `shared/deal-history.ts`. */
import type { D1Database } from '@cloudflare/workers-types'
import { DEAL_HISTORY_VISIBLE_SQL, DEAL_HISTORY_FILTER_SQL } from '../../../shared/deal-history'

export async function readDealHistory(DB: D1Database, userId: string, type: string, limit: number, offset: number): Promise<{ rows: unknown[]; total: number }> {
  const where = ['user_id = ?', DEAL_HISTORY_VISIBLE_SQL]
  const params: unknown[] = [userId]
  if (type === 'in' || type === 'out') where.push(DEAL_HISTORY_FILTER_SQL[type])
  else if (type && /^[a-z_]+$/.test(type)) { where.push('type = ?'); params.push(type) }
  const w = where.join(' AND ')
  const count = await DB.prepare(`SELECT COUNT(*) AS c FROM point_transactions WHERE ${w}`).bind(...params).first<{ c: number }>().catch(() => ({ c: 0 }))
  const { results } = await DB.prepare(
    `SELECT id, type, amount, points_amount, balance_after, description, order_id, created_at
     FROM point_transactions WHERE ${w} ORDER BY id DESC LIMIT ? OFFSET ?`,
  ).bind(...params, limit, offset).all()
  return { rows: results ?? [], total: Number(count?.c) || 0 }
}
