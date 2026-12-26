/**
 * ✂️ 소개(인플루언서) 화면 전수조사 정리 (2026-12-22 대표 *"인플루언서 화면도 정리해줘. 전체적으로 전수조사하듯 봐줘. 개선해야할 것들."*)
 *
 * 화면을 전부 그려 보고 찾은 것 중 **되돌아오면 안 되는 것**을 고정한다. 서버 두 건은 라이브와 같은 구조의 sqlite 에서 실제로 돌린다.
 * ① 받는 방법: 첫 저장이 '딜' 을 버렸고, 조회가 그 값을 안 돌려줘 화면은 늘 '현금' — 다시 저장하면 현금으로 덮였다.
 * ② 공개 순위: 로그인 없이 남의 회원 번호와 받은 금액이 보였다. 이제 본인이 공개한 이름만, 금액·번호는 아예 안 나간다.
 * ③ 소개비로 버는 사람의 화면은 정산 하나 — 끝난 추천 적립을 약속하던 화면 둘은 그리로 간다.
 * ④ 매장 찾기에 요청 버튼 — 종전엔 "딜을 맺어야 붙습니다" 라고만 하고 맺을 방법이 없었다.
 * ⑤ 시트 안 좌우 여백 — 정산 시트 넷이 글자·입력칸이 화면 끝에 붙어 있었다.
 *
 * ⚠️ 못 막는 것: 새로 생기는 군더더기 · 화면이 실제로 깔끔한지(그려서 본다 — `docs/handoff/2026-12-21-operator-readability.md` 6차).
 */
import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { d1, openLiveSchema, insert, q1, userToken, makeCtx, SECRET } from '../helpers/live-d1'
import { readCode } from '../helpers/source-text'
import { influencerSettlementRoutes, influencerRankingsRoutes } from '@/features/group-buy/api/marketing.routes'
import { dealState } from '@/pages/influencer-settlement/DealsAndCodesSection'

type Json = { success: boolean; data: any }
const env = (raw: ReturnType<typeof openLiveSchema>) => ({ DB: d1(raw), JWT_SECRET: SECRET }) as never

