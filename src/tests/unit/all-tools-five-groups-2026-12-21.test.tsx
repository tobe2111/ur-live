/**
 * 🧰 2026-12-21 대표 "화면 전체 더 쉽게" 5번 — 전체 도구 첫 목록은 다섯 묶음, 나머지는 검색으로.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { ChevronRight } from 'lucide-react'

vi.mock('@/components/seller-layout/useSellerNavModel', () => ({
  useSellerNavModel: () => ({
    commandItems: [
      { path: '/seller', label: '대시보드', icon: ChevronRight, group: '' },
      { path: '/seller/orders', label: '주문 관리', icon: ChevronRight, group: '판매' },
      { path: '/seller/scan', label: '이용권 관리 · 사용처리', icon: ChevronRight, group: '이용권 관리' },
      { path: '/seller/settlements', label: '딜 정산', icon: ChevronRight, group: '판매' },
      { path: '/seller/followers', label: '파트너 · 팔로워', icon: ChevronRight, group: '파트너' },
      { path: '/seller/2fa', label: '2단계 인증', icon: ChevronRight, group: '주문·고객' },
    ],
  }),
}))
vi.mock('@/pages/user-profile/seller-section/SellerSupportContact', () => ({ default: () => null }))

import AllToolsSheet from '@/pages/user-profile/seller-section/AllToolsSheet'
import { ALL_TOOLS_GROUPS } from '@/pages/user-profile/seller-section/all-tools-groups'

afterEach(() => cleanup())

describe('전체 도구 다섯 묶음 (2026-12-21)', () => {
  it('묶음은 다섯 — 주문·이용권·정산·가게·홍보·도움말', () => {
    expect(ALL_TOOLS_GROUPS.map((g) => g.title)).toEqual(['주문', '이용권', '정산', '가게', '홍보·도움말'])
  })
  it('첫 화면엔 묶음에 든 것만 — 대시보드·팔로워·광고 슬롯은 없다, 탭 형제는 짧은 이름', () => {
    render(<AllToolsSheet storeName="가게" onPick={() => {}} onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: /^사용처리/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^대시보드/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /팔로워/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /광고 슬롯/ })).toBeNull()
  })
  it('검색하면 목록에 없던 도구도 나온다(대시보드는 빼고)', () => {
    render(<AllToolsSheet storeName="가게" onPick={() => {}} onClose={() => {}} />)
    fireEvent.change(screen.getByLabelText('도구 찾기'), { target: { value: '2단계' } })
    expect(screen.queryByRole('button', { name: /2단계 인증/ })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('도구 찾기'), { target: { value: '대시' } })
    expect(screen.queryByRole('button', { name: /^대시보드/ })).toBeNull()
  })
})
