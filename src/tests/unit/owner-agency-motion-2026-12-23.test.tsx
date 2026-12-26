/**
 * 🎬 사장님·에이전시가 헷갈리던 네 곳 (2026-12-23 대표 *"응 네 곳 다 실제 화면으로 만들어줘"*)
 *   ① 시작하기 3단계 — 2026-12-26 뺐다. 되살아나지 않는지만 본다
 *   ② 정산 — 돈이 지나가는 길은 서버 금액이 있는 곳까지만 채운다
 *   ③ 에이전시 수익 막대 — 시험은 `agency-money-explainer-2026-12-13`
 *   ④ 역할 나누기 — 콘솔의 상자는 2026-12-26 뺐다
 * 못 보는 것: 움직임의 느낌 · 실제 폰의 공유 창.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, cleanup } from '@testing-library/react'
import MoneyPath, { moneyReach } from '@/pages/user-profile/seller-section/MoneyPath'
import { stripComments } from '../helpers/source-text'

const code = (p: string) => stripComments(readFileSync(p, 'utf-8'))
beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('① 시작하기 카드 · 역할 상자는 없다 (2026-12-26 대표 *"시작하기 이거 필요한가? 없어도 될 것 같지 않아?"*)', () => {
  it('마이와 에이전시 콘솔은 처음 온 사람에게도 원래 화면을 그대로 보여 준다', () => {
    expect(code('src/pages/user-profile/SellerSection.tsx')).not.toMatch(/StartStep|startStep|시작하기/)
    expect(code('src/features/seller/api/seller-operators.routes.ts')).not.toContain('start_step')
    for (const f of ['AgencyStorePlate', 'AgencyStoresPanel']) expect(code(`src/pages/agency-console/${f}.tsx`)).not.toMatch(/RoleMap|roleMap/)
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

describe('④ 역할 나누기 — 사장님 초대 화면이 말한다', () => {
  it('사장님 일로 적은 것', () => {
    expect(code('src/shared/agency-store-invite.ts')).toMatch(/OWNER_DOES = \['손님 QR 찍기', '주문과 환불', '정산 계좌'\]/)
  })
})

describe('움직임 — 부품마다 동작 줄이기를 지킨다', () => {
  it.each(['src/pages/user-profile/seller-section/MoneyPath.tsx', 'src/pages/agency-console/MoneySplit.tsx'])('%s', (f) => {
    const css = readFileSync(f, 'utf-8').match(/injectMotionCss\('[\w-]+', `([^`]*)`\)/)?.[1] ?? ''
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).not.toMatch(/infinite/)
  })
})
