/**
 * 📱 주문 취소 · 반품 · 숙소 후기 창 (2026-12-24)
 * 작은 폰에서 확정 버튼이 화면 밖에 있어 취소도 반품도 못 하던 것, 고르면 언제나 실패하던 '부분 취소'.
 * ⚠️ 못 막는 것: 실제 화면 높이 안에 들어오는지는 그려 봐야 안다(여기는 "버튼이 굴러가는 칸 밖에 있다" 까지).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { renderHook } from '@testing-library/react'

const post = vi.hoisted(() => vi.fn(async () => ({ data: { success: true } })))
vi.mock('@/lib/api', () => ({ default: { post, get: vi.fn(async () => ({ data: {} })) } }))

import CancelOrderModal from '@/pages/my-orders/CancelOrderModal'
import ReturnRequestModal from '@/pages/my-orders/ReturnRequestModal'
import StayReviewSheet from '@/pages/my-stays/StayReviewSheet'
import { canCancelOrderNow } from '@/shared/order-cancel-window'
import { readCode } from '@/tests/helpers/source-text'
import { useBackButton } from '@/hooks/useBackButton'
import type { MyBooking } from '@/hooks/queries/useMyStays'

const noop = () => {}
const target = { orderId: 1, name: '감자탕 2인', amount: 35600, isProduct: false, manyVouchers: false }
const cancel = (o = {}, p = {}) => render(<MemoryRouter><CancelOrderModal target={{ ...target, ...o }} reason="" onReasonChange={noop} processing={false} onClose={noop} onConfirm={noop} {...p} /></MemoryRouter>)
/** 버튼이 굴러가는 칸 안에 있으면 긴 내용이 버튼을 화면 밖으로 민다. */
const pinned = (b: HTMLElement) => !b.closest('.overflow-y-auto') && !!b.closest('[data-sheet-action]')

beforeEach(() => { post.mockClear() })

describe('주문 취소', () => {
  it('확정 버튼은 굴러가는 칸 밖(바닥)에 있고, 이유를 안 골라도 눌린다', () => {
    const onConfirm = vi.fn(); cancel({}, { onConfirm })
    const b = screen.getByRole('button', { name: '취소하고 환불받기' })
    expect(pinned(b)).toBe(true)
    fireEvent.click(b); expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('35,600원')
  })
  it("언제나 실패하던 '부분 취소' 가 없다 · 여러 장이면 한 장 취소하는 곳을 알려 준다", () => {
    cancel({ manyVouchers: true })
    expect(screen.queryByText('부분 취소')).toBeNull()
    expect(document.querySelector('input')).toBeNull()
    expect(screen.getByText('한 장만 취소하려면 내 이용권에서').closest('a')?.getAttribute('href')).toBe('/my-vouchers')
  })
  it('결제 전이면 환불을 말하지 않고, 이용권에 배송 이유를 묻지 않는다', () => {
    cancel({ amount: 0 })
    expect(screen.getByRole('button', { name: '주문 취소하기' })).toBeTruthy()
    expect(document.body.textContent).not.toContain('돌려드려요')
    expect(screen.queryByText('배송이 늦어요')).toBeNull()
  })
})

describe('취소 버튼을 보여 주는 때', () => {
  const now = Date.parse('2026-12-24T00:00:00Z')
  const at = (d: number) => new Date(now - d * 86400000).toISOString().slice(0, 19).replace('T', ' ')
  it('이용권은 산 지 7일까지, 배송 상품과 결제 전 주문은 날짜를 안 본다', () => {
    expect(canCancelOrderNow({ status: 'PAID', created_at: at(6) }, false, now)).toBe(true)
    expect(canCancelOrderNow({ status: 'PAID', created_at: at(8) }, false, now)).toBe(false)
    expect(canCancelOrderNow({ status: 'PAID', created_at: at(8) }, true, now)).toBe(true)
    expect(canCancelOrderNow({ status: 'PENDING', created_at: at(8) }, false, now)).toBe(true)
    expect(canCancelOrderNow({ status: 'SHIPPING', created_at: at(1) }, true, now)).toBe(false)
  })
})

describe('반품 · 교환', () => {
  it('이유를 고르면 신청되고, 교환이면 교환으로 간다', async () => {
    const done = vi.fn()
    render(<ReturnRequestModal orderId={7} orderNumber="UR7" onClose={noop} onSubmitted={done} />)
    const b = screen.getByRole('button', { name: '반품 신청' }) as HTMLButtonElement
    expect(pinned(b)).toBe(true); expect(b.disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: '새 상품으로 교환' })); fireEvent.click(screen.getByText('설명과 달라요'))
    fireEvent.click(screen.getByRole('button', { name: '교환 신청' }))
    await waitFor(() => expect(done).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/api/returns/request', { order_id: 7, reason: '상품 정보 불일치', request_type: 'exchange', exchange_option: '' })
  })
})

describe('숙소 후기', () => {
  it('별 하나만 골라도 남길 수 있다', async () => {
    const done = vi.fn()
    render(<StayReviewSheet booking={{ id: 3, product_name: '펜션' } as MyBooking} token="" onClose={noop} onSubmitted={done} />)
    expect((screen.getByRole('button', { name: '별점을 골라 주세요' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('전체 별점 4점'))
    const b = screen.getByRole('button', { name: '리뷰 남기기' }); expect(pinned(b)).toBe(true)
    fireEvent.click(b); await waitFor(() => expect(done).toHaveBeenCalled())
    expect((post.mock.calls[0] as unknown[])[1]).toMatchObject({ rating_overall: 4, comment: '' })
  })
})

describe('창을 닫을 때 뒤로가기 칸', () => {
  it('창 안 링크로 떠나는 중이면 그 이동을 되돌리지 않는다', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(noop)
    const a = renderHook(() => useBackButton(true, noop, true)); a.unmount()
    expect(back).toHaveBeenCalledTimes(1)
    const b = renderHook(() => useBackButton(true, noop, true)); window.history.replaceState({ idx: 1 }, '', '/my-stays'); b.unmount()
    expect(back).toHaveBeenCalledTimes(1)
    back.mockRestore()
  })
})

describe('취소를 묻는 창', () => {
  it.each(['src/pages/MyStaysPage.tsx', 'src/pages/MyAppointmentsPage.tsx', 'src/pages/life/LifeRequestDetailPage.tsx'])("%s — '취소' 와 '예약 취소' 를 나란히 두지 않는다", (f) => {
    const s = readCode(f)
    const asks = (s.match(/confirmText: '(예약 취소|취소하기)'/g) || []).length
    expect(asks).toBeGreaterThan(0)
    expect((s.match(/cancelText: '돌아가기'/g) || []).length).toBe(asks)
  })
})
