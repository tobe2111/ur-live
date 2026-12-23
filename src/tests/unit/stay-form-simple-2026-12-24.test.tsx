// @vitest-environment jsdom
/**
 * 🏨 숙소 등록 칸 — 치지 않고 누른다 (2026-12-24)
 *   종전: 인원·객실 수를 숫자로 쳐서 최대가 기준보다 작아질 수 있었고, 요금에 쉼표를 치면 0 이 됐고,
 *   시설 목록을 못 불러오면 칸이 통째로 사라졌다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'

const q = vi.fn()
vi.mock('@/hooks/queries/useApiQuery', () => ({ useApiQuery: () => q() }))
import StayRoomsFields from '@/pages/seller-meal-voucher/StayRoomsFields'
import { emptyRoom } from '@/pages/seller-meal-voucher/booking-mode'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let form: any
function Host() {
  const [f, setF] = useState(() => ({ stay_rooms: [emptyRoom()], stay_property_type: 'pension', stay_check_in: '15:00', stay_check_out: '11:00', stay_sale_mode: 'voucher', stay_validity_days: 90, stay_use_note: '', stay_amenities: [] as string[], stay_room_amenities: [] as string[] }))
  form = f
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return <StayRoomsFields form={f as any} update={(k, v) => setF((p) => ({ ...p, [k]: v }))} />
}

describe('숙소 등록 칸', () => {
  beforeEach(() => { q.mockReset(); q.mockReturnValue({ data: [{ code: 'wifi', label_ko: '와이파이', category: 'property' }], isError: false, refetch: vi.fn() }) })

  it('🔴 기준 인원을 올리면 최대도 같이 오르고, 최대는 기준 아래로 못 내린다', () => {
    render(<Host />)
    fireEvent.click(screen.getByLabelText('기준 인원 늘리기'))
    expect(form.stay_rooms[0]).toMatchObject({ base_guests: 3, max_guests: 3 })
    expect((screen.getByLabelText('최대 인원 줄이기') as HTMLButtonElement).disabled).toBe(true)
  })
  it('🔴 요금에 쉼표를 쳐도 그 값이고, 주말은 따로 적기 전까지 평일을 따라간다', () => {
    render(<Host />)
    const day = screen.getByLabelText(/평일 1박/) as HTMLInputElement
    fireEvent.change(day, { target: { value: '120,000' } })
    expect(form.stay_rooms[0]).toMatchObject({ price_weekday: 120000, price_weekend: 120000 })
    expect(day.value).toBe('120,000')
    fireEvent.change(screen.getByLabelText(/주말 1박/), { target: { value: '150000' } })
    fireEvent.change(day, { target: { value: '110000' } })
    expect(form.stay_rooms[0]).toMatchObject({ price_weekday: 110000, price_weekend: 150000 })
    expect(form.price).toBe(110000)
  })
  it('시설은 눌러서 고르고, 못 불러오면 다시 부를 수 있다', () => {
    const { unmount } = render(<Host />)
    fireEvent.click(screen.getByRole('button', { name: '와이파이' }))
    expect(form.stay_amenities).toEqual(['wifi'])
    unmount()
    const refetch = vi.fn(); q.mockReturnValue({ data: undefined, isError: true, refetch })
    render(<Host />)
    fireEvent.click(screen.getByRole('button', { name: /다시 부르기/ }))
    expect(refetch).toHaveBeenCalled()
  })
})
