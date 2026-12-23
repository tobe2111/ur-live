/**
 * 🔍 매장(셀러) — 가게가 낸 소개비 내역 (읽기 전용 · 돈 이동 0)
 *   설계 SSOT: docs/design/vendor-commission-passthrough.md §4.3 불변 원칙 #1 — 매장은 누구에게 얼마가 나갔는지 **항상** 본다.
 *
 * 마운트: /api/seller/promo-spend
 *   GET /?months=12 — 최근 N개월(1..12)
 *
 * 🩸 2026-12-24: 종전엔 `affiliate_earnings` 만 읽었다. 그 레일은 2026-08-22 에 꺼졌고 라이브 0행이라, 협업한 사람이
 *   실제로 팔아서 소개비가 나가도 이 화면은 늘 비어 있었다. 매장 돈에서 나가는 진짜 자리는 `influencer_attributions` 다
 *   (적립할 때 원장 debit 이 `seller:{id}`).
 *   - `source='store_intro'`(매장 영입 보상)는 유어딜이 내는 돈이라 뺀다.
 *   - 옛 레일은 매장 부담(`promo_funding_source='owner'`)일 때만 더한다. 그 밖에는 매장이 낸 돈이 아니다.
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { getSellerIdFromToken } from '@/lib/seller-shared'
import { safeError } from '@/worker/utils/safe-error'
import { intParam } from '../../../shared/pagination'

type Vars = { sellerId: number }
const app = new Hono<{ Bindings: Env; Variables: Vars }>()

// ── requireSeller (seller JWT — seller-shared SSOT) ──
app.use('*', async (c, next) => {
  const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET)
  if (!sellerId) return c.json({ success: false, error: '셀러 인증이 필요합니다' }, 401)
  c.set('sellerId', sellerId)
  await next()
})

/** 화면에 필요한 상태는 셋뿐이다 — 곧 줌 · 줌 · 환불로 취소. 두 레일의 상태 이름이 달라 여기서 맞춘다. */
const STATE_SQL = (col: string) =>
  `CASE WHEN ${col} IN ('paid', 'granted') THEN 'paid' WHEN ${col} IN ('clawed_back', 'refunded') THEN 'canceled' ELSE 'pending' END`

const DEAL_RAIL = `
  SELECT 'deal-' || a.id AS id, a.influencer_id AS person_id, a.product_id, a.commission_amount AS amount,
         ${STATE_SQL('a.status')} AS state, a.created_at
    FROM influencer_attributions a
   WHERE a.seller_id = ?1 AND a.created_at >= datetime('now', ?2) AND COALESCE(a.source, '') != 'store_intro'`

const AFFILIATE_RAIL = `
  SELECT 'aff-' || e.id, e.referrer_id, e.product_id, e.commission, ${STATE_SQL('e.status')}, e.created_at
    FROM affiliate_earnings e JOIN products ep ON ep.id = e.product_id AND ep.seller_id = ?1
   WHERE e.created_at >= datetime('now', ?2)`

export interface PromoSpendRow {
  id: string
  person_id: string
  name: string | null
  handle: string | null
  product_name: string | null
  amount: number
  state: 'pending' | 'paid' | 'canceled'
  created_at: string
}

app.get('/', async (c) => {
  try {
    const DB = c.env.DB
    const months = Math.max(1, Math.min(12, intParam(c.req.query('months'), 12)))
    const binds = [c.get('sellerId'), `-${months} months`]
    const fund = await DB.prepare(`SELECT value FROM platform_settings WHERE key = 'promo_funding_source'`)
      .first<{ value: string }>().catch(() => null)
    const rails = fund?.value === 'owner' ? `${DEAL_RAIL} UNION ALL ${AFFILIATE_RAIL}` : DEAL_RAIL

    // 목록은 500줄에서 끊기므로 합계는 따로 센다. 실패를 0원으로 보여 주지 않는다(catch 로 삼키지 않는다).
    const [rows, people] = await Promise.all([
      DB.prepare(`WITH spend AS (${rails})
        SELECT s.id, s.person_id, u.name, u.handle, p.name AS product_name, s.amount, s.state, s.created_at
          FROM spend s LEFT JOIN users u ON u.id = CAST(s.person_id AS INTEGER) LEFT JOIN products p ON p.id = s.product_id
         ORDER BY s.created_at DESC LIMIT 500`).bind(...binds).all<PromoSpendRow>(),
      DB.prepare(`WITH spend AS (${rails})
        SELECT s.person_id, u.name, u.handle, SUM(s.amount) AS total, COUNT(*) AS cnt
          FROM spend s LEFT JOIN users u ON u.id = CAST(s.person_id AS INTEGER)
         WHERE s.state != 'canceled' GROUP BY s.person_id ORDER BY total DESC LIMIT 100`).bind(...binds)
        .all<{ person_id: string; name: string | null; handle: string | null; total: number; cnt: number }>(),
    ])
    const recipients = people.results || []
    return c.json({
      success: true,
      data: {
        months,
        rows: rows.results || [],
        recipients,
        total: recipients.reduce((sum, r) => sum + (Number(r.total) || 0), 0),
        count: recipients.reduce((sum, r) => sum + (Number(r.cnt) || 0), 0),
      },
    })
  } catch (err) {
    return safeError(c, err, '소개비 내역을 불러오지 못했어요', '[seller-promo-spend]')
  }
})

export const sellerPromoSpendRoutes = app
