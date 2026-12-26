/**
 * 🧭 손님 마이 · 유어샵 관리 — 겹치는 줄 합치기 (2026-12-26 대표 *"합칠 수 있는건 최대한 합쳐줘. 페이지랑 버튼 수가 많은게 중요한 건 절대 아니야"*)
 *
 * ① 제목 탭: 지금 화면이 h1 · 형제는 링크 · 건너왔을 때만 움직인다
 * ② 교환권은 이용권 제목 줄에 없다(2026-08-31 대표) · 마이의 교환권 줄은 가져 본 사람에게만
 * ③ 유어샵 관리: 담기·정리가 한 줄이고 더 담는 길이 그 안에 있다
 * ⚠️ 못 보는 것: 실제 자리·밀림(그려서 · 라이브에서 잰다).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import TitleTabs from '@/components/ui/title-tabs'
import { LIKED_TABS, WALLET_TABS, titleTabsOf, walletTabOf } from '@/shared/title-tabs'
import ShoppingGroup from '@/pages/user-profile/ShoppingGroup'
import { readCode } from '../helpers/source-text'

beforeEach(() => localStorage.clear())
const Where = () => <i data-testid="at">{useLocation().pathname}</i>
const app = (at: string) => render(
  <MemoryRouter initialEntries={['/user/profile', at]}>
    <Where />
    <Routes>{WALLET_TABS.map((x) => <Route key={x.path} path={x.path} element={<TitleTabs tabs={WALLET_TABS} current={x.path} />} />)}</Routes>
  </MemoryRouter>)

describe('① 제목 탭', () => {
  it('지금 화면은 h1, 형제는 링크다 — 누르면 그 화면으로 가고 그때만 움직인다', () => {
    app('/my-vouchers')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('내 이용권')
    expect(screen.getByRole('heading', { level: 1 }).className).not.toContain('ur-ttab-in')
    fireEvent.click(screen.getByRole('link', { name: '숙소 예약' }))
    expect(screen.getByTestId('at').textContent).toBe('/my-stays')
    const h = screen.getByRole('heading', { level: 1 })
    expect(h.textContent).toBe('숙소 예약'); expect(h.className).toContain('ur-ttab-in')
    expect(h.style.getPropertyValue('--ur-ttab-x')).toBe('-10px')
  })
  it('뒤로 가기가 탭을 되짚지 않는다(주소를 바꿔 끼운다)', () => {
    expect(readCode('src/components/ui/title-tabs.tsx')).toMatch(/<Link [^>]*\breplace\b/)
  })
  it('머리줄에 h1 이 따로 있는 화면에서는 h1 을 또 만들지 않는다', () => {
    render(<MemoryRouter><TitleTabs tabs={LIKED_TABS} current="/wishlist" heading={false} /></MemoryRouter>)
    expect(screen.queryByRole('heading')).toBeNull()
    for (const f of ['WishlistPage', 'MyFollowsPage']) expect(readCode(`src/pages/${f}.tsx`), f).toMatch(/<TitleTabs tabs=\{LIKED_TABS\} current="[^"]+" heading=\{false\} \/>/)
  })
  it('형제 화면 코드의 이름이 App 에 등록돼 있다 — 없으면 누를 때마다 전체 로딩이 뜬다', () => {
    const appSrc = readCode('src/App.tsx')
    for (const x of [...WALLET_TABS, ...LIKED_TABS]) expect(appSrc, x.route).toContain(`registerRoutePreload('${x.route}'`)
  })
  it('주소 판정 — 끝 슬래시는 같은 화면이고 다른 화면은 아니다', () => {
    expect(walletTabOf('/my-stays/')?.label).toBe('숙소 예약'); expect(walletTabOf('/stays')).toBeNull()
    expect(titleTabsOf('/my/follows')).toBe(LIKED_TABS); expect(titleTabsOf('/my-orders')).toBeNull()
  })
  it('숙소 예약에서도 하단 내 이용권 탭이 켜진다', () => {
    expect(readCode('src/components/main/BottomNav.tsx')).toContain("if (path === '/my-vouchers' && /^\\/my-(vouchers|stays)/.test(cur)) return true")
  })
})

describe('② 교환권은 따로', () => {
  it('제목 탭에 교환권이 없다', () => expect(WALLET_TABS.map((x) => x.path)).not.toContain('/my-gifticons'))
  it('교환권 줄은 가져 본 사람에게만 선다 — 다 쓴 사람도 기록을 보러 갈 수 있다', () => {
    const at = (c: object) => { const r = render(<MemoryRouter><ShoppingGroup counts={c as never} /></MemoryRouter>); const has = !!screen.queryByText('내 교환권'); r.unmount(); return has }
    expect(at({ voucher: 1, gifticon: 0, gifticonAny: false, wish: 0, coupon: 0 })).toBe(false)
    expect(at({ voucher: 1, gifticon: 0, gifticonAny: true, wish: 0, coupon: 0 })).toBe(true)
    expect(readCode('src/pages/user-profile/useMyCounts.ts')).toContain('gifticonAny: (vouchers ?? []).some(isGifticonVoucher)')
  })
})

describe('③ 유어샵 관리', () => {
  const page = readCode('src/pages/UShopManagePage.tsx')
  it('담은 게 있으면 목록이 열리고, 없으면 담으러 간다 — 줄은 하나다', () => {
    expect(page).toMatch(/\{pins\.length > 0\s*\? <ListRow [^\n]*onClick=\{\(\) => setReorder\(true\)\} \/>\s*: <ListRow [^\n]*to="\/u\/me\/add" \/>\}/)
  })
  it('목록 안에 더 담는 버튼이 있다', () => expect(page).toContain("onClick={() => navigate('/u/me/add')}"))
  it('찜 개수는 요약 한 곳이 말하고, 단골 가게에서도 마이 탭이 켜진다', () => {
    expect(readCode('src/pages/WishlistPage.tsx')).not.toContain('wishlist.subtitleCount')
    expect(readCode('src/components/main/BottomNav.tsx')).toMatch(/\|wishlist\|my\\\/follows\|/)
  })
  it("'핀' 은 화면에 안 나온다 — 우리만 아는 말이다", () => {
    expect(readCode('src/pages/curator-page/PinManageList.tsx')).not.toMatch(/'[^']*핀[^']*'/)
  })
})
