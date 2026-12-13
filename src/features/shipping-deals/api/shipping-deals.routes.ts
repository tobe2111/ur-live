/**
 * 📦 배송 공구 공개 API (2026-12-12 대표 확정 — 결재 `docs/decisions/2026-12-12-shipping-group-buy.md`).
 *
 *   GET /api/shipping-deals                  — 진행 중(live) + 곧 시작(scheduled) 배송 공구 목록
 *   GET /api/shipping-deals/session/:id      — 상품 상세가 쓰는 한 상품의 공구 상태(가격·마감)
 *
 * 🔑 **보여 주는 가격 = 청구하는 가격**: 진행 중 가격은 직접 계산하지 않고 주문이 쓰는 바로 그 헬퍼
 *   `loadGbOrderPricing`(킬스위치 `gb_pricing_enabled`·링크전용 규칙 포함)의 `basePrice` 로 만든다.
 *   그래서 화면과 결제 금액이 갈릴 길이 구조적으로 없다.
 * 🧱 서비스 분리: 본진(유어딜) 상품만(`mainScopeFor`) · 도매 상품 제외 · 이용권/교환권/픽업 제외.
 * ⚠️ 머니 무접촉: 읽기 전용. 세션 저장은 어드민 공구 조종석(`gb-cockpit`)이 한다.
 */
import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import type { Env } from '../../../worker/types/env'
import { getGbSession, getGbSessions } from '../../../worker/utils/gb-session-store'
import { loadGbOrderPricing } from '../../../worker/utils/gb-order-pricing'
import { getLiveInfluencerSession } from '../../../worker/utils/gb-influencer-sessions'
import { mainScopeFor } from '../../../worker/utils/consumer-scope'
import { resolveGbStatus, type GbSession } from '../../../shared/gb-session'
import { isShippingDealProduct } from '../../../shared/shipping-deals'
import { intParam } from '../../../shared/pagination'
import { chunkForBinds } from '../../../shared/db/d1-binds'
import { publicCache } from '../../../worker/middleware/edge-cache'

const app = new Hono<{ Bindings: Env }>()

interface Row {
  id: number; name: string; price: number; original_price: number | null; image_url: string | null
  category: string | null; deal_only: number | null; is_supply_product: number | null
  seller_id: number | null; seller_name: string | null; sold_count: number | null
  stock: number | null; stock_quantity: number | null
}

const COLS = `p.id, p.name, p.price, p.original_price, p.image_url, p.category, p.deal_only, p.is_supply_product,
  p.seller_id, COALESCE(s.display_name, s.business_name, s.name) AS seller_name, p.sold_count, p.stock, p.stock_quantity`

function discountPct(orig: number, price: number): number {
  return orig > price && orig > 0 ? Math.round((1 - price / orig) * 100) : 0
}

