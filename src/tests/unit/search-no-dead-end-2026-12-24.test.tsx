/**
 * 🔎 검색이 막다른 길로 끝나지 않는다 (2026-12-24 대표 "모두 고쳐서 배포").
 *   라이브: '네일아트'·'왁싱샵' 0건(파는 게 있는데) · '강남 네일' 0건에서 끝 · 교환권에서 '스타벅스' 를 찾으면 0건(범위가 풀림).
 *   못 보는 것: 실제 D1 의 상품 이름(배포 뒤 라이브에서 센다).
 */
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { buildSearchClause, conceptVariants, shopStem } from '@/features/products/repositories/search-query'
import { relaxSearch, splitCompound, type RelaxRow } from '@/features/products/api/search-relax'
import { searchHref } from '@/shared/search-page'
import { pickSimilar } from '@/pages/group-buy/similar-passes'
import SellerCard from '@/pages/group-buy/SellerCard'
import { buildRegionFirstScreen } from '@/worker/utils/region-first-screen'
import { HOME_CARD_IMG_WIDTH_BASE, HOME_CARD_IMG_WIDTH_LG } from '@/shared/home-card-image'
import { cfImage } from '@/utils/cf-image'
import { stripComments } from '../helpers/source-text'
vi.mock('@/hooks/queries/usePopularSearches', () => ({ usePopularSearches: () => [] }))
vi.mock('@/components/search/SearchResultList', () => ({ default: ({ products }: { products: { id: number; name: string }[] }) => <ul>{products.map((p) => <li key={p.id}>{p.name}</li>)}</ul> }))
import SearchStates from '@/components/search/SearchStates'

const code = (f: string) => stripComments(readFileSync(f, 'utf8'))

describe('① 같은 뜻의 말로 찾는다', () => {
  it('가게 꼬리말을 떼고, 한 글자만 남으면 안 뗀다', () => {
    expect(shopStem('왁싱샵')).toEqual(['왁싱']); expect(shopStem('파스타집')).toEqual(['파스타']); expect(shopStem('네일숍')).toEqual(['네일'])
    expect(shopStem('술집')).toEqual([]); expect(shopStem('네일')).toEqual([])
    expect(buildSearchClause('왁싱샵').whereParams).toContain('%왁싱%')
  })
  it('네일아트 → 네일, 파는 것이 없는 마사지는 있는 척하지 않는다', () => {
    expect(conceptVariants('네일아트')).toContain('네일'); expect(conceptVariants('피부관리')).toContain('아쿠아필')
    expect(conceptVariants('마사지')).toEqual([])
  })
})

describe('② 0건이면 이어 준다', () => {
  const row = (name: string, addr: string): RelaxRow => ({ name, restaurant_name: '가게', restaurant_address: addr })
  const nails = [row('젤 네일', '인천 남동구'), row('패디큐어', '서울 마포구')]
  const db: Record<string, RelaxRow[]> = { 강남: [row('국밥 2인', '서울 강남구 1길')], 네일: nails, 서울: [row('국밥', '서울 중구')], 맛집: [row('국밥', '서울 중구')], '서울 맛집': [row('국밥', '서울 중구')] }
  const search = async (q: string, s: 'voucher' | 'exchange') => (s === 'exchange' ? (q === '스타벅스' ? [{ name: 'e카드' }] : []) : db[q] ?? [])
  it('동네를 빼고 찾는다. 낱말 순서가 바뀌어도, 붙여 써도 같다', async () => {
    for (const q of ['강남 네일', '네일 강남', '강남네일']) expect((await relaxSearch(q, search)).relaxed, q).toEqual({ query: '네일', dropped: '강남', items: nails })
  })
  it('붙여 쓴 말은 띄어서 다시 찾는다', async () => {
    expect(splitCompound('서울맛집')).toEqual(['서울', '맛집']); expect(splitCompound('왁싱')).toEqual(['왁싱'])
    expect((await relaxSearch('서울맛집', search)).relaxed).toMatchObject({ query: '서울 맛집', dropped: '' })
  })
  it('교환권에 있으면 알리고, 아무 데도 없으면 비운다', async () => {
    expect(await relaxSearch('스타벅스', search)).toEqual({ has_exchange: true })
    expect(await relaxSearch('필라테스', search)).toEqual({})
  })
  it('평소 검색에는 돌지 않는다(0건 · 첫 장 · 이용권 범위)', () => {
    expect(code('src/features/products/api/products.routes.ts')).toContain("if (safeSearch && resultsCount === 0 && searchScope === 'voucher' && pagination.page === 1) {")
  })
})

