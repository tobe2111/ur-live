/**
 * 📨 소개비 협업 알림톡 (2026-12-22 대표 "응") — 라이브와 같은 구조의 sqlite 에서 **실제 주소를 불러** 발송 요청까지 본다.
 * 가짜는 네이버 클라우드(SENS) 응답 하나다.
 *
 *  ① 신청·제안·시작만 카톡으로 간다(거절·글 제출은 앱 알림뿐) · 받는 번호는 사장님 담당자 휴대폰 / 소개자 번호
 *  ② 승인 목록에 없으면 한 통도 안 나간다(앱 알림은 간다)
 *  ③ 보낸 본문 = 등록 문서 본문(변수 자리만 다르다)
 *  ④ '승인 필요' 협업 코드는 매장만 수락할 수 있다 · 받은 요청이 매장 화면 목록에 나온다
 * ⚠️ 못 막는 것: 카카오 콘솔에 실제로 같은 글이 등록됐는지, 폰에 실제로 오는지.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { d1, openLiveSchema, insert, q, q1, userToken, sellerToken, makeCtx, SECRET } from '../helpers/live-d1'
import { sellerMarketingRoutes, influencerSettlementRoutes } from '@/features/group-buy/api/marketing.routes'
import { seedingRoutes } from '@/features/seeding/api/seeding.routes'
import { storePhone } from '@/features/seeding/api/seeding-notify'
import { _resetApprovedTemplatesCache } from '@/lib/text-notice'
import { DEAL_TPL } from '@/features/group-buy/api/marketing/deal-alimtalk'

type Raw = ReturnType<typeof openLiveSchema>
type Sent = { templateCode: string; messages: Array<{ to: string; content: string; buttons?: Array<{ name: string; linkMobile: string }> }> }
const APPROVED = 'deal_request_store=dealrequeststore, deal_offer_user=dealofferuser, deal_started_user=dealstarteduser'
const ENV = { NCP_ACCESS_KEY: 'AK', NCP_SECRET_KEY: 'SK', NCP_SENS_ALIMTALK_SERVICE_ID: 'svc', NCP_KAKAO_CHANNEL_ID: '@t', JWT_SECRET: SECRET }
let sent: Sent[] = []

beforeEach(() => {
  sent = []
  _resetApprovedTemplatesCache()
  vi.stubGlobal('fetch', vi.fn(async (_u: string, init: { body: string }) => {
    sent.push(JSON.parse(String(init.body)))
    return new Response(JSON.stringify({ messages: [{ requestStatusCode: 'A000' }] }), { status: 202, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => vi.unstubAllGlobals())

function setup(approved = APPROVED) {
  const raw = openLiveSchema()
  insert(raw, 'platform_settings', { key: 'alimtalk_approved_templates', value: approved })
  insert(raw, 'users', { id: 71, name: '소개자', handle: 'sogae', email: 'i@example.test', phone: '010-1111-2222' })
  insert(raw, 'users', { id: 72, name: '둘째', handle: null, email: 'j@example.test', phone: null })
  const seller = insert(raw, 'sellers', { username: 's1', password_hash: '', name: '막내쌈밥', business_name: '막내쌈밥', email: 's@example.test', status: 'approved', phone: '02-123-4567' })
  insert(raw, 'seller_meta', { seller_id: seller, key: 'manager_phone', value: '010-3333-4444' })
  return { raw, seller }
}
async function call(raw: Raw, who: { user: number } | { seller: number }, path: string, body?: unknown, app?: { fetch: (...a: never[]) => unknown }) {
  const { ctx, drain } = makeCtx()
  const target = app ?? ('user' in who ? influencerSettlementRoutes : sellerMarketingRoutes)
  const token = 'user' in who ? await userToken(who.user) : await sellerToken(who.seller)
  const r = await (target.fetch as unknown as (r: Request, e: unknown, c: unknown) => Promise<Response>)(new Request(`https://x.test${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), { ...ENV, DB: d1(raw) }, ctx)
  await drain()
  return { status: r.status, json: await r.json() as { success: boolean; data: never } }
}
const codes = () => sent.map((s) => [s.templateCode, s.messages[0].to])
const dealId = (raw: Raw) => q1<{ id: number }>(raw, 'SELECT id FROM seller_influencer_deals')!.id

describe('① 누구에게 무엇이 가나', () => {
  it('소개자 신청 → 사장님 담당자 휴대폰 · 매장 수락 → 소개자', async () => {
    const { raw, seller } = setup()
    expect((await call(raw, { user: 71 }, '/deals/propose', { seller_id: seller, commission_pct: 5 })).status).toBe(200)
    await call(raw, { seller }, `/deals/${dealId(raw)}/respond`, { action: 'accept' })
    expect(codes()).toEqual([['dealrequeststore', '01033334444'], ['dealstarteduser', '01011112222']])
    expect(sent[0].messages[0].buttons![0].linkMobile).toBe(`https://urdeal.kr/store/go?s=${seller}&to=deals`)
    expect(sent[1].messages[0].buttons![0].linkMobile).toBe('https://urdeal.kr/influencer/settlement')
  })
  it('매장 제안 → 소개자 한 통(거절·글 제출은 카톡 없음)', async () => {
    const { raw, seller } = setup()
    await call(raw, { seller }, '/deals/propose', { influencer_id: '71', commission_pct: 5, requires_content_proof: true })
    await call(raw, { user: 71 }, `/deals/${dealId(raw)}/submit-proof`, { proof_url: 'https://example.test/post' })
    await call(raw, { seller }, `/deals/${dealId(raw)}/approve-proof`, { action: 'reject' })
    expect(codes()).toEqual([['dealofferuser', '01011112222']])
  })
  it('번호가 없는 사람에게는 보내지 않고, 처리는 그대로 끝난다', async () => {
    const { raw, seller } = setup()
    expect((await call(raw, { seller }, '/deals/propose', { influencer_id: '72', commission_pct: 5 })).status).toBe(200)
    expect(sent).toHaveLength(0)
    expect(q(raw, `SELECT 1 FROM user_notifications WHERE user_id = '72'`)).toHaveLength(1)
  })
  it('[소개비 요청] → 사장님 카톡 + 협업 화면 목록 · 제안하면 목록에서 빠진다', async () => {
    const { raw, seller } = setup()
    const pid = insert(raw, 'products', { name: '쌈밥 2인', seller_id: seller, is_active: 1, price: 10000 })
    const r = await call(raw, { user: 71 }, `/deal-request/${pid}`, {}, seedingRoutes as never)
    expect(r.status, JSON.stringify(r.json)).toBe(200)
    expect(codes()).toEqual([['dealrequeststore', '01033334444']])
    expect(sent[0].messages[0].content).toContain('· 소개비: 사장님이 정해 주세요')
    expect((await call(raw, { seller }, '/deals/requests')).json.data).toMatchObject([{ user_id: 71, handle: 'sogae' }])
    await call(raw, { seller }, '/deals/propose', { influencer_id: '71', commission_pct: 5 })
    expect((await call(raw, { seller }, '/deals/requests')).json.data).toEqual([])
    expect((await call(raw, { seller }, '/deals')).json.data).toMatchObject([{ influencer_id: '71', influencer_handle: 'sogae', influencer_name: '소개자' }])
  })
})

it('② 카카오 승인 목록에 없으면 한 통도 안 나가고 앱 알림은 간다', async () => {
  const { raw, seller } = setup('voucher_issued=voucherissued')
  await call(raw, { user: 71 }, '/deals/propose', { seller_id: seller, commission_pct: 5 })
  expect(sent).toHaveLength(0)
  expect(q(raw, `SELECT 1 FROM dashboard_notifications WHERE type = 'deal_influencer_proposed'`)).toHaveLength(1)
})

describe('③ 보낸 본문 = 등록 문서', () => {
  const DOC = readFileSync('docs/alimtalk-register-list.md', 'utf8')
  const registered = (tpl: string) => {
    const at = DOC.search(new RegExp('^### \\d+\\. `' + tpl + '` ', 'm'))
    expect(at, tpl).toBeGreaterThan(0)
    const a = DOC.indexOf('```\n', at) + 4
    return DOC.slice(a, DOC.indexOf('\n```', a))
  }
  const matches = (tpl: string, text: string) =>
    new RegExp('^' + registered(tpl).split(/#\{[^}]+\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^\\n]+') + '$').test(text)
  it('셋 다 글자까지 같다', async () => {
    const { raw, seller } = setup()
    await call(raw, { user: 71 }, '/deals/propose', { seller_id: seller, commission_pct: 5 })
    await call(raw, { seller }, `/deals/${dealId(raw)}/respond`, { action: 'accept' })
    const b = setup()
    await call(b.raw, { seller: b.seller }, '/deals/propose', { influencer_id: '71', commission_pct: 5 })
    const byCode = Object.fromEntries(sent.map((s) => [s.templateCode, s.messages[0].content]))
    for (const tpl of Object.values(DEAL_TPL)) {
      expect(matches(tpl, byCode[tpl.replace(/_/g, '')]), tpl).toBe(true)
      expect(matches(tpl, byCode[tpl.replace(/_/g, '')] + '.'), '대조기가 헛돈다').toBe(false)
      expect(registered(tpl)).not.toMatch(/인플루언서|커미션|수수료|크리에이터/)
    }
  })
})

describe("④ '승인 필요' 협업 코드", () => {
  it('신청자가 스스로 수락할 수 없고, 매장이 수락하면 시작된다', async () => {
    const { raw, seller } = setup()
    insert(raw, 'seller_influencer_deals', { seller_id: seller, influencer_id: '71', commission_pct: 5, status: 'proposed', proposed_by: 'code', requires_content_proof: 0 })
    expect((await call(raw, { user: 71 }, `/deals/${dealId(raw)}/respond`, { action: 'accept' })).status).toBe(404)
    expect(q1<{ status: string }>(raw, 'SELECT status FROM seller_influencer_deals')!.status).toBe('proposed')
    expect((await call(raw, { seller }, `/deals/${dealId(raw)}/respond`, { action: 'accept' })).status).toBe(200)
    expect(q1<{ status: string }>(raw, 'SELECT status FROM seller_influencer_deals')!.status).toBe('active')
    expect(codes()).toEqual([['dealstarteduser', '01011112222']])
  })
  it('코드로 신청하면 사장님에게 신청 소식이 간다', async () => {
    const { raw, seller } = setup()
    insert(raw, 'store_codes', { code: 'ABCDEFGH', seller_id: seller, kind: 'influencer', commission_pct: 5, requires_approval: 1, use_count: 0, created_by: 1, created_at: '2026-12-01T00:00:00Z' })
    const r = await call(raw, { user: 71 }, '/codes/redeem', { code: 'ABCDEFGH' })
    expect(r.status, JSON.stringify(r.json)).toBe(200)
    expect(codes()).toEqual([['dealrequeststore', '01033334444']])
    expect(q<{ title: string }>(raw, `SELECT title FROM dashboard_notifications`).map((x) => x.title)).toEqual(['소개비 5% 신청 · @sogae'])
  })
})

it('무상 체험 알림도 사장님 담당자 휴대폰으로 간다(매장 유선 번호가 아니라)', async () => {
  const { raw, seller } = setup()
  const pid = insert(raw, 'products', { name: '쌈밥', seller_id: seller, is_active: 1, price: 1, restaurant_phone: '02-999-9999' })
  expect(await storePhone(d1(raw), seller, pid)).toBe('01033334444')
  raw.exec('DELETE FROM seller_meta')
  expect(await storePhone(d1(raw), seller, pid)).toBeNull()
})
