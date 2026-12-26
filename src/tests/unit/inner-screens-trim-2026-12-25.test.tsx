/**
 * 🧹 안쪽 화면 정리 (2026-12-25 대표 *"더 개선해줘"*) — 같은 숫자를 두 번 말하지 않고, 비어 있으면 틀도 안 세운다.
 * ⚠️ 못 보는 것: 화면 모양(배포 뒤 눌러 본다).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readCode } from '../helpers/source-text'
import { rowLeave } from '@/lib/row-leave'
import AgencyMoneyPath from '@/pages/agency-console/AgencyMoneyPath'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const P = 'src/pages/'

describe('같은 숫자를 두 번 말하지 않는다', () => {
  it('이용권 관리·주문 맨 위에 매출·정산 숫자가 다시 서지 않는다', () => {
    const v = readCode(P + 'user-profile/my-sales/VoucherManager.tsx')
    expect(v).not.toMatch(/useSellerStats|useSellerWithdrawable|my-vouchers-summary/)
    expect(readCode(P + 'user-profile/my-sales/MyOrdersSheet.tsx')).not.toContain('my-orders-summary')
  })
  it('비어 있으면 탭도 그리지 않는다', () => {
    expect(readCode(P + 'user-profile/my-sales/VoucherManager.tsx')).toMatch(/products\.length \+ deleted\.length > 0 && /)
    expect(readCode(P + 'user-profile/my-sales/MyOrdersSheet.tsx')).toMatch(/orders\.length > 0 && <div/)
    expect(readCode('src/components/mypage/OrdersTab.tsx')).toMatch(/if \(orders\.length === 0 && statusValue === 'all'\) return <EmptyState/)
  })
  it('정산은 받은 돈이 있을 때만 내역 제목을 세운다', () => {
    expect(readCode(P + 'user-profile/seller-section/PayoutSheet.tsx')).toMatch(/data\.payouts\.length > 0 && \(\s*<Fold title="입금 내역"/)
  })
})

describe('에이전시 좌석은 서버가 막는 값을 묻지 않는다', () => {
  it('택배 요약', () => {
    expect(readCode('src/components/seller-layout/useSellerShipsFlag.ts')).toMatch(/if \(!seatId \|\| isAgencySeatToken\(getSellerToken\(\)\)\) return/)
  })
})

describe('에이전시 돈의 길 — 0원은 적지 않는다', () => {
  it('돈이 있는 칸에만 금액', () => {
    render(<MemoryRouter><AgencyMoneyPath balance={{ pending: 0, available: 0, requested: 12000, paid: 0 } as never} payDay="매월 10일" sent={0} /></MemoryRouter>)
    expect(screen.queryByText('0원')).toBeNull()
    expect(screen.getByText('12,000원')).toBeTruthy()
  })
})

describe('🎬 빠지는 줄', () => {
  const row = () => { const el = document.createElement('div'); const cancel = vi.fn(); (el as unknown as { animate: unknown }).animate = vi.fn(() => ({ finished: Promise.resolve(), cancel })); return { el, cancel } }
  it('접히고, 돌려준 함수를 부르면 원래대로 선다(다시 읽기 실패)', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const { el, cancel } = row(); const back = await rowLeave(el)
    expect(el.animate).toHaveBeenCalledTimes(1); expect(cancel).not.toHaveBeenCalled()
    back(); expect(cancel).toHaveBeenCalledTimes(1)
  })
  it('동작 줄이기면 움직이지 않는다 · 없는 줄이어도 안 깨진다', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { el } = row(); (await rowLeave(el))(); expect(el.animate).not.toHaveBeenCalled()
    ;(await rowLeave(null))()
  })
})
