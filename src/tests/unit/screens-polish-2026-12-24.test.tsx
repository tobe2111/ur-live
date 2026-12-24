/**
 * 🧹 2026-12-24 라이브를 폰·PC 로 돌며 찾은 것들. 화면 자리·모양은 이 시험이 못 본다(라이브 캡처로 본다).
 */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, fireEvent } from '@testing-library/react'
import { loginReason, LOGIN_COPY } from '@/shared/login-page'
import { loginFirstScreenBody } from '@/worker/utils/login-first-screen'
import { nearestOpen, stayNextOpenText } from '@/shared/stay-day-prices'
import { StaySoldOutCard } from '@/pages/stay-detail/StayInfoSections'
import StayHeadCard from '@/pages/stay-detail/StayHeadCard'
import StayBookingPanel from '@/pages/stay-detail/StayBookingPanel'

const read = (p: string) => readFileSync(p, 'utf8')
function walk(d: string): string[] { return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? (n === 'tests' ? [] : walk(p)) : /\.tsx?$/.test(n) ? [p] : [] }) }

describe('투명해지는 색 (유어쇼츠 제목 줄)', () => {
  it('변수 색에 /숫자를 붙이지 않는다: 색 변수가 hex 라 규칙 전체가 버려져 바탕이 투명해진다', () => {
    const bad = walk('src').filter((p) => /(?:bg|text|border)-\[var\(--[\w-]+\)\]\/\d/.test(read(p)))
    expect(bad).toEqual([])
  })
})

describe('숙소가 모두 찬 날', () => {
  const days = [{ date: '2026-12-25', price: 207000, available: false }, { date: '2026-12-26', price: 207000, available: false }, { date: '2026-12-27', price: 171000, available: true }]
  it('가까운 빈 날을 찾아 한 문장으로 말한다', () => {
    const hit = nearestOpen(days, '2026-12-25', 1)
    expect(hit).toEqual({ checkIn: '2026-12-27', total: 171000 })
    expect(stayNextOpenText({ ...hit!, nights: 1 })).toBe('12월 27일(일)부터 1박 가능 · 171,000원~')
  })
  it('폰 카드: 누르면 그 날로, 모르면 종전 안내', () => {
    const go = vi.fn(), pick = vi.fn()
    const { unmount } = render(<StaySoldOutCard onPickDates={pick} nextOpen={{ checkIn: '2026-12-27', total: 171000, nights: 1 }} onNextOpen={go} />)
    fireEvent.click(screen.getByText('12월 27일(일) 보기')); expect(go).toHaveBeenCalledWith('2026-12-27')
    fireEvent.click(screen.getByText('다른 날짜 고르기')); expect(pick).toHaveBeenCalledTimes(1)
    unmount()
    render(<StaySoldOutCard onPickDates={pick} />)
    expect(screen.getAllByText('다른 날짜 고르기')).toHaveLength(1)
    expect(screen.getByText('날짜를 바꾸면 남은 객실을 볼 수 있어요.')).toBeTruthy()
  })
  it('PC 예약 상자도 같은 버튼', () => {
    const go = vi.fn()
    render(<StayBookingPanel modeTabs={null} selector={null} rooms={[]} roomsLoading={false} cartQty={{}} setCartQty={() => {}} guests={2} nights={1} cancellation="" onBook={() => {}}
      nextOpen={{ checkIn: '2026-12-27', total: 171000, nights: 1 }} onNextOpen={go} />)
    fireEvent.click(screen.getByText('12월 27일(일) 보기')); expect(go).toHaveBeenCalledWith('2026-12-27')
  })
  it('인원만 넘친 날은 만실로 말하지 않는다', () => {
    expect(read('src/pages/StayDetailPage.tsx')).toContain('!isVoucherMode && rooms.length > 0 && !rooms.some((r) => r.available)\n')
  })
  it('머리의 가격 자리를 접지 않고 같은 두 줄로 채운다(접으면 아래가 올라온다)', () => {
    const { container } = render(<StayHeadCard stay={{ property_type: 'pension' }} name="숙소" minPrice={null} priceLabel="1박 총액" soldOutNote="12월 27일(일)부터 1박 가능" />)
    const box = container.querySelector('[data-stay-sold-out]')!
    expect(box.className).toBe('mt-3')
    expect([...box.children].map((e) => e.className.match(/text-\[\d+px\]/)![0])).toEqual(['text-[13px]', 'text-[24px]'])
    expect(read('src/pages/StayDetailPage.tsx')).toContain('soldOutNote={soldOut ?')
  })
})

describe('로그인 화면이 이유를 말한다', () => {
  it('온 곳에 맞는 한 줄, 모르는 곳은 기본', () => {
    expect(loginReason('/wishlist')).toBe('로그인하면 찜한 가게를 볼 수 있어요')
    expect(loginReason('/my-orders?tab=1')).toContain('주문 내역')
    expect(loginReason('/stays/3126?pick=1')).toContain('객실')
    for (const p of [null, '', '/', '/wishlisted', '/stays']) expect(loginReason(p), String(p)).toBeNull()
  })
  it('서버 첫 화면도 같은 문장(다르면 문구가 바뀌어 보인다)', () => {
    expect(loginFirstScreenBody('/notifications')).toContain('로그인하면 알림을 볼 수 있어요')
    expect(loginFirstScreenBody('/')).toContain(LOGIN_COPY.heroTitle)
    expect(read('src/pages/LoginPage.tsx')).toContain("loginReason(searchParams.get('returnUrl')) || t('login.heroTitle2'")
  })
})

describe('화면 제목', () => {
  it('블로그·지도에 제목이 있다', () => {
    expect(read('src/pages/BlogListPage.tsx')).toContain('<h1><Link to="/blog"')
    expect(read('src/worker/utils/blog-list-first-screen.ts')).toContain('<h1><a href="/blog"')
    expect(read('src/pages/RestaurantMapPage.tsx')).toContain('<h1 className="sr-only">')
  })
})
