/**
 * 🧹 2026-12-22 대표 "응 모두 고쳐서 배포하고 매장 질문지도 만들어줘" (라이브 점검에서 찾은 것).
 *   ① 찜 하트는 부르는 쪽이 정한 자리에 선다  ② 숙소 목록은 실제 예약되는 숙소가 맨 앞
 *   ③ 가게가 비어도 담은 이용권은 보인다  ④ 입점하러 온 사장님은 로그인 화면에서 그 말을 본다
 *   ⑤ 숙소 상세의 '팔기' 는 객실·이용 안내 아래
 *   ⚠️ 못 보는 것: 실제 픽셀 위치(라이브 캡처로 본다).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { d1, insert, makeCtx, openLiveSchema, SECRET, type Raw } from '../helpers/live-d1'
import { curatorRoutes } from '@/worker/routes/curator.routes'
import { staysPublicRoutes } from '@/features/group-buy/api/stays-public.routes'
import WishlistHeart from '@/components/deal/WishlistHeart'
import EmptyUrShop from '@/pages/curator-page/EmptyUrShop'
import { STAYS_LIST, buildStayCurations, type StaySearchItem } from '@/shared/stays-list'
import { LOGIN_COPY, isStoreLogin } from '@/shared/login-page'
import { loginFirstScreenBody } from '@/worker/utils/login-first-screen'

vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } })
let db: Raw
beforeEach(() => { db = openLiveSchema(); insert(db, 'users', { id: 3, name: '정', handle: 'jungwon', email: 'a@test' }) })
afterEach(cleanup)
const env = () => ({ DB: d1(db), JWT_SECRET: SECRET, ENVIRONMENT: 'development' }) as never
const heart = (className: string, variant?: 'plain') => {
  render(<MemoryRouter><WishlistHeart productId={1} className={className} variant={variant} /></MemoryRouter>)
  return screen.getByRole('button').className.split(/\s+/)
}

describe('① 찜 하트', () => {
  it.each([undefined, 'plain'] as const)('자리를 받으면 relative 를 같이 붙이지 않는다 (%s)', (v) => {
    const c = heart('absolute top-2 right-2', v)
    expect(c).toContain('absolute'); expect(c).not.toContain('relative')
  })
  it('자리를 안 받으면 터지는 점의 기준이 되도록 relative', () => { expect(heart('shrink-0')).toContain('relative') })
})

describe('② 숙소 목록', () => {
  const item = (id: number, o: Partial<StaySearchItem> = {}): StaySearchItem => ({ id, name: `n${id}`, price_from: 69000, region_sido: '부산', bookable: 0, ...o })
  it('예약되는 숙소는 한 곳뿐이어도 맨 앞 줄이고 다른 줄에 다시 안 나온다', () => {
    const rows = buildStayCurations([item(1), item(2), item(3), item(9, { bookable: 1 })])
    expect(rows[0].items.map((s) => s.id)).toEqual([9])
    expect(rows.slice(1).flatMap((r) => r.items.map((s) => s.id))).not.toContain(9)
  })
  it('예약되는 숙소가 없으면 그 줄도 없다', () => { expect(buildStayCurations([item(1), item(2), item(3)])[0].key).toBe('under-100k') })
  it('줄의 첫 장과 제목이 같은 선에서 시작한다', () => {
    expect(STAYS_LIST.row).toContain('scroll-px-4'); expect(STAYS_LIST.rowTitle).not.toMatch(/\bpx-1\b/)
  })
  it('검색: 기본은 입점 숙소 먼저, 가격순은 고른 그대로', async () => {
    const add = (id: number, slug: string, seller: number | null, price: number, day: string) => {
      insert(db, 'products', { id, name: slug, slug, seller_id: seller, price, category: 'stay_voucher', is_active: 1, created_at: day })
      insert(db, 'product_stay_info', { product_id: id })
      insert(db, 'product_stay_rooms', { product_id: id, base_price_weekday: price, is_active: 1, max_guests: 4 })
    }
    insert(db, 'sellers', { id: 34, name: '숙소', status: 'approved', is_active: 1 })
    add(1, 'real', 34, 144000, '2026-12-01'); add(2, 'demo-x', null, 69000, '2026-12-20')
    const get = async (q: string) => ((await (await staysPublicRoutes.request(`/stays/search${q}`, {}, env(), makeCtx().ctx)).json()) as { data: { id: number; bookable: number }[] }).data.map((r) => [r.id, r.bookable])
    expect(await get('')).toEqual([[1, 1]]) // 2026-12-23 예시 숙소는 확인할 상대가 없어 목록에서 빠진다
    insert(db, 'product_supply_meta', { product_id: 2, key: 'stay_permit_status', value: 'verified' })
    expect(await get('')).toEqual([[1, 1], [2, 0]])
    expect(await get('?sort=price_asc')).toEqual([[2, 0], [1, 1]])
  })
})

describe('③ 유어샵', () => {
  const load = async () => (await (await curatorRoutes.request('/jungwon', {}, env(), makeCtx().ctx)).json()) as { pins: unknown[]; linked_seller: unknown; linked_seller_products: unknown[] | null }
  const seed = (pin: boolean, ownProduct: boolean) => {
    insert(db, 'sellers', { id: 29, name: '김밥', username: 'kim', status: 'approved', is_active: 1, linked_user_id: 3 })
    insert(db, 'products', { id: 50, name: '소금빵', slug: 'demo-a', price: 100, category: 'meal_voucher', is_active: 1, group_buy_status: 'active' })
    if (pin) insert(db, 'product_pins', { user_id: 3, product_id: 50, position: 0 })
    if (ownProduct) insert(db, 'products', { id: 51, name: '김밥', slug: 'kim-1', price: 100, seller_id: 29, category: 'meal_voucher', is_active: 1, group_buy_status: 'active' })
  }
  it('가게에 파는 것이 없으면 담은 이용권을 보여 준다', async () => {
    seed(true, false); const r = await load()
    expect(r.pins).toHaveLength(1); expect(r.linked_seller).toBeNull()
  })
  it('가게에 파는 것이 있으면 종전대로 가게 화면', async () => {
    seed(true, true); const r = await load()
    expect(r.linked_seller).toBeTruthy(); expect(r.linked_seller_products).toHaveLength(1)
  })
  it('둘 다 비면 가게 화면이고, 손님에게 둘러볼 곳을 준다', async () => {
    seed(false, false); expect((await load()).linked_seller).toBeTruthy()
    render(<MemoryRouter><EmptyUrShop handle="jj" isOwner={false} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: '이용권 둘러보기' }).getAttribute('href')).toBe('/map')
    expect(readFileSync('src/pages/SellerPublicPage.tsx', 'utf8')).toMatch(/!isOwner && Array\.isArray\(productsSeed\) && products\.length === 0 && <EmptyUrShop/)
  })
})

describe('④ 로그인', () => {
  it('입점에서 온 사람만 사장님 문구', () => {
    expect(isStoreLogin('/store/new')).toBe(true); expect(isStoreLogin('/store/new?from=x')).toBe(true)
    for (const p of [null, '', '/', '/store/newer', '/my-vouchers']) expect(isStoreLogin(p), String(p)).toBe(false)
    expect(loginFirstScreenBody('/store/new')).toContain(LOGIN_COPY.heroStore)
    expect(loginFirstScreenBody('/my-vouchers')).toContain(LOGIN_COPY.heroTitle)
    expect(readFileSync('src/pages/LoginPage.tsx', 'utf8')).toContain("isStoreLogin(searchParams.get('returnUrl')) ? t('login.heroStore'")
  })
})

it('⑤ 숙소 상세: 팔기 안내는 객실과 이용 안내 아래', () => {
  const s = readFileSync('src/pages/StayDetailPage.tsx', 'utf8')
  expect(s.indexOf('<SellThisCard')).toBeGreaterThan(s.indexOf('id="stay-sec-rooms"'))
  expect(s.indexOf('<SellThisCard')).toBeGreaterThan(s.indexOf('<StayPolicyInfo'))
})
