/**
 * 🧭 매장 — 이 매장에 **실제로 걸린 소개비** 한눈에 (2026-12-14 대표 *"응 그 안으로 전부 진행해줘"*)
 *   GET /api/seller/deal-overview?product_id=N   (읽기 전용 · 셀러 토큰 = 사장님 또는 위임받은 운영자)
 *
 * 왜: 이용권 화면의 마진 계산기에 **저장되지 않는 소개비 입력칸**이 있었고, 에이전시가 그걸 보고 "소개비 거는
 *   기능이 없다" 고 읽었다. 진짜 소개비는 두 군데에 산다 —
 *   ① 사장님이 사람에게 건 계약 `seller_influencer_deals`(가게 단위)
 *   ② 에이전시가 건 계약 `agency_influencer_deals`(그 에이전시가 **맡은 이용권에만** 붙는다)
 *   ⇒ 계산기는 지어낸 % 대신 이 둘을 그대로 보여 주고, 마진은 그중 적용 중인 가장 큰 % 로 계산한다.
 *
 * ⚠️ 판정 조건은 정산이 보는 것과 같게 둔다 — ① 은 `findActiveDealPct` 의 WHERE 그대로,
 *   ② 는 `agencyDealPctForSale` 처럼 이용권 번호가 있으면 **그 이용권을 지금 맡은 에이전시** 계약만.
 *   이 응답은 **표시 전용**이다 — 결제·정산은 이 값을 읽지 않는다(머니 경로 무접촉).
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { getSellerIdFromToken } from '@/lib/seller-shared'
import { safeError } from '@/worker/utils/safe-error'
import { isAgencyDealsEnabled, listAgencyDeals } from '../../agency-console/api/agency-influencer-deals'

export interface DealOverviewItem {
  source: 'owner' | 'agency'
  name: string
  pct: number
  status: 'active' | 'pending_owner'
  agency_name?: string | null
}

const app = new Hono<{ Bindings: Env }>()

app.get('/deal-overview', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!sellerId) return c.json({ success: false, error: '셀러 인증이 필요합니다' }, 401)
    const DB = c.env.DB
    const productId = Number(c.req.query('product_id'))
    const items: DealOverviewItem[] = []

    const owner = await DB.prepare(
      `SELECT d.commission_pct AS pct, u.name AS name, u.handle AS handle
         FROM seller_influencer_deals d
         LEFT JOIN users u ON CAST(u.id AS TEXT) = d.influencer_id
        WHERE d.seller_id = ? AND d.status = 'active'
          AND (d.ends_at IS NULL OR d.ends_at > datetime('now'))
          AND (COALESCE(d.requires_content_proof, 0) = 0 OR d.proof_status = 'approved')
        ORDER BY d.commission_pct DESC LIMIT 50`,
    ).bind(sellerId).all<{ pct: number; name: string | null; handle: string | null }>()
      .catch(() => ({ results: [] as { pct: number; name: string | null; handle: string | null }[] }))
    for (const r of owner.results || []) {
      const pct = Number(r.pct)
      if (pct > 0) items.push({ source: 'owner', name: r.name || (r.handle ? `@${r.handle}` : '인플루언서'), pct, status: 'active' })
    }

    if (await isAgencyDealsEnabled(DB)) {
      let agencyIds: Set<number> | null = null
      if (Number.isInteger(productId) && productId > 0) {
        const { results } = await DB.prepare(
          'SELECT agency_id FROM agency_product_periods WHERE product_id = ? AND seller_id = ? AND ended_at IS NULL',
        ).bind(productId, sellerId).all<{ agency_id: number }>().catch(() => ({ results: [] as { agency_id: number }[] }))
        agencyIds = new Set((results || []).map((r) => Number(r.agency_id)))
      }
      const deals = await listAgencyDeals(DB, { sellerId }).catch(() => [])
      for (const d of deals) {
        if (agencyIds && !agencyIds.has(Number(d.agency_id))) continue
        const pct = Number(d.pct)
        if (!(pct > 0)) continue
        items.push({
          source: 'agency', name: d.influencer_name || (d.handle ? `@${d.handle}` : '인플루언서'), pct,
          status: d.status === 'active' ? 'active' : 'pending_owner', agency_name: d.agency_name,
        })
      }
    }
    return c.json({ success: true, data: { seller_id: sellerId, items } })
  } catch (err) {
    return safeError(c, err, '소개비 정보를 불러오지 못했어요', '[seller-deal-overview]')
  }
})

export const sellerDealOverviewRoutes = app
