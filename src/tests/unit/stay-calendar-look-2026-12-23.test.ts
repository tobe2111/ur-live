/** 🎨 숙소 달력 새 모양 (2026-12-23 대표 "더 세련되게") — 지난 주를 그리지 않되, 날짜는 하나도 잃지 않는다. */
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement } from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import StayDateGuestPicker, { monthMatrix } from '@/pages/stay-detail/StayDateGuestPicker'

describe('숙소 달력 — 지난 주는 빼고 그린다', () => {
  it('오늘이 든 주부터 시작하고 요일 자리는 그대로다', () => {
    const c = monthMatrix(2026, 11, '2026-12-23')
    expect(c[0]).toBe('2026-12-20') // 일요일 칸
    expect(c.indexOf('2026-12-23') % 7).toBe(3) // 수요일 칸
    expect(c[c.length - 1]).toBe('2026-12-31')
  })
  it('다음 달과 월말은 한 날도 빠지지 않는다', () => {
    expect(monthMatrix(2027, 0, '2026-12-23').filter(Boolean)).toHaveLength(31)
    expect(monthMatrix(2026, 11, '2026-12-31')).toContain('2026-12-31')
    expect(monthMatrix(2026, 11, '2026-12-01').filter(Boolean)).toHaveLength(31)
  })
})

describe('숙소 달력 — 지금 무엇을 고르는 중인지 보인다 (대표 "선택할 때 헷갈린달까")', () => {
  afterEach(cleanup)
  const D = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const day = (d: string) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-label')?.startsWith(d))!
  const show = () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} }) as never
    const onApply = vi.fn()
    render(createElement(StayDateGuestPicker, { checkIn: D(1), checkOut: D(2), guests: 2, onApply,
      dayPrices: [3, 4, 5, 6, 7].map((n) => ({ date: D(n), price: 100000, available: n !== 6 })) } as never))
    fireEvent.click(screen.getByText('체크인').closest('button')!)
    return onApply
  }
  it('체크인만 누르면 체크아웃은 칠하지 않고, 고를 때까지 적용할 수 없다', () => {
    const onApply = show()
    fireEvent.click(day(D(3)))
    expect(day(D(3)).getAttribute('aria-label')).toContain('체크인')
    expect(day(D(4)).getAttribute('aria-label')).not.toContain('체크아웃')
    expect(screen.getByText('언제 나가세요?')).toBeTruthy()
    expect((screen.getByText('적용하기') as HTMLButtonElement).disabled).toBe(true)
    expect(day(D(6)).textContent).toContain('퇴실만') // 예약된 밤 앞에서 나가는 건 된다
    fireEvent.click(day(D(5)))
    expect(screen.getByText('2박으로 골랐어요')).toBeTruthy()
    fireEvent.click(screen.getByText('적용하기'))
    expect(onApply).toHaveBeenCalledWith({ checkIn: D(3), checkOut: D(5), guests: 2 })
  })
})
