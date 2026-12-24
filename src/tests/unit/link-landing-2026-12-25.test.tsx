/**
 * 📩 링크를 받아 여는 화면 (2026-12-25 대표 *"더 개선해줘"*)
 *
 * 지키는 것:
 *  ① 에이전시 이름이 '에이전시' 로 끝나도 두 번 말하지 않는다 — 손으로 `${name} 에이전시` 를 적는 곳이 없다
 *  ② 초대 화면 — 내는 돈 셋과 합계 · 매장이 하나면 버튼이 그 매장 이름을 말한다 · 맡긴 뒤 버튼은 매장 좌석을 거쳐 간다
 *  ③ 소개비 제안 — 한 장에 얼마인지 원으로 · 막힌 링크에도 나갈 버튼 · 이미 수락한 제안은 내 링크를 다시 준다
 *  ④ 판매 현황 — 식사 말고 다른 이용권도 열린다(진짜 라우트 + 진짜 SQLite) · 쓸 수 없던 [사용 처리] 대신 계산대로
 *  ⑤ 내 가게 찾기 — 칸 하나에서 사업자번호와 코드를 가른다
 * ⚠️ 못 보는 것: 카카오 로그인 왕복 · 실제 폰에서의 자리(배포 뒤 라이브에서 눌러 본다).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { execSync } from 'node:child_process'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { Hono } from 'hono'
import { readCode } from '../helpers/source-text'
import { d1, openLiveSchema } from '../helpers/live-d1'
import { agencyInviteCardCopy, agencyLabel } from '@/shared/agency-store-invite'
import { isFullScreenPath } from '@/lib/consumer-chrome'
import { bizNoOf, formatFindKey } from '@/pages/store-claim/find-key'
import { introFeeWon } from '@/pages/link-landing/CollabView'

const get = vi.fn(), post = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }))
vi.mock('@/utils/auth', async (o) => ({ ...(await o<object>()), isLoggedInSync: () => true }))
vi.mock('@/worker/middleware/rate-limit', async (o) => ({ ...(await o<object>()), rateLimit: () => async (_c: unknown, next: () => Promise<void>) => next() }))

import StoreAgencyInvitePage from '@/pages/StoreAgencyInvitePage'
import InfluencerOfferAcceptPage from '@/pages/InfluencerOfferAcceptPage'
import InfluencerJoinPage from '@/pages/InfluencerJoinPage'
import StoreStatsPage from '@/pages/StoreStatsPage'
import { registerVoucherEndpoints } from '@/features/group-buy/api/group-buy-voucher.routes'

const TOKEN = 'a'.repeat(64)
const show = (path: string, at: string, el: React.ReactElement) =>
  render(<HelmetProvider><MemoryRouter initialEntries={[at]}><Routes><Route path={path} element={el} /></Routes></MemoryRouter></HelmetProvider>)

beforeEach(() => { get.mockReset(); post.mockReset() })
afterEach(() => cleanup())

describe('① 에이전시 이름', () => {
  it('이미 에이전시로 끝나면 덧붙이지 않는다', () => {
    expect(agencyLabel('부산로컬 에이전시')).toBe('부산로컬 에이전시')
    expect(agencyLabel(' 리스터 ')).toBe('리스터 에이전시')
    expect(agencyLabel(null)).toBe('에이전시')
    expect(agencyInviteCardCopy('부산로컬 에이전시').title).toBe('부산로컬 에이전시가 매장 운영을 맡겠다고 해요')
  })
  it('이름 뒤에 손으로 붙인 곳이 없다', () => {
    const files = execSync("git ls-files 'src/*.ts' 'src/*.tsx'", { encoding: 'utf8' }).split('\n').filter((f) => f && !f.includes('/tests/'))
    expect(files.length).toBeGreaterThan(500)
    const bad = files.filter((f) => f !== 'src/shared/agency-store-invite.ts')
      .filter((f) => /\{[\w.]*(?:agencyName|agency\.name|agency_name|row\.name)\}(?:<\/b>)? 에이전시/.test(readCode(f)) || (f.includes('agency-console/api') && /\$\{name\} 에이전시/.test(readCode(f))))
    expect(bad).toEqual([])
  })
})

describe('② 에이전시 초대', () => {
  function invite(over = {}, stores = [{ seller_id: 35, role: 'owner', business_name: '해운대 청년고깃집' }]) {
    get.mockImplementation((url: string) => Promise.resolve({ data: url.includes('my-stores')
      ? { success: true, data: stores }
      : { success: true, agencyName: '부산로컬 에이전시', urdealPct: 5, sharePct: 5, budgetPct: 15, entrustedSellerIds: [], ...over } }))
    show('/store/agency/:token', `/store/agency/${TOKEN}`, <StoreAgencyInvitePage />)
  }
  it('내는 돈 셋과 합계를 말하고, 본 그대로 맡긴다', async () => {
    invite()
    const cost = await screen.findByTestId('store-agency-invite-share')
    expect(cost.textContent).toMatch(/최대 20%.*에이전시 수수료5%.*인플루언서 소개비최대 10%.*유어딜 수수료 부가세 별도5%/)
    post.mockResolvedValue({ data: { success: true, agencyName: '부산로컬 에이전시', entrusted: 1, failed: 0 } })
    fireEvent.click(await screen.findByRole('button', { name: /해운대 청년고깃집\s*맡기기/ }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/store-agency-invite/accept', { token: TOKEN, seller_ids: [35], share_pct: 5, budget_pct: 15 }))
    // 카톡으로 온 사장님에겐 매장 좌석이 없다 — 좌석을 거치는 주소여야 비밀번호 로그인에 안 막힌다.
    expect((await screen.findByRole('link', { name: '맡긴 에이전시 보기' })).getAttribute('href')).toBe('/store/go?s=35&to=agency')
  })
  it('유어딜 요율을 못 받으면 합계를 지어내지 않는다', async () => {
    invite({ urdealPct: undefined })
    const cost = await screen.findByTestId('store-agency-invite-share')
    expect(cost.textContent).not.toMatch(/유어딜|최대 15%/)
  })
  it('매장이 없으면 할 일은 등록 하나다', async () => {
    invite({}, [])
    expect((await screen.findByRole('link', { name: '매장 등록하고 맡기기' })).getAttribute('href')).toContain(`agency_invite=${TOKEN}`)
  })
  it('에이전시가 못 하는 주문 처리를 맡긴다고 말하지 않는다', async () => {
    invite()
    await screen.findByText('에이전시가 해요')
    expect(document.body.textContent).not.toMatch(/주문 처리|주문 관리/)
    expect(agencyInviteCardCopy('가').description).not.toMatch(/주문/)
  })
})

describe('③ 소개비 제안', () => {
  const offer = { seller_name: '해운대 청년고깃집', product_name: '육회 비빔밥', product_price: 16500, commission_pct: 7, product_support: 'free', channels: '["블로그"]', message: null, status: 'pending' }
  const open = (over = {}) => { get.mockResolvedValue({ data: { data: { ...offer, ...over } } }); show('/i/offer/:token', `/i/offer/${TOKEN}`, <InfluencerOfferAcceptPage />) }

  it('한 장에 얼마인지 원으로 말한다', async () => {
    expect(introFeeWon(16500, 7)).toBe(1155)
    expect(introFeeWon(null, 7)).toBeNull()
    expect(introFeeWon(16500, 0)).toBeNull()
    open()
    expect((await screen.findByTestId('collab-fee')).textContent).toContain('1,155원')
  })
  it('소개비가 0 인 제안에 돈 얘기를 안 꺼낸다', async () => {
    open({ commission_pct: 0 })
    await screen.findByText('수락하기')
    expect(screen.queryByTestId('collab-fee')).toBeNull()
  })
  it('이미 수락했으면 같은 링크를 다시 준다', async () => {
    open({ status: 'accepted' })
    post.mockResolvedValue({ data: { data: { tracking_url: 'https://urdeal.kr/pass/1?ref=60' } } })
    fireEvent.click(await screen.findByText('내 링크 다시 보기'))
    expect(await screen.findByText('https://urdeal.kr/pass/1?ref=60')).toBeTruthy()
  })
  it('못 여는 제안·코드에도 나갈 버튼이 있다', async () => {
    get.mockRejectedValue({ response: { data: { error: '없는 코드예요' } } })
    show('/i/join/:code', '/i/join/AB3K9QXP', <InfluencerJoinPage />)
    expect(await screen.findByText('없는 코드예요')).toBeTruthy()
    expect(screen.getByRole('link', { name: '소개할 매장 찾기' }).getAttribute('href')).toBe('/influencer/discover')
  })
  it('매장 승인 전에는 링크를 먼저 권하지 않는다', async () => {
    get.mockResolvedValue({ data: { data: { code: 'AB3K9QXP', seller_name: '가', address: null, commission_pct: 7, requires_approval: true } } })
    post.mockResolvedValue({ data: { data: { status: 'proposed', seller_name: '가', commission_pct: 7, store_link: 'https://urdeal.kr/s/1?ref=60', existed: false } } })
    show('/i/join/:code', '/i/join/AB3K9QXP', <InfluencerJoinPage />)
    fireEvent.click(await screen.findByText('협업 시작하기'))
    await screen.findByText('신청했어요')
    expect(screen.queryByText('내 링크 복사하기')).toBeNull()
  })
})

describe('④ 판매 현황', () => {
  it('뷰티·숙소 이용권도 링크로 열리고, 틀린 토큰은 막는다', async () => {
    const raw = openLiveSchema()
    const put = (table: string, row: Record<string, unknown>) => {
      const cols = raw.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string; type: string; notnull: number; dflt_value: unknown; pk: number }>
      const full: Record<string, unknown> = {}
      for (const c of cols) if (c.notnull && c.dflt_value === null && !c.pk) full[c.name] = /INT|REAL|NUM/i.test(c.type) ? 0 : ''
      Object.assign(full, row)
      const k = Object.keys(full)
      raw.prepare(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...(Object.values(full) as never[]))
    }
    put('products', { id: 1, seller_id: 35, name: '커트', category: 'beauty_voucher', store_owner_token: 'tok-1', restaurant_name: '가 미용실' })
    put('products', { id: 2, seller_id: 35, name: '감귤', category: 'food', store_owner_token: 'tok-2' })
    const router = new Hono()
    registerVoucherEndpoints(router as never)
    const env = { DB: d1(raw), JWT_SECRET: 'x' }
    const ask = async (path: string) => { const r = await router.request(path, { method: 'POST', body: '{}' }, env); return { status: r.status, body: await r.json() as { data?: { seller_id: number; total_vouchers: number } } } }
    const ok = await ask('/store-stats/1?t=tok-1')
    expect(ok.status).toBe(200)
    expect(ok.body.data).toMatchObject({ seller_id: 35, total_vouchers: 0 })
    expect((await ask('/store-stats/1?t=tok-2')).status).toBe(403)
    expect((await ask('/store-stats/2?t=tok-2')).status).toBe(403) // 이용권이 아닌 상품
  })
  it('사용은 계산대 한 곳에서 — 비밀번호 없이 못 쓰던 버튼이 없다', async () => {
    post.mockResolvedValue({ data: { success: true, data: { product_name: '커트', restaurant_name: '가', seller_id: 35, total_vouchers: 31, used: 18, unused: 12, expired: 1 } } })
    show('/store/stats/:productId', '/store/stats/1?t=abc', <StoreStatsPage />)
    expect((await screen.findByRole('link', { name: '손님 QR 찍기' })).getAttribute('href')).toBe('/store/go?s=35&to=scan')
    expect(screen.queryByText('사용 처리')).toBeNull()
    expect(document.body.textContent).not.toMatch(/바우처|식권|공동구매/)
  })
  it('재발송도 이용권 전부에 열려 있다', () => {
    const s = readCode('src/features/seller/api/seller-orders.routes.ts')
    expect(s).toMatch(/seller_id = \? AND category IN \(\$\{VOUCHER_CATEGORY_SQL_IN\}\)`/)
  })
})

describe('⑤ 내 가게 찾기', () => {
  it('숫자 10자리는 사업자번호, 글자가 섞이면 코드', () => {
    expect(formatFindKey('1234567890')).toBe('123-45-67890')
    expect(bizNoOf('123-45-67890')).toBe('1234567890')
    expect(formatFindKey('ab3k-9qxp')).toBe('AB3K-9QXP')
    expect(bizNoOf('AB3K-9QXP')).toBeNull()
  })
  it('찾기 버튼은 하나다', () => {
    const s = readCode('src/pages/StoreOwnerClaimPage.tsx')
    expect(s.match(/>\s*찾기\s*<\/button>/g)?.length).toBe(1)
  })
})

describe('탭 없이 한 가지 일', () => {
  it('링크로 여는 네 화면은 하단 탭을 두지 않는다', () => {
    for (const p of [`/store/agency/${TOKEN}`, '/store/partner/6', '/store/stats/1', `/i/offer/${TOKEN}`, '/i/join/AB3K9QXP']) expect(isFullScreenPath(p), p).toBe(true)
    for (const p of ['/store/find', '/influencer/discover', '/']) expect(isFullScreenPath(p), p).toBe(false)
  })
})