describe('③ 화면', () => {
  const Where = () => <output>{decodeURIComponent(useLocation().search)}</output>
  const show = (p: Partial<Parameters<typeof SearchStates>[0]>) => render(<MemoryRouter initialEntries={['/search']}><SearchStates loading={false} error="" query="강남 네일" hasResults={false} {...p} /><Where /></MemoryRouter>)
  it('없다고 먼저 말하고 무엇을 대신 보여 주는지 적는다', () => {
    show({ relaxed: { query: '네일', dropped: '강남', items: [{ id: 1, name: '젤 네일' }] } })
    expect(document.body.textContent).toContain("'강남 네일' 이용권은 아직 없어요"); expect(document.body.textContent).toContain("대신 '네일' 이용권"); screen.getByText('젤 네일')
  })
  it('교환권에만 있으면 그리로 보낸다', () => {
    show({ query: '스타벅스', hasExchange: true })
    fireEvent.click(screen.getByText('교환권에서 보기'))
    expect(document.querySelector('output')!.textContent).toBe('?q=스타벅스&scope=exchange')
  })
  it('교환권을 찾던 중이면 범위를 잃지 않는다', () => {
    expect(searchHref('라떼', 'exchange')).toContain('&scope=exchange'); expect(searchHref('라떼')).not.toContain('scope')
    expect(code('src/pages/SearchPage.tsx')).toContain('navigate(searchHref(searchQuery, scope))')
    expect(code('src/components/main/DesktopTopNav.tsx')).toContain("${exchangeScope ? '&scope=exchange' : ''}")
  })
})

describe('📸 PC 첫 화면 사진은 앱과 같은 크기', () => {
  it('지역 화면도 PC 면 큰 카드 폭, 폰이면 종전 폭', () => {
    const seed = JSON.stringify({ success: true, data: [{ id: 9, name: '국밥 2인', category: 'meal_voucher', price: 9000, image_url: '/assets/pass-art/soup-1-v1.webp', restaurant_address: '서울 강남구 테헤란로 1' }] })
    const src = (pc?: string) => { const d = document.createElement('div'); d.innerHTML = buildRegionFirstScreen('/region/서울', null, '', seed, pc); return d.querySelector('[src*="pass-art"]')?.getAttribute('src') }
    expect(src('/region/서울')).toBe(cfImage('/assets/pass-art/soup-1-v1.webp', { width: HOME_CARD_IMG_WIDTH_LG, format: 'auto' }))
    expect(src()).toBe(cfImage('/assets/pass-art/soup-1-v1.webp', { width: HOME_CARD_IMG_WIDTH_BASE, format: 'auto' }))
  })
})

describe('④ 이용권 상세', () => {
  const p = (id: number, over = {}) => ({ id, name: `이용권${id}`, price: 9000, original_price: 10000, category: 'meal_voucher', restaurant_lat: 37.5, restaurant_lng: 127, fcfs: { boost: false }, ...over })
  const here = { id: 1, category: 'meal_voucher', lat: 37.5, lng: 127 }
  it('같은 종류만, 살 수 있는 것 먼저, 그다음 가까운 순. 자기 자신은 뺀다', () => {
    const got = pickSimilar([p(1), p(2, { restaurant_lat: 37.6 }), p(3), p(4, { category: 'beauty_voucher' }), p(5, { fcfs: null, restaurant_lat: 37.55 }), p(6, { fcfs: null, restaurant_lat: 35.1 })], here)
    expect(got.map((x) => x.id)).toEqual([5, 3, 2, 6]); expect(got[0].discount_pct).toBe(10)
    expect(pickSimilar([p(2)], { id: 1 })).toEqual([])
  })
  it('PC 에서 가게 이름과 가게로 가는 버튼이 두 번 나오지 않는다', () => {
    const d = { seller_name: '달빛한스푼', seller_instagram: 'https://instagram.com/x' }
    const a = render(<SellerCard d={{ seller_name: '달빛한스푼' }} onProfile={() => {}} storeShown />); expect(a.container.innerHTML).toBe(''); a.unmount()
    const b = render(<SellerCard d={d} onProfile={() => {}} storeShown />); expect(b.container.textContent).toBe(''); expect(b.container.querySelector('a[aria-label="Instagram"]')).not.toBeNull(); b.unmount()
    const c = render(<SellerCard d={d} onProfile={() => {}} />); expect(c.container.textContent).toContain('달빛한스푼')
  })
})
