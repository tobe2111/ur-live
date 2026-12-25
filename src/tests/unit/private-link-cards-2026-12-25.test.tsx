/**
 * 🔗 카톡으로 보내는 링크 — 카드·색인·첫 화면 속도 (2026-12-25).
 * 라이브 실측: 소개비 제안·선물·판매 현황 링크가 유어딜 홈 카드 + `index, follow` 였고, 첫 글자가 2.0~2.5초였다.
 * ⚠️ 못 보는 것: 실제 ms 와 카카오톡이 그린 카드(라이브에서 잰다).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { readCode } from '../helpers/source-text'

const get = vi.fn(); const post = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }))
// 시드는 '문서를 연 주소' 를 모듈이 뜰 때 적어 둔다 — 그 전에 주소를 맞춘다.
const logged = vi.hoisted(() => { (window.location as { pathname: string }).pathname = '/i/join/ABCD'; return { on: false } })
vi.mock('@/utils/auth', async (o) => ({ ...(await o<Record<string, unknown>>()), isLoggedInSync: () => logged.on }))

import '@/worker/utils/surface-list-jsonld'
import { resolveConsumerSurfaceSeo } from '@/shared/seo/consumer-surfaces'
import { buildCollabMeta, collabSeedPath } from '@/worker/utils/collab-ssr'
import { shouldNoindexMissingEntity } from '@/worker/utils/surface-ssr-meta'
import { routeSurface } from '@/shared/route-surface'
import { readCollabSeed } from '@/pages/link-landing/collab-seed'
import InfluencerJoinPage from '@/pages/InfluencerJoinPage'

const O = 'https://urdeal.kr'
const JOIN = { code: 'AB3K-9QXP', seller_id: 1, seller_name: '해운대 청년고깃집', address: '부산', commission_pct: 7, requires_approval: false, label: null }
const seed = (d: unknown) => JSON.stringify({ success: true, data: d })

describe('카드와 색인', () => {
  it.each(['/i/join/ABCD', '/i/offer/abc', '/gift/v/tok', '/gift/claim/tok', '/store/stats/3128', '/store/partner/6', '/store/find', '/v/ABCDEFG'])('%s — 홈 카드가 아니고 noindex', (p) => {
    const m = resolveConsumerSurfaceSeo(p, '', O)
    expect(m, p).not.toBeNull()
    expect(m!.noindex).toBe(true)
    expect(m!.title).not.toContain('돈버는 쇼핑')
    expect(m!.title + m!.description).not.toMatch(/—|인플루언서|크리에이터/)
  })
  it('공개 화면은 건드리지 않는다', () => {
    expect(resolveConsumerSurfaceSeo('/influencer', '', O)?.noindex).not.toBe(true)
    for (const p of ['/vouchers', '/store/new', '/i', '/gift']) expect(resolveConsumerSurfaceSeo(p, '', O)?.title ?? '', p).not.toMatch(/소개비 제안이 왔어요|선물이 도착했어요/)
  })
  it('소개비 제안 카드엔 매장 이름과 비율이 들어간다(워커는 문자열로 넘긴다)', () => {
    const m = buildCollabMeta('COLLAB', seed(JOIN), O, '/i/join/ABCD')
    expect(m).toMatchObject({ title: '해운대 청년고깃집 소개비 7%', noindex: true, canonical: `${O}/i/join/ABCD` })
    expect(buildCollabMeta('COLLAB', seed({ seller_name: '가', commission_pct: 5, product_name: '점심 세트', status: 'pending' }), O, '/i/offer/a')!.description).toMatch(/^점심 세트\. /)
  })
  it('지난 제안·빈 값·다른 슬롯이면 이름 없는 카드로 남는다', () => {
    expect(buildCollabMeta('COLLAB', seed({ ...JOIN, status: 'expired' }), O, '/i/offer/a')).toBeNull()
    expect(buildCollabMeta('COLLAB', null, O, '/i/join/a')).toBeNull()
    expect(buildCollabMeta('MAIN', seed(JOIN), O, '/')).toBeNull()
  })
  it('시드 경로는 화면이 부르는 조회와 같고, 없는 주소는 404', () => {
    expect(collabSeedPath('/i/join/AB3K')).toBe('/api/influencer-discover/code/AB3K')
    expect(collabSeedPath('/i/offer/ff')).toBe('/api/influencer-offers/ff')
    expect(collabSeedPath('/i/x/ff')).toBeNull()
    expect(shouldNoindexMissingEntity('COLLAB', 'self-fetch-404')).toBe(true)
    const w = readCode('src/worker/index.ts')
    expect(w).toContain("slot: 'COLLAB', path: collabSeedPath(url.pathname)!")
    expect(w).toContain('buildCollabMeta(ssrSlot, ssrPayload, origin2, url.pathname) ?? resolveConsumerSurfaceSeo(')
  })
})

describe('화면 코드를 미리 받는다', () => {
  it('링크 주소마다 자기 화면 · 로그인 전이면 로그인 화면', () => {
    const s = (p: string, a = false) => routeSurface(p, true, a)
    expect(s('/i/join/AB')).toBe('introJoin'); expect(s('/i/offer/ab')).toBe('introOffer')
    expect(s('/gift/v/ab')).toBe('giftVoucher'); expect(s('/store/stats/31')).toBe('storeStats')
    for (const [p, k] of [['/store/agency/ab', 'storeInvite'], ['/store/partner/6', 'storeInvite'], ['/store/new', 'storeNew'], ['/store/find', 'storeFind']] as const) {
      expect(s(p, true), p).toBe(k); expect(s(p), p).toBe('login')
    }
  })
  it('앱 부팅도 같은 화면을 준비한다', () => {
    const app = readCode('src/App.tsx')
    for (const k of ['introJoin', 'introOffer', 'giftVoucher', 'storeStats', 'storeInvite', 'storeNew', 'storeFind']) expect(app, k).toContain(`registerBootPage('${k}'`)
  })
})

describe('협업 코드 첫 화면', () => {
  const show = (path = '/i/join/ABCD') => render(<HelmetProvider><MemoryRouter initialEntries={[path]}><Routes><Route path="/i/join/:code" element={<InfluencerJoinPage />} /></Routes></MemoryRouter></HelmetProvider>)
  const putSeed = (d: unknown) => { const e = document.createElement('script'); e.type = 'application/json'; e.id = '__SSR_INITIAL_COLLAB__'; e.textContent = seed(d); document.body.appendChild(e) }
  beforeEach(() => { get.mockReset(); post.mockReset(); logged.on = false })
  afterEach(() => { cleanup(); document.getElementById('__SSR_INITIAL_COLLAB__')?.remove() })

  it('시드는 문서를 연 주소에서만 쓴다', () => {
    putSeed(JOIN)
    expect(readCollabSeed('/i/join/ABCD', '/i/join/ABCD')).toMatchObject({ seller_id: 1 })
    expect(readCollabSeed('/i/join/ZZZZ', '/i/join/ABCD')).toBeNull()
  })
  it('시드가 없으면 종전대로 조회해서 그린다', async () => {
    get.mockResolvedValue({ data: { data: JOIN } })
    show()
    expect(await screen.findByText('해운대 청년고깃집')).toBeTruthy()
  })
  it('시드가 있으면 조회를 기다리지 않고 그린다', () => {
    putSeed(JOIN)
    get.mockReturnValue(new Promise(() => {}))
    show()
    expect(screen.getByText('해운대 청년고깃집')).toBeTruthy()
  })
  it('로그인하고 돌아오면 코드를 한 번만 넣는다 — 시드로 넣은 뒤 새 값이 와도', async () => {
    logged.on = true
    putSeed(JOIN)
    let arrive: (v: unknown) => void = () => {}
    get.mockReturnValue(new Promise((r) => { arrive = r }))
    post.mockRejectedValue({ response: { status: 400, data: { error: '안 돼요' } } })
    show('/i/join/ABCD?auto=1')
    await screen.findByText('안 돼요')
    arrive({ data: { data: { ...JOIN, commission_pct: 9 } } })
    await screen.findByText('9%')
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  })
})
