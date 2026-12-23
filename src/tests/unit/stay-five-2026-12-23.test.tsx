// @vitest-environment jsdom
/** 🏨 숙소 다섯 가지 (2026-12-23 대표 "더 개선해줘"): 현장 요금 · 반려견 칸 · 빈 날 제안 · 목록 중복 · 긴 안내. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { onsiteFeeLines, isSelfCheckIn, requestText } from '@/pages/stay-detail/stay-guide'
import { StayOnsiteFee, StayPetField } from '@/pages/stay-detail/StayBookingExtras'
import { FoldText } from '@/pages/stay-detail/StayInfoSections'
import StaysNextOpen, { nearestOpen } from '@/pages/stays/StaysNextOpen'
import StayDateGuestPicker from '@/pages/stay-detail/StayDateGuestPicker'
import StayDatePicker from '@/pages/stay-detail/StayDatePicker'
import { onlyOneShown, stayDateChipLabel, type StaySearchItem } from '@/shared/stays-list'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))
afterEach(cleanup)

const RULES = '[이용 안내]\n· 입실 16:00 / 퇴실 12:00 (비대면 체크인)\n· 추가 요금 (현장 결제): 성인 1인당 20,000원 / 반려견 1마리당 20,000원\n· 전 객실 금연'

describe('① 현장에서 따로 내는 돈', () => {
  it('사장님이 적은 줄을 그대로 보여 주고, 없으면 아무 말도 안 한다', () => {
    expect(onsiteFeeLines(RULES, RULES)).toEqual(['추가 요금 (현장 결제): 성인 1인당 20,000원 / 반려견 1마리당 20,000원'])
    expect(onsiteFeeLines('조용히 지내 주세요', null)).toEqual([])
    const { container } = render(<StayOnsiteFee texts={['금연']} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('② 반려견 칸', () => {
  it('사장님에게 가는 글의 앞에 반려견이 온다', () => {
    expect(requestText(2, ' 푸들 5kg ', '늦은 체크인')).toBe('반려견 2마리: 푸들 5kg / 늦은 체크인')
    expect(requestText(0, '푸들', '')).toBe('')
  })
  it('마릿수를 고르면 견종 칸이 나온다', () => {
    const on = vi.fn()
    const { rerender } = render(<StayPetField pets={0} note="" onChange={on} />)
    expect(screen.queryByLabelText('견종과 몸무게')).toBeNull()
    fireEvent.click(screen.getByText('2마리'))
    expect(on).toHaveBeenCalledWith({ pets: 2, petNote: '' })
    rerender(<StayPetField pets={2} note="" onChange={on} />)
    expect(screen.getByLabelText('견종과 몸무게')).toBeTruthy()
  })
})

describe('③ 고른 날이 찼을 때 가까운 빈 날', () => {
  const day = (date: string, available = true, price = 100) => ({ date, available, price })
  it('고른 박수만큼 이어서 비는 가장 가까운 날', () => {
    const d = [day('2026-12-23'), day('2026-12-24'), day('2026-12-25', false), day('2026-12-26', false), day('2026-12-27'), day('2026-12-28', true, 200)]
    expect(nearestOpen(d, '2026-12-25', 1)).toEqual({ checkIn: '2026-12-24', total: 100 })
    expect(nearestOpen(d, '2026-12-26', 2)).toEqual({ checkIn: '2026-12-27', total: 300 })
    expect(nearestOpen([day('2026-12-25', false)], '2026-12-25', 1)).toBeNull()
  })
  it('날짜를 빼고 다시 찾아 그 날짜가 담긴 링크를 준다', async () => {
    get.mockImplementation(async (u: string) => u.includes('/search')
      ? { data: { data: [{ id: 7, name: '바다집' }] } }
      : { data: { data: { rooms: [{ dates: [{ date: '2026-12-25', available: 0, price: 1 }, { date: '2026-12-27', available: 1, price: 171000 }] }] } } })
    render(<MemoryRouter><StaysNextOpen qs="check_in=2026-12-25&check_out=2026-12-26&guests=2" today="2026-12-23" checkIn="2026-12-25" checkOut="2026-12-26" guests={2} /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('12월 27일(일)부터 1박 가능')).toBeTruthy())
    expect(screen.getByText('바다집').closest('a')?.getAttribute('href')).toBe('/stays/7?check_in=2026-12-27&check_out=2026-12-28&guests=2')
    expect(get.mock.calls[0][0]).not.toContain('check_in')
  })
})

describe('④ 숙소 목록', () => {
  it('한 곳뿐이면 아래에 되풀이하지 않는다', () => {
    const s = (id: number, bookable: number) => ({ id, name: '', bookable }) as StaySearchItem
    expect(onlyOneShown([s(1, 1)])).toBe(true)
    expect(onlyOneShown([s(1, 0)])).toBe(false)
    expect(onlyOneShown([s(1, 1), s(2, 1)])).toBe(false)
  })
  it('날짜 칩은 숙소 상세와 같은 모양으로 말한다', () => { expect(stayDateChipLabel('2026-12-23', '2026-12-25')).toBe('12.23 ~ 12.25, 2박') })
  it('칩을 누르면 달력만 바로 뜨고 닫으면 알린다', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} }) as never
    const onClose = vi.fn()
    render(<StayDateGuestPicker only="date" checkIn="2030-01-01" checkOut="2030-01-02" guests={2} onApply={() => {}} onClose={onClose} />)
    expect(screen.getByText('언제 묵으세요?')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('닫기'))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('📦 상세의 날짜 카드', () => {
  it('카드를 누르면 달력이 도착해 바로 펼쳐진다', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} }) as never
    render(<StayDatePicker checkIn="2030-01-01" checkOut="2030-01-02" guests={2} onApply={() => {}} />)
    fireEvent.click(screen.getByText('체크인').closest('button')!)
    await waitFor(() => expect(screen.getByText('언제 묵으세요?')).toBeTruthy(), { timeout: 4000 })
  })
})

describe('⑤ 이용 안내', () => {
  it('긴 글은 접되 글자는 모두 남아 있고, 짧은 글은 접지 않는다', () => {
    const long = Array.from({ length: 12 }, (_, i) => `규칙 ${i}`).join('\n')
    const { container } = render(<FoldText text={long} name="하우스 룰" />)
    expect(container.textContent).toContain('규칙 11')
    expect(container.querySelector('.line-clamp-6')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('하우스 룰 더 보기'))
    expect(container.querySelector('.line-clamp-6')).toBeNull()
    cleanup(); render(<FoldText text="금연" name="체크인 안내" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
  it('비대면 숙소만 가려낸다', () => {
    expect(isSelfCheckIn(RULES)).toBe(true)
    expect(isSelfCheckIn('비대면 셀프 체크인')).toBe(true)
    expect(isSelfCheckIn('프런트에서 열쇠를 드려요')).toBe(false)
    expect(isSelfCheckIn('비대면 체크인은 불가해요')).toBe(false)
  })
})