async function call(raw: ReturnType<typeof openLiveSchema>, method: string, path: string, userId: number, body?: unknown) {
  const { ctx, drain } = makeCtx()
  const r = await influencerSettlementRoutes.fetch(new Request(`https://x.test${path}`, {
    method, headers: { Authorization: `Bearer ${await userToken(userId)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }), env(raw), ctx)
  await drain()
  return { status: r.status, json: (await r.json()) as Json }
}

describe('① 받는 방법이 저장되고 그대로 돌아온다', () => {
  it('처음 저장에서 딜을 고르면 딜로 남고, 다시 열어도 딜이다', async () => {
    const raw = openLiveSchema()
    insert(raw, 'users', { id: 71, name: '소개자', email: 'i@example.test' })
    const put = await call(raw, 'PUT', '/me', 71, { payout_method: 'deal', ranking_public: false, tax_type: 'business_income' })
    expect(put.json.success).toBe(true)
    expect(q1(raw, 'SELECT payout_method, ranking_public FROM influencer_balances WHERE influencer_id = ?', '71')).toEqual({ payout_method: 'deal', ranking_public: 0 })
    const me = await call(raw, 'GET', '/me', 71)
    expect(me.json.data.balance).toMatchObject({ payout_method: 'deal', ranking_public: 0 })
    expect(me.json.data.payout_min).toBeGreaterThan(0)
  })

  it('최근 소개비에 이용권·매장 이름이 온다("상품 #12" 가 아니라)', async () => {
    const raw = openLiveSchema()
    const seller = insert(raw, 'sellers', { username: 's1', password_hash: '', name: '막내쌈밥', email: 's@example.test' })
    const product = insert(raw, 'products', { name: '쌈밥 2인', price: 10000, seller_id: seller })
    insert(raw, 'influencer_attributions', { influencer_id: '71', product_id: product, seller_id: seller, commission_amount: 1000, status: 'pending' })
    const me = await call(raw, 'GET', '/me', 71)
    expect(me.json.data.recent[0]).toMatchObject({ product_name: '쌈밥 2인' })
    expect(me.json.data.recent[0].seller_name).toBeTruthy()
  })
})

describe('② 공개 순위는 공개한 이름만, 금액·회원 번호는 없다', () => {
  it('프로필을 공개한 사람만 이름이 나온다 · 순위 공개를 끄면 다시 비공개', async () => {
    const raw = openLiveSchema()
    for (const [id, handle, open] of [[81, 'open', 1], [82, 'closed', 0], [83, 'optout', 1]] as const) {
      insert(raw, 'users', { id, name: `n${id}`, handle, email: `u${id}@example.test` })
      insert(raw, 'influencer_profiles', { user_id: id, is_open: open })
      insert(raw, 'influencer_attributions', { influencer_id: String(id), order_id: id, product_id: 1, seller_id: 9, commission_amount: 777_000 - id, status: 'paid' })
    }
    insert(raw, 'influencer_balances', { influencer_id: '83', ranking_public: 0 })
    const { ctx } = makeCtx()
    const r = await influencerRankingsRoutes.fetch(new Request('https://x.test/?region=all&period=all'), env(raw), ctx)
    const text = await r.text()
    const rows = (JSON.parse(text) as Json).data as Array<{ display_name: string; handle: string | null }>
    expect(rows.map((x) => x.display_name).sort()).toEqual(['@open', '비공개', '비공개'].sort())
    expect(text, '받은 금액이 나갔다').not.toMatch(/total_commission|commission_amount|776/)
    expect(text, '회원 번호가 나갔다').not.toMatch(/influencer_id|"8[123]"/)
  })
})

describe('③ 화면은 정산 하나', () => {
  const app = readCode('src/App.tsx')
  it('옛 두 주소는 정산으로 보낸다', () => {
    for (const p of ['/influencer/dashboard', '/my-commissions']) {
      expect(app).toContain(`path="${p}" element={<Navigate to="/influencer/settlement" replace />}`)
    }
    expect(existsSync('src/pages/InfluencerDashboardPage.tsx')).toBe(false)
    expect(existsSync('src/pages/MyCommissionsPage.tsx')).toBe(false)
  })
  it('담기만 해도 쌓인다는 약속이 없다', () => {
    for (const f of ['src/pages/UShopManagePage.tsx', 'src/pages/CreatorStartPage.tsx', 'src/pages/CreatorsPage.tsx', 'src/pages/InfluencerSeedingPage.tsx']) {
      expect(readCode(f), f).not.toMatch(/자동으로 쌓|링크만 공유하면|내 링크로 팔리면 소개비가 쌓입니다/)
    }
  })
  it('유어샵 관리의 30일 숫자는 협업 소개비도 센다', () => {
    const card = readCode('src/pages/curator-page/OwnerSummaryCard.tsx')
    expect(card).toContain('deal_orders_30d')
    expect(card).toContain('deal_earnings_30d')
  })
})

describe('④ 협업 — 할 일이 한 단어로', () => {
  it('상태 이름', () => {
    const base = { proposed_by: 'seller', requires_content_proof: 0, proof_status: null }
    expect(dealState({ ...base, status: 'active' })).toBeNull()
    expect(dealState({ ...base, status: 'proposed' })?.label).toBe('수락 대기')
    expect(dealState({ ...base, status: 'proposed', proposed_by: 'influencer' })?.label).toBe('매장 확인 중')
    expect(dealState({ ...base, status: 'proposed', requires_content_proof: 1, proof_status: 'pending' })?.label).toBe('글 링크 필요')
    expect(dealState({ ...base, status: 'proposed', requires_content_proof: 1, proof_status: 'submitted' })?.label).toBe('매장 확인 중')
  })
  it('매장 찾기 — 협업 전 매장엔 소개비 요청 버튼', () => {
    const d = readCode('src/pages/curator-page/LinkshopPinPicker.tsx')
    expect(d).toContain('api.post(`/api/seeding/deal-request/${p.id}`)')
    expect(d).toContain('onClick={() => requestDeal(p)}')
    expect(d, '번호 없는 링크(ref=me)를 만든다').not.toContain("'me'")
  })
})

describe('⑤ 시트 안 여백', () => {
  it('정산 시트는 모두 좌우 여백을 갖는다', () => {
    for (const f of ['SettleInfoSheet', 'DisputeSheet', 'TaxIdSheet', 'OverseasPayeeSheet', 'PublicProfileSheet']) {
      expect(readCode(`src/pages/influencer-settlement/${f}.tsx`), f).toContain('space-y-5 px-5 pb-5')
    }
  })
})
