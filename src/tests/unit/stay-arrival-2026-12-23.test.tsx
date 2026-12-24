// @vitest-environment jsdom
/** 🗺️ 예약한 손님이 찾아갈 수 있다 (2026-12-23 대표 "계속 개선해줘"). */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import StayArrival, { splitStays } from '@/pages/my-stays/StayArrival'
import MyStaysPage from '@/pages/MyStaysPage'
import type { MyBooking } from '@/hooks/queries/useMyStays'

const state = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock('@/hooks/queries/useMyStays', () => ({ useMyStays: () => ({ data: state.data, isLoading: false, isError: false, refetch: async () => null }) }))
vi.mock('@/components/SEO', () => ({ default: () => null }))
afterEach(cleanup)

const mk = (o: Partial<MyBooking>): MyBooking => ({
  id: 1, product_id: 9, product_name: '바다집', room_id: 1, room_name: '독채', image_url: null, check_in_date: '2027-01-04', check_out_date: '2027-01-05',
  nights: 1, guest_count: 2, total_amount: 144000, status: 'confirmed', check_in_code: null, created_at: '2026-12-23 00:00:00', sale_mode: 'date',
  stay_address: '부산시 영도구 목련길 48', stay_address_detail: '1층', check_in_time: '16:00', check_out_time: '12:00',
  check_in_instructions: '현관 옆 열쇠 상자', house_rules: '· 추가 요금 (현장 결제): 1인당 20,000원', special_request: '반려견 1마리: 푸들 5kg', ...o,
})

describe('확정된 예약', () => {
  it('시간, 주소, 길 찾기, 내 요청, 입실 안내, 현장 요금을 보여 준다', () => {
    const { container } = render(<StayArrival b={mk({})} />)
    for (const t of ['입실 16:00, 퇴실 12:00', '부산시 영도구 목련길 48 1층', '반려견 1마리: 푸들 5kg', '현관 옆 열쇠 상자', '추가 요금 (현장 결제): 1인당 20,000원']) expect(container.textContent).toContain(t)
    expect(screen.getByText('길 찾기').getAttribute('href')).toBe(`https://map.kakao.com/link/search/${encodeURIComponent('부산시 영도구 목련길 48')}`)
  })
  it('숙소가 안 적은 것은 그리지 않고, 확정 전에는 아무것도 안 보인다', () => {
    const { container, rerender } = render(<StayArrival b={mk({ stay_address: null, stay_address_detail: null, special_request: null, check_in_instructions: null, house_rules: null })} />)
    expect(container.textContent).toBe('시간입실 16:00, 퇴실 12:00')
    rerender(<StayArrival b={mk({ status: 'pending' })} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('내 숙소 예약 목록', () => {
  it('다가오는 예약은 가까운 날부터, 끝난 것은 아래로', () => {
    const r = splitStays([mk({ id: 1, check_in_date: '2027-02-01' }), mk({ id: 2, status: 'cancelled' }), mk({ id: 3, check_in_date: '2027-01-01' }), mk({ id: 4, check_in_date: null })])
    expect(r.active.map((b) => b.id)).toEqual([3, 1, 4])
    expect(r.past.map((b) => b.id)).toEqual([2])
  })
  it('결제가 남은 예약은 이어서 결제할 수 있고, 끝난 결제는 한글로 말하고, 쓴 리뷰는 다시 권하지 않는다', () => {
    state.data = [mk({ id: 1, status: 'pending', order_id: 77 }), mk({ id: 2, status: 'expired' }), mk({ id: 3, status: 'checked_out', reviewed: 1 })]
    const { container } = render(<MemoryRouter><MyStaysPage /></MemoryRouter>)
    expect(screen.getByText('결제하기').getAttribute('href')).toBe('/checkout?order_id=77&stay=1')
    expect(screen.getByText('결제 안 함')).toBeTruthy()
    expect(container.textContent).not.toContain('expired')
    expect(screen.getByText('리뷰를 남겼어요')).toBeTruthy()
    expect(screen.queryByText('리뷰 쓰기')).toBeNull()
  })
})

describe('서버', () => {
  const src = readFileSync('src/features/group-buy/api/stays-public.routes.ts', 'utf-8')
  it('상세 주소는 확정된 손님에게만 준다', () => {
    expect(src).toContain("if (!['confirmed', 'checked_in'].includes(String(b.status))) b.stay_address_detail = null")
  })
})