// GET / — 목록. 진행 중은 마감 임박 순, 곧 시작은 시작 순.
app.get('/', publicCache(60), async (c) => { // 사람마다 다르지 않다(링크 전용은 목록에서 뺀다)
  try {
    const db = c.env.DB
    const limit = Math.min(60, Math.max(1, intParam(c.req.query('limit'), 40)))
    const nowMs = Date.now()

    const idRows = await db.prepare(
      "SELECT DISTINCT product_id FROM product_supply_meta WHERE key = 'gb_mode' AND value IN ('live','scheduled')",
    ).all<{ product_id: number }>().catch(() => ({ results: [] as Array<{ product_id: number }> }))
    const ids = (idRows.results || []).map(r => Number(r.product_id)).filter(n => Number.isFinite(n) && n > 0).slice(0, 300)
    if (ids.length === 0) return c.json({ success: true, data: { live: [], upcoming: [] } })

    const scope = await mainScopeFor(db, 'products', 'p')
    // D1 바인딩 한도(100) — IN 목록은 묶음으로 나눠 읽는다(`chunkForBinds`).
    const fetched: Row[] = []
    for (const chunk of chunkForBinds(ids)) {
      const prod = await db.prepare(
        `SELECT ${COLS} FROM products p LEFT JOIN sellers s ON s.id = p.seller_id
         WHERE p.id IN (${chunk.map(() => '?').join(',')}) AND p.is_active = 1
           AND NOT EXISTS (SELECT 1 FROM sellers sx WHERE sx.id = p.seller_id AND sx.is_active = 0)${scope}`,
      ).bind(...chunk).all<Row>().catch(() => ({ results: [] as Row[] }))
      fetched.push(...(prod.results || []))
    }
    const rows = fetched.filter(isShippingDealProduct)
    if (rows.length === 0) return c.json({ success: true, data: { live: [], upcoming: [] } })

    const rowIds = rows.map(r => Number(r.id))
    const sessions = await getGbSessions(db, rowIds)
    const pricing = await loadGbOrderPricing(db, rowIds, false, nowMs)

    const live: unknown[] = []
    const upcoming: unknown[] = []
    for (const r of rows) {
      const s = sessions.get(Number(r.id)) || ({ mode: 'off' } as GbSession)
      if (s.linkOnly) continue // 링크 전용 공구는 공개 목록에 안 올린다(설계 그대로)
      const status = resolveGbStatus(s, nowMs)
      const list = Number(r.price) || 0
      const orig = Math.max(Number(r.original_price) || 0, list)
      const soldOut = (Number(r.stock) || 0) <= 0 && (Number(r.stock_quantity) || 0) <= 0
      const base = {
        product_id: r.id, name: r.name, image_url: r.image_url, seller_name: r.seller_name,
        list_price: list, original_price: orig, sold_count: Number(r.sold_count) || 0,
        target: s.target ?? null, start_at: s.startAt ?? null, deadline: s.deadline ?? null, sold_out: soldOut,
      }
      if (status === 'live') {
        const price = pricing.basePrice(Number(r.id), list)
        if (!(price < list)) continue // 킬스위치로 꺼졌거나 특가가 아니면 공구가 아니다
        live.push({ ...base, price, discount_pct: discountPct(orig, price) })
      } else if (status === 'scheduled') {
        const price = Number(s.price) || list
        upcoming.push({ ...base, price, discount_pct: discountPct(orig, price) })
      }
    }
    const byDeadline = (a: any, b: any) => (Date.parse(a.deadline || '') || Infinity) - (Date.parse(b.deadline || '') || Infinity)
    const byStart = (a: any, b: any) => (Date.parse(a.start_at || '') || Infinity) - (Date.parse(b.start_at || '') || Infinity)
    return c.json({ success: true, data: { live: live.sort(byDeadline).slice(0, limit), upcoming: upcoming.sort(byStart).slice(0, limit) } })
  } catch {
    return c.json({ success: false, error: '배송 공구 목록을 불러오지 못했습니다' }, 500)
  }
})

// GET /session/:id — 상세 화면용. 진행 중이 아니면 { live:false }.
app.get('/session/:id', async (c) => {
  try {
    const db = c.env.DB
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    c.header('Cache-Control', 'private, max-age=15')
    const p = await db.prepare('SELECT id, price, original_price, category, deal_only, is_supply_product FROM products WHERE id = ? AND is_active = 1')
      .bind(id).first<{ id: number; price: number; original_price: number | null; category: string | null; deal_only: number | null; is_supply_product: number | null }>()
      .catch(() => null)
    if (!p || !isShippingDealProduct(p)) return c.json({ success: true, data: { live: false } })
    const nowMs = Date.now()
    const s = await getGbSession(db, id)
    const status = resolveGbStatus(s, nowMs)
    // 👤 2026-12-13 소개 링크로 들어왔으면 그 사람 전용 특가도 본다(주문과 같은 `loadGbOrderPricing` 판정).
    const ref = String(c.req.query('ref') || getCookie(c, 'affiliate_ref') || '').trim() || null
    const exclusive = await getLiveInfluencerSession(db, id, ref, nowMs)
    if (status !== 'live' && !exclusive) {
      return c.json({ success: true, data: { live: false, upcoming: status === 'scheduled', start_at: s.startAt ?? null } })
    }
    // 주문과 같은 판정 — `?ref`/어필리에이트 쿠키가 있으면 링크 전용 공구가도 적용된다.
    const pricing = await loadGbOrderPricing(db, [id], Boolean(ref), nowMs, ref)
    const list = Number(p.price) || 0
    const price = pricing.basePrice(id, list)
    if (!(price < list)) return c.json({ success: true, data: { live: false } })
    const orig = Math.max(Number(p.original_price) || 0, list)
    const isExclusive = !!exclusive && price === Math.floor(exclusive.price)
    return c.json({ success: true, data: {
      live: true, price, list_price: list, original_price: orig, discount_pct: discountPct(orig, price),
      deadline: (isExclusive ? exclusive?.deadline : s.deadline) ?? null, target: isExclusive ? null : (s.target ?? null),
      exclusive: isExclusive,
    } })
  } catch {
    return c.json({ success: true, data: { live: false } })
  }
})

export { app as shippingDealsRoutes }
