/**
 * 🏡 2026-12-21 숙소 후기(`stay_booking_reviews`)를 상품 후기 목록에 합치는 조각 — '내 리뷰'·사장님 후기 화면 공용.
 *
 * 숙소 후기는 별점이 항목별(청결·위치…)이고 표가 따로라, 종전엔 두 화면 어디에도 안 떴다
 * (손님: 쓴 후기가 사라진 것처럼 보임 · 사장님: 숙소 KPI 의 평균 별점으로만 보임).
 * id 는 'stay-<번호>' — 숫자 id 인 상품 후기와 섞여도 답글이 어느 표로 갈지 가른다.
 * 표가 없는 DB 면 빈 목록(상품 후기만 그대로).
 */
import type { D1Database } from '@cloudflare/workers-types'

const COLS = `('stay-' || r.id) AS id, 'stay' AS kind, r.product_id, r.rating_overall AS rating,
  TRIM(COALESCE(r.title, '') || CASE WHEN r.title IS NOT NULL AND r.comment IS NOT NULL THEN ' — ' ELSE '' END || COALESCE(r.comment, '')) AS content,
  r.photos AS images, r.created_at`

type Row = Record<string, unknown>

export async function myStayReviews(DB: D1Database, userId: number | string): Promise<Row[]> {
  try {
    const st = await DB.prepare(`
      SELECT ${COLS}, p.name AS product_name, p.image_url AS product_image, p.category AS category
      FROM stay_booking_reviews r
      LEFT JOIN products p ON r.product_id = p.id
      WHERE r.user_id = ?
      ORDER BY r.created_at DESC
    `).bind(userId).all()
    return (st.results ?? []) as Row[]
  } catch { return [] }
}

export async function sellerStayReviews(DB: D1Database, sellerId: number | string): Promise<Row[]> {
  try {
    const st = await DB.prepare(`
      SELECT ${COLS}, r.seller_reply, r.seller_replied_at AS seller_reply_at,
        p.name AS product_name, u.name AS user_name
      FROM stay_booking_reviews r
      JOIN products p ON r.product_id = p.id
      LEFT JOIN users u ON r.user_id = u.id
      WHERE p.seller_id = ?
      ORDER BY r.created_at DESC LIMIT 50
    `).bind(sellerId).all()
    return (st.results ?? []) as Row[]
  } catch { return [] }
}

/** 최신순으로 합친다(상한 없으면 전부). */
export function mergeByCreatedDesc(a: Row[], b: Row[], limit?: number): Row[] {
  const out = [...a, ...b].sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || '')))
  return limit ? out.slice(0, limit) : out
}

/** 'stay-<번호>' 답글 — 본인 매장 상품의 후기만. 반환 = 바뀐 행이 있었나. */
export async function replyStayReview(DB: D1Database, reviewId: string, sellerId: number | string, reply: string): Promise<'bad_id' | 'not_found' | 'ok'> {
  const sid = Number(reviewId.slice(5))
  if (!Number.isInteger(sid) || sid <= 0) return 'bad_id'
  const res = await DB.prepare(`
    UPDATE stay_booking_reviews SET seller_reply = ?, seller_replied_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ? AND product_id IN (SELECT id FROM products WHERE seller_id = ?)
  `).bind(reply.slice(0, 1000), sid, sellerId).run()
  return (res.meta?.changes ?? 0) > 0 ? 'ok' : 'not_found'
}
