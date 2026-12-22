/**
 * 🔔 소개비 협업 — 단계가 바뀌면 상대에게 알림이 간다 (2026-12-22)
 *
 * 종전엔 제안·수락·거절·글 제출·승인·반려가 표만 바꾸고 끝났다. 매장이 요청을 보고 제안을 보내도 소개자는 몰랐다.
 * 라이브와 같은 구조의 sqlite 에서 **실제 주소를 불러** 알림 표에 줄이 생기는지 본다.
 * ⚠️ 못 막는 것: 앱 밖 연락(알림톡·푸시)은 이 알림에 없다 — 앱 안 알림함까지만이다.
 */
import { describe, it, expect } from 'vitest'
import { d1, openLiveSchema, insert, q, q1, userToken, sellerToken, makeCtx, SECRET } from '../helpers/live-d1'
import { sellerMarketingRoutes, influencerSettlementRoutes } from '@/features/group-buy/api/marketing.routes'
import { dealMessage, type DealEvent } from '@/features/group-buy/api/marketing/deal-notify'

type Raw = ReturnType<typeof openLiveSchema>
function setup() {
  const raw = openLiveSchema()
  insert(raw, 'users', { id: 71, name: '소개자', handle: 'sogae', email: 'i@example.test' })
  const seller = insert(raw, 'sellers', { username: 's1', password_hash: '', name: '막내쌈밥', business_name: '막내쌈밥', email: 's@example.test', status: 'approved' })
  return { raw, seller }
}
async function call(raw: Raw, who: { user: number } | { seller: number }, path: string, body: unknown) {
  const { ctx, drain } = makeCtx()
  const app = 'user' in who ? influencerSettlementRoutes : sellerMarketingRoutes
  const token = 'user' in who ? await userToken(who.user) : await sellerToken(who.seller)
  const r = await app.fetch(new Request(`https://x.test${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }), { DB: d1(raw), JWT_SECRET: SECRET } as never, ctx)
  await drain()
  return { status: r.status, text: await r.text() }
}
const toUser = (raw: Raw) => q<{ type: string; title: string; link: string }>(raw, 'SELECT type, title, link FROM user_notifications WHERE user_id = ? ORDER BY id', '71')
const toSeller = (raw: Raw, s: number) => q<{ type: string; title: string; link: string }>(raw, `SELECT type, title, link FROM dashboard_notifications WHERE recipient_type = 'seller' AND recipient_id = ? ORDER BY id`, String(s))
const dealId = (raw: Raw) => q1<{ id: number }>(raw, 'SELECT id FROM seller_influencer_deals')!.id

describe('매장이 제안하면 소개자가 안다', () => {
  it('제안 → 소개자 알림(매장 이름·%·정산 화면 주소) · 같은 제안을 다시 눌러도 한 번', async () => {
    const { raw, seller } = setup()
    const body = { influencer_id: '71', commission_pct: 5 }
    const r = await call(raw, { seller }, '/deals/propose', body)
    expect(r.status, r.text).toBe(200)
    await call(raw, { seller }, '/deals/propose', body)
    expect(toUser(raw)).toEqual([{ type: 'deal_seller_proposed', title: '막내쌈밥 소개비 5% 제안', link: '/influencer/settlement' }])
    // 소개비를 바꿔 다시 제안하면 그건 새 소식이다
    await call(raw, { seller }, '/deals/propose', { ...body, commission_pct: 7 })
    expect(toUser(raw).map((x) => x.title)).toContain('막내쌈밥 소개비 7% 제안')
  })

  it('소개자가 수락·거절하면 매장이 안다 · 실패한 응답은 알리지 않는다', async () => {
    for (const [action, type] of [['accept', 'deal_influencer_accepted'], ['reject', 'deal_influencer_rejected']] as const) {
      const { raw, seller } = setup()
      await call(raw, { seller }, '/deals/propose', { influencer_id: '71', commission_pct: 5 })
      const ok = await call(raw, { user: 71 }, `/deals/${dealId(raw)}/respond`, { action })
      expect(ok.status, ok.text).toBe(200)
      expect((await call(raw, { user: 71 }, `/deals/${dealId(raw)}/respond`, { action })).status).toBe(404)
      expect(toSeller(raw, seller).map((x) => [x.type, x.link])).toEqual([[type, '/seller/influencer-deals']])
    }
  })

  it('소개 글 조건: 제출 → 매장 · 반려/승인 → 소개자', async () => {
    const { raw, seller } = setup()
    await call(raw, { seller }, '/deals/propose', { influencer_id: '71', commission_pct: 5, requires_content_proof: true })
    const id = dealId(raw)
    const proof = { proof_url: 'https://example.test/post' }
    await call(raw, { user: 71 }, `/deals/${id}/submit-proof`, proof)
    await call(raw, { seller }, `/deals/${id}/approve-proof`, { action: 'reject' })
    await call(raw, { user: 71 }, `/deals/${id}/submit-proof`, proof)
    await call(raw, { seller }, `/deals/${id}/approve-proof`, { action: 'approve' })
    expect(toSeller(raw, seller).map((x) => x.type)).toEqual(['deal_proof_submitted'])
    expect(toUser(raw).map((x) => x.type)).toEqual(['deal_seller_proposed', 'deal_proof_rejected', 'deal_proof_approved'])
  })
})

describe('소개자가 제안하면 매장이 안다', () => {
  it('제안 → 매장 · 매장의 수락·거절 → 소개자', async () => {
    for (const [action, type] of [['accept', 'deal_seller_accepted'], ['reject', 'deal_seller_rejected']] as const) {
      const { raw, seller } = setup()
      const r = await call(raw, { user: 71 }, '/deals/propose', { seller_id: seller, commission_pct: 5 })
      expect(r.status, r.text).toBe(200)
      expect(toSeller(raw, seller)[0]).toMatchObject({ type: 'deal_influencer_proposed', title: '소개비 5% 제안 · @sogae' })
      await call(raw, { seller }, `/deals/${dealId(raw)}/respond`, { action })
      expect(toUser(raw).map((x) => x.type)).toEqual([type])
    }
  })
})

it('문구에 사람을 가리키는 옛말이 없다', () => {
  const events: DealEvent[] = ['seller_proposed', 'proof_approved', 'proof_rejected', 'seller_accepted', 'seller_rejected', 'influencer_proposed', 'proof_submitted', 'influencer_accepted', 'influencer_rejected', 'code_joined']
  for (const e of events) {
    const m = dealMessage(e, { seller_id: 1, influencer_id: '71', commission_pct: 5, requires_content_proof: 0, store: '막내쌈밥', person: '소개자', handle: null })
    expect(`${m.title} ${m.message}`).not.toMatch(/인플루언서|커미션|수수료|크리에이터/)
  }
})
