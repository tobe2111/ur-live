// @vitest-environment jsdom
/** 🧹 결제 배송지 (2026-12-24) — 저장한 배송지가 없으면 빈 목록을 거치지 않고 바로 적는다 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/api', () => ({ default: { get: h.get, post: vi.fn() } }))
vi.mock('@/pages/checkout/AddressListModal', () => ({ default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>목록 창</div> : null) }))
vi.mock('@/pages/checkout/NewAddressFormModal', () => ({ default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>적는 창</div> : null) }))
import CheckoutAddressSection from '@/pages/checkout/CheckoutAddressSection'

const show = () => render(<CheckoutAddressSection userId="1" navigateToLogin={() => {}} selectedAddress={null} onAddressSelected={() => {}} />)
beforeEach(() => h.get.mockReset())

describe('결제 배송지', () => {
  it('저장한 곳이 없으면 한 번 눌러 바로 적는다', async () => {
    h.get.mockResolvedValue({ data: { success: true, data: [] } })
    show()
    fireEvent.click(await screen.findByRole('button', { name: '새 배송지 추가' }))
    expect(screen.getByText('적는 창')).toBeTruthy()
    expect(screen.queryByText('목록 창')).toBeNull()
  })
  it('저장한 곳이 있거나 못 불러왔으면 목록을 연다', async () => {
    for (const r of [async () => ({ data: { success: true, data: [{ id: 1, is_default: 0 }] } }), async () => ({ data: { success: false } })]) {
      h.get.mockImplementation(r)
      const { unmount } = show()
      await waitFor(() => expect(h.get).toHaveBeenCalled())
      fireEvent.click(await screen.findByRole('button', { name: '배송지를 선택해주세요' }))
      expect(screen.getByText('목록 창')).toBeTruthy()
      unmount()
    }
  })
})
