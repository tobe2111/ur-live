// @vitest-environment jsdom
/** 🦦 손님 목록의 빈 화면은 한 조각 · 작은 글자 버튼은 닿는 범위를 넓힌다 (2026-12-25 "계속 개선"). */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ListEmpty } from '@/components/ui/list-empty'
import { stripComments } from '../helpers/source-text'

const code = (p: string) => stripComments(fs.readFileSync(p, 'utf8'))
const PAGES = ['MyAppointmentsPage', 'NotificationsPage', 'WishlistPage', 'MyStaysPage', 'MyFollowsPage', 'MyReviewsPage', 'MyCouponsPage', 'MyDealHistoryPage', 'MyReturnsPage'].map((p) => `src/pages/${p}.tsx`)

it('제목과 다음에 할 일(링크)이 있다', () => {
  render(<MemoryRouter><ListEmpty title="예약이 없어요" desc="설명" cta={{ label: '숙소 둘러보기', to: '/stays' }} /></MemoryRouter>)
  expect(screen.getByRole('heading').textContent).toBe('예약이 없어요')
  expect(screen.getByText('숙소 둘러보기').getAttribute('href')).toBe('/stays')
})
it('목록 화면이 빈 상태를 손으로 다시 그리지 않는다', () => {
  for (const p of [...PAGES, 'src/components/mypage/OrdersTab.tsx', 'src/components/cart/EmptyCart.tsx']) {
    expect(code(p), p).toContain('<ListEmpty')
    expect(code(p), p).not.toMatch(/<Udal mood="(empty|notFound)"/)
  }
})
describe('닿는 범위', () => {
  it('작은 글자 버튼은 tap-reach', () => {
    for (const [p, s] of [['src/shared/login-page.ts', "link: 'tap-reach"], ['src/pages/group-buy/StoreReportLink.tsx', 'tap-reach text-[12px]'], ['src/pages/restaurant-map/SheetFilterBar.tsx', 'tap-reach flex items-center gap-1'], ['src/worker/utils/map-first-screen.ts', "sortBtn: 'tap-reach"]]) expect(code(p), p).toContain(s)
  })
  it('검색어 지우기는 40px 칸(16px 그림만 눌리지 않게)', () => {
    for (const p of ['src/components/search/SearchHeader.tsx', 'src/pages/restaurant-map/MapTopBar.tsx']) expect(code(p), p).toMatch(/지우기'[\s\S]{0,60}absolute[^"]*w-10 h-10/)
  })
})
