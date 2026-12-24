/**
 * 🎬 사장님·에이전시가 헷갈리던 네 곳 (2026-12-23 대표 *"응 네 곳 다 실제 화면으로 만들어줘"*)
 *   ① 시작하기 3단계 — 카드 동작. 판정(SQL)은 `store-start-step-2026-12-23.test.ts`
 *   ② 정산 — 돈이 지나가는 길은 서버 금액이 있는 곳까지만 채운다
 *   ③ 에이전시 수익 막대 — 시험은 `agency-money-explainer-2026-12-13`
 *   ④ 역할 나누기 — 처음 한 번 열리고, 확인하면 다시 안 뜬다
 * 못 보는 것: 움직임의 느낌 · 실제 폰의 공유 창.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, fireEvent, cleanup, renderHook } from '@testing-library/react'
import StartSteps from '@/pages/user-profile/seller-section/StartSteps'
import { useStartStep } from '@/pages/user-profile/seller-section/start-step-slot'
import MoneyPath, { moneyReach } from '@/pages/user-profile/seller-section/MoneyPath'
import AgencyStorePlate from '@/pages/agency-console/AgencyStorePlate'
import type { StoreSummaryRow } from '@/pages/user-profile/useMyStores'
import type { StoreRow } from '@/pages/agency-console/agency-stores-model'
import { stripComments } from '../helpers/source-text'

vi.mock('@/hooks/useToast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const code = (p: string) => stripComments(readFileSync(p, 'utf-8'))
beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('① 시작하기 카드', () => {
  const props = { shopPath: '/s/a', storeName: '가게', busy: false }
  it('버튼은 지금 단계의 일을 한다', () => {
    const onCreate = vi.fn(); const onScan = vi.fn()
    const { rerender } = render(<StartSteps step={1} {...props} onCreate={onCreate} onScan={onScan} />)
    fireEvent.click(screen.getByRole('button', { name: '이용권 올리기' })); expect(onCreate).toHaveBeenCalledTimes(1)
    rerender(<StartSteps step={3} {...props} onCreate={onCreate} onScan={onScan} />)
    fireEvent.click(screen.getByRole('button', { name: '손님 QR 찍기' })); expect(onScan).toHaveBeenCalledTimes(1)
  })
  it('다른 단계는 미리 보기만 — 아직 못 하는 일에 누를 버튼을 두지 않는다', () => {
    render(<StartSteps step={1} {...props} onCreate={vi.fn()} onScan={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '찍기' }))
    expect(screen.queryByRole('button', { name: '손님 QR 찍기' })).toBeNull()
    expect(screen.getByText('손님이 사면 여기서 찍어요')).toBeTruthy()
  })
  it('가게를 모르는 동안엔 지난번 단계, 알게 되면 서버 값. 생활 업체엔 안 뜬다', () => {
    const row = (o: Partial<StoreSummaryRow>) => ({ seller_id: 1, start_step: 2, ...o }) as StoreSummaryRow
    expect(renderHook(() => useStartStep(null)).result.current).toBeNull()
    expect(renderHook(() => useStartStep(row({}))).result.current).toBe(2)
    expect(renderHook(() => useStartStep(null)).result.current).toBe(2)
    expect(renderHook(() => useStartStep(row({ life_credits: 0 }))).result.current).toBeNull()
    expect(renderHook(() => useStartStep(null)).result.current).toBeNull()
  })
  it('카드는 필요한 가게에서만 받는다 — 마이 첫 화면에 싣지 않는다', () => {
    expect(code('src/pages/user-profile/seller-section/start-step-slot.tsx')).toContain("lazy(() => import('./StartSteps'))")
    expect(code('src/pages/user-profile/SellerSection.tsx')).not.toMatch(/from '\.\/seller-section\/StartSteps'/)
  })
  it('판 적이 없을 때만 매출·주문·정산 줄을 접는다 — 3단계(팔림)부터는 다 보인다', () => {
    expect(code('src/pages/user-profile/SellerSection.tsx')).toMatch(/const early = startStep === 1 \|\| startStep === 2\s/)
  })
})

describe('② 돈이 지나가는 길', () => {
  it('돈이 와 있는 가장 먼 칸까지', () => {
    expect(moneyReach({ held: 0, nextRun: 0, scheduled: 0 })).toBe(0)
    expect(moneyReach({ held: 5, nextRun: 0, scheduled: 0 })).toBe(2)
    expect(moneyReach({ held: 5, nextRun: 5, scheduled: 0 })).toBe(3)
    expect(moneyReach({ held: 0, nextRun: 0, scheduled: 5 })).toBe(4)
  })
  it('돈이 없으면 채운 칸이 없다', () => {
    const { container } = render(<MoneyPath reach={0} />)
    expect(container.querySelectorAll('li .bg-brand')).toHaveLength(0)
  })
  it('못 지킬 날짜를 말하지 않는다 — 1만 원 미만 · 계좌 없음', () => {
    const s = code('src/pages/user-profile/seller-section/PayoutSheet.tsx')
    expect(s).toContain('nextRun >= DEFAULT_PAYOUT_MIN_KRW || isLastThursdayOfMonth(nextRunDate)')
    expect(s).toContain("hasBank === false ? '계좌를 넣으면 들어와요'")
  })
})

describe('④ 역할 나누기', () => {
  const row = { linkId: 1, sellerId: 401, status: 'active', name: '가게', storeStatus: 'approved', requestedAt: '', acceptedAt: '', today: { todayRevenue: 0, todayOrders: 0, pending: 0, activeProducts: 0 } } as StoreRow
  it('처음엔 열려 있고, 확인하면 다음에도 닫혀 있다', () => {
    render(<AgencyStorePlate store={row} staffId={7} onOpenSales={() => {}} />)
    fireEvent.click(screen.getByText('확인했어요'))
    cleanup(); render(<AgencyStorePlate store={row} staffId={7} onOpenSales={() => {}} />)
    expect(screen.queryByTestId('agency-role-map')).toBeNull()
  })
  it('사장님 일로 적은 것은 실제로 에이전시 판에 없다(소개비는 우리 일)', () => {
    // 2026-12-25 — 목록은 사장님 초대 화면과 함께 쓰는 한 곳(`shared/agency-store-invite`)에 있다.
    expect(code('src/shared/agency-store-invite.ts')).toMatch(/OWNER_DOES = \['손님 QR 찍기', '주문과 환불', '정산 계좌'\]/)
    expect(code('src/pages/agency-console/AgencyRoleMap.tsx')).toMatch(/OWNER_DOES\.map/)
  })
})

describe('움직임 — 네 부품 모두 동작 줄이기를 지킨다', () => {
  it.each(['src/pages/user-profile/seller-section/start-step-pictures.tsx', 'src/pages/user-profile/seller-section/MoneyPath.tsx', 'src/pages/agency-console/MoneySplit.tsx', 'src/pages/agency-console/AgencyRoleMap.tsx'])('%s', (f) => {
    const css = readFileSync(f, 'utf-8').match(/injectMotionCss\('[\w-]+', `([^`]*)`\)/)?.[1] ?? ''
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).not.toMatch(/infinite/)
  })
})
