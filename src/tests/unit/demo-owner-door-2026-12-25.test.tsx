/**
 * 🏪 예시 이용권과 그 가게의 진짜 사장님 (2026-12-25)
 *   ① 사장님이 등록하면 같은 가게의 예시가 내려간다 ② 상세에서 자기 가게가 찾아진 등록 화면으로 간다.
 *   ⚠️ 못 보는 것: 카카오 검색이 그 이름으로 정말 그 가게를 돌려주는지(라이브에서 눌러 본다).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { d1, insert, openLiveSchema, q, type Raw } from '../helpers/live-d1'
import { retireDemo, retireDemosOfRegisteredStores } from '@/worker/utils/retire-demo'
import OwnerOfThisStoreRow, { storeNewSearchPath } from '@/components/store/OwnerOfThisStoreRow'
import StoreFindStep from '@/pages/store-new/StoreFindStep'
import StoreLocation from '@/pages/group-buy/StoreLocation'
import { readCode } from '../helpers/source-text'

const URL_A = 'https://place.map.kakao.com/111'
let db: Raw
beforeEach(() => {
  localStorage.clear()
  db = openLiveSchema()
  for (const [id, slug, seller, url] of [[1, 'demo-deal-1', null, URL_A], [2, 'demo-deal-2', null, 'https://place.map.kakao.com/222'], [3, 'real', 34, URL_A], [4, 'demo-deal-4', null, '']] as const) {
    insert(db, 'products', { id, name: '세트', slug, category: 'meal_voucher', is_active: 1, seller_id: seller, restaurant_name: '같은 이름' })
    insert(db, 'product_supply_meta', { product_id: id, key: 'kakao_place_url', value: url })
  }
})
const store = (status: string) => {
  insert(db, 'sellers', { id: 34, name: '같은 이름', business_name: '같은 이름', status, is_active: 1 })
  insert(db, 'seller_meta', { seller_id: 34, key: 'kakao_place_url', value: URL_A })
}
const live = () => q<{ id: number }>(db, 'SELECT id FROM products WHERE is_active = 1 ORDER BY id').map((r) => r.id)

describe('① 등록하면 예시가 내려간다', () => {
  it.each(['approved', 'pending'])('%s 매장: 같은 카카오 가게의 예시만 내린다(이름만 같은 가게 · 진짜 이용권 · 주소 없는 예시는 그대로)', async (st) => {
    store(st)
    expect(await retireDemosOfRegisteredStores(d1(db) as never)).toEqual({ retired: 1 })
    expect(live()).toEqual([2, 3, 4])
    expect(q<{ value: string }>(db, "SELECT value FROM product_supply_meta WHERE key = 'demo_retired'")).toEqual([{ value: 'registered:34' }])
    expect(await retireDemosOfRegisteredStores(d1(db) as never)).toEqual({ retired: 0 })
  })
  it('정지·반려된 매장이면 내리지 않는다', async () => {
    store('suspended')
    expect(await retireDemosOfRegisteredStores(d1(db) as never)).toEqual({ retired: 0 })
  })
  it('내리는 함수 자체가 진짜 이용권과 교환권을 거절한다', async () => {
    insert(db, 'products', { id: 5, name: '커피', slug: 'kt-1', category: 'gifticon', is_active: 1, seller_id: null })
    for (const id of [3, 5]) expect(await retireDemo(d1(db) as never, id, 'x')).toBe(false)
    expect(live()).toEqual([1, 2, 3, 4, 5])
  })
  it('매시간 돈다', () => {
    expect(readCode('src/worker/scheduled.ts')).toMatch(/slotCron\('25 \* \* \* \*'\)\('demo-retire'/)
  })
})

describe('② 사장님 길', () => {
  const row = (p: { name?: string | null; address?: string | null }) => render(<MemoryRouter><OwnerOfThisStoreRow {...p} /></MemoryRouter>)
  it('동네를 붙인 가게 이름으로 등록 화면을 연다', () => {
    row({ name: '아르블룸 레스토랑', address: '전북특별자치도 전주시 덕진구 기린대로 400-3' })
    expect(screen.getByRole('link').getAttribute('href')).toBe(`/store/new?q=${encodeURIComponent('전북특별자치도 전주시 아르블룸 레스토랑')}`)
    expect(storeNewSearchPath('가게', null)).toBe(`/store/new?q=${encodeURIComponent('가게')}`)
  })
  it('이미 매장이 있거나 가게 이름을 모르면 안 그린다', () => {
    expect(row({ name: '' }).container.innerHTML).toBe('')
    localStorage.setItem('seller_token', 'x')
    expect(row({ name: '가게' }).container.innerHTML).toBe('')
  })
  it('갈 가게 페이지가 없으면 [가게 보기] 를 그리지 않는다', () => {
    expect(readCode('src/pages/GroupBuyDetailPage.tsx')).toMatch(/<StoreLocation onProfile=\{detail\.seller_handle \|\| detail\.seller_username \|\| detail\.seller_id \? goStore : undefined/)
    const map = (go?: () => void) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><StoreLocation name="가게" address="전주시" map={null} onProfile={go} /></MemoryRouter></QueryClientProvider>).container.textContent
    expect(map()).not.toContain('가게 보기')
    expect(map(() => {})).toContain('가게 보기')
  })
  it('등록 화면은 받은 이름으로 바로 찾는다', async () => {
    const f = vi.fn(async () => ({ json: async () => ({ data: { documents: [{ id: '1', place_name: '아르블룸 레스토랑', road_address_name: '전주' }] } }) }))
    vi.stubGlobal('fetch', f)
    render(<MemoryRouter><StoreFindStep onPick={() => {}} hasAgency={false} initialQuery="전주시 아르블룸 레스토랑" /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('아르블룸 레스토랑')).toBeTruthy())
    expect(String((f.mock.calls as unknown[][])[0][0])).toContain(encodeURIComponent('전주시 아르블룸 레스토랑'))
    vi.unstubAllGlobals()
  })
  it('상세는 아직 파는 사람이 없는 이용권에만 이 줄을 그리고, 등록 화면은 어제 고르다 만 가게보다 이 이름을 먼저 본다', () => {
    expect(readCode('src/pages/GroupBuyDetailPage.tsx')).toMatch(/\{openAlert \? <OwnerOfThisStoreRow [^>]*\/> : <SellThisCard/)
    expect(readCode('src/pages/StoreClaimPage.tsx')).toMatch(/draft\?\.place && !askedStore \? 'confirm' : 'find'/)
  })
})
