/**
 * 🧹 복잡하던 사장님 화면 2차 (2026-12-23 대표 *"지금 좀 더 복잡한 부분들 해소하고픈데 UI 및 디자인말이야. 모션그래픽은 넣어주면 좋겠고"*)
 *
 * 지키는 것: ① 직원/에이전시를 바꾸면 그림이 같이 바뀐다 ② 인스타 DM 은 연결 전에 그림과 버튼 하나만
 *   ③ 정산은 빈 표를 세우지 않고 마이와 같은 본문을 쓴다 ④ 새 가게 날짜는 사람 말 ⑤ 이용권을 고치면 이용권 목록으로.
 * 못 막는 것: 새로 생기는 군더더기. 화면이 깔끔한지는 그려서 본다.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { readCode } from '../helpers/source-text'
import ReachPicture from '@/pages/seller-operators/ReachPicture'
import ConnectCard from '@/components/seller/instagram-autodm/ConnectCard'
import { openingDay } from '@/shared/new-openings-page'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(() => new Promise(() => {})), post: vi.fn() } }))
afterEach(cleanup)

describe('① 누가 무엇을 하는지 — 그림', () => {
  it('직원과 에이전시의 그림이 다르다', () => {
    const a = render(<ReachPicture who="staff" />).container.innerHTML; cleanup()
    const b = render(<ReachPicture who="agency" />).container.innerHTML
    expect(a).not.toBe(b)
  })
})

describe('② 인스타 DM — 연결 전', () => {
  const base = { connected: false, available: true, enabled: false, enable_block: null } as never
  it('매장 화면은 버튼 하나와 짧은 한마디뿐이다', () => {
    const { container, getAllByRole } = render(<ConnectCard base="/x" returnPath="/seller/instagram-dm" simple status={base} onChange={() => {}} />)
    expect(getAllByRole('button').map((b) => b.textContent)).toEqual(['인스타로 연결'])
    expect(container.textContent!.length).toBeLessThan(50)
  })
  it('연결 전에는 규칙·기록을 그리지 않는다', () => {
    const s = readCode('src/pages/SellerInstagramDmPage.tsx')
    expect(s).toMatch(/status\.data\.connected && \(\s*<>\s*<RulesSection/)
    expect(s).toContain('{!status.data.connected && <AutoDmDemo />}')
  })
})

describe('③ 정산 — 있는 것만', () => {
  it('빈 표 셋이 서지 않는다', () => {
    expect(readCode('src/pages/SellerSettlementsPage.tsx')).toContain('{settlements.length > 0 && <SettlementsTable')
    for (const f of ['RestaurantSettlementsSection', 'SettlementTaxInvoicesSection']) expect(readCode(`src/pages/seller-settlements/${f}.tsx`)).toContain('if (items.length === 0) return null')
  })
})

describe('④ 새 가게 날짜', () => {
  const now = Date.UTC(2026, 11, 23, 9)
  it.each([['20261223', '오늘'], ['20261221', '2일 전'], [null, '새로']])('%s → %s', (ymd, want) => { expect(openingDay(ymd, now)).toBe(want) })
})

describe('⑤ 이용권 고치기', () => {
  it('저장하면 이용권 목록으로, 물건이면 상품 목록으로', () => {
    expect(readCode('src/pages/SellerProductEditPage.tsx')).toContain("navigate(isVoucherCategory(formData.category) ? '/seller/group-buy' : '/seller/products')")
  })
})
