/**
 * 📋 매장 협업 화면 목록 — 협업(이름 포함) · 받은 소개비 요청 (2026-12-22).
 *
 * 왜 요청 목록인가: 이용권 상세의 [소개비 요청]은 사장님 알림함에 한 줄만 남았다. 카톡·메뉴로 협업 화면에 들어온
 * 사장님에게는 누가 요청했는지 아무 데도 안 보였다. 요청은 알림 줄이 곧 기록이라 표를 새로 만들지 않고 거기서 읽는다.
 */
import type { D1Database } from '@cloudflare/workers-types'

const REQUEST_LINK = '/seller/influencer-deals?influencer='
export const dealRequestLink = (userId: string | number) => `${REQUEST_LINK}${userId}`

export async function listStoreDeals(DB: D1Database, sellerId: number): Promise<unknown[]> {
  const { results } = await DB.prepare(
    `SELECT d.id, d.influencer_id, u.name AS influencer_name, u.handle AS influencer_handle, d.commission_pct, d.starts_at, d.ends_at,
            d.status, d.proposed_by, d.message, d.created_at, d.responded_at, d.requires_content_proof, d.proof_url, d.proof_status
       FROM seller_influencer_deals d LEFT JOIN users u ON CAST(u.id AS TEXT) = d.influencer_id
      WHERE d.seller_id = ? ORDER BY d.created_at DESC LIMIT 100`,
  ).bind(sellerId).all().catch(() => ({ results: [] as unknown[] }))
  return results || []
}

/** 최근 30일 요청 — 그 사람과 이미 협업·제안 중이거나, 요청 뒤에 매장이 답했으면 빠진다. */
export async function listDealRequests(DB: D1Database, sellerId: number): Promise<unknown[]> {
  const { results } = await DB.prepare(
    `SELECT u.id AS user_id, u.name, u.handle, r.at AS created_at
       FROM (SELECT CAST(substr(link, ?) AS INTEGER) AS uid, MAX(created_at) AS at FROM dashboard_notifications
              WHERE recipient_type = 'seller' AND recipient_id = ? AND type = 'influencer_deal_request'
                AND link LIKE ? AND created_at >= datetime('now', '-30 day') GROUP BY uid) r
       JOIN users u ON u.id = r.uid
      WHERE NOT EXISTS (SELECT 1 FROM seller_influencer_deals d WHERE d.seller_id = ? AND d.influencer_id = CAST(r.uid AS TEXT)
                          AND (d.status IN ('active', 'proposed') OR d.created_at >= r.at))
      ORDER BY r.at DESC LIMIT 30`,
  ).bind(REQUEST_LINK.length + 1, String(sellerId), `${REQUEST_LINK}%`, sellerId).all().catch(() => ({ results: [] as unknown[] }))
  return results || []
}
