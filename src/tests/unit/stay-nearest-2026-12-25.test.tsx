// @vitest-environment jsdom
/** 🗓️ 고른 날이 모두 찼을 때: 서버가 가까운 빈 날을 찾고, 서버 첫 화면과 앱이 같은 줄을 그린다 (2026-12-25 "계속 개선"). */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { buildStaysFirstScreen } from '@/worker/utils/stays-first-screen'
import fs from 'node:fs'
import { passRowHtml } from '@/worker/utils/pass-row-html'
import StaysNextOpen from '@/pages/stays/StaysNextOpen'
import DetailSectionTabs from '@/pages/group-buy/DetailSectionTabs'
import { staysRowsOf } from '@/shared/stays-early'
import { buildNextOpenRows, STAYS_LIST, type StaySearchItem } from '@/shared/stays-list'

afterEach(cleanup)
const near = { id: 7, name: '바다집', image_url: 'https://media.ur-team.com/a.webp', price_from: 144000, region_sido: '부산시', region_sigungu: '영도구', address: '부산시 영도구', next_check_in: '2026-12-28' } as StaySearchItem
const json = JSON.stringify({ success: true, data: [], nearest: [near] })

describe('첫 화면 = 앱 화면', () => {
  it('응답 읽기: 고른 날 결과가 먼저, 없을 때만 가까운 날', () => {
    expect(staysRowsOf({ success: true, data: [{ id: 1 }], nearest: [near] })).toEqual([{ id: 1 }])
    expect(staysRowsOf(JSON.parse(json))).toEqual([near])
    expect(staysRowsOf({ success: true, data: [] })).toEqual([])
    expect(staysRowsOf({ success: false })).toBeNull()
  })
  it('서버와 앱이 같은 안내·제목·링크를 그린다', () => {
    const html = buildStaysFirstScreen(json, '', '2026-12-26', '2026-12-27')
    const pick = vi.fn()
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} }) as never
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><StaysNextOpen items={[near]} checkIn="2026-12-26" checkOut="2026-12-27" guests={2} onPickDates={pick} /></MemoryRouter></QueryClientProvider>)
    const box = document.createElement('div'); box.innerHTML = html
    for (const root of [box, document.body]) {
      expect(root.querySelector('p')?.className).toBe(STAYS_LIST.full)
      expect(root.querySelector('p')?.textContent).toBe('12월 26일(토)은 예약이 모두 찼어요')
      expect(root.querySelector('h2')?.textContent).toBe('12월 28일(월)부터 1박 예약돼요')
      expect(root.querySelector('section a')?.getAttribute('href')).toBe('/stays/7?check_in=2026-12-28&check_out=2026-12-29&guests=2')
    }
    fireEvent.click(screen.getByText('다른 날짜 고르기'))
    expect(pick).toHaveBeenCalled()
  })
  it('날짜가 다르면 줄도 나뉜다', () => {
    expect(buildNextOpenRows([near, { ...near, id: 8, next_check_in: '2026-12-30' }, { ...near, id: 9 }], 1).map((r) => [r.checkIn, r.items.length])).toEqual([['2026-12-28', 2], ['2026-12-30', 1]])
  })
})

it('목록 줄의 긴 주소는 서버·앱 모두 말줄임 칸 안에 있다(flex 글자는 truncate 가 안 먹어 그냥 잘렸다)', () => {
  const html = passRowHtml({ id: 1, name: '국밥', restaurant_name: '가게', restaurant_address: '제주특별자치도 제주시 연북로 1', price: 1000 } as never, false)
  expect(html).toContain('<span class="truncate">제주특별자치도 제주시 연북로 1</span>')
  expect(fs.readFileSync('src/pages/restaurant-map/RestaurantRow.tsx', 'utf8')).toContain('<span className="truncate">{isFar')
})
it('작은 폰에서 구역 탭 글자가 두 줄로 꺾이지 않는다', () => {
  render(<DetailSectionTabs tabs={[{ id: 'a', label: '객실' }, { id: 'b', label: '이용 안내' }]} />)
  expect(screen.getByText('이용 안내').className).toContain('whitespace-nowrap')
})
