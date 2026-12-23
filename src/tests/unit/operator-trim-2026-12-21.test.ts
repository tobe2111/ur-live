/**
 * ✂️ 사장님 화면 군더더기 정리 (2026-12-21 대표 *"쓸데없는건 없애고, 필요없는 과정은 빼는데에 있어"*)
 *
 * 로그인 뒤 화면을 미리보기(`scripts/visual-preview.mjs --auth=user --seller-lists --stores`)로 그려 보고 찾은 것:
 * ① 숙소·숙소 예약·상품 시트 머리가 '대시보드'(없어진 화면 이름)로 나왔다 — 색인에 없는 주소가 `/seller` 접두로 떨어졌다
 * ② 숙소 예약 맨 위에 영어 지표 카드 4칸(OCC·ADR·RevPAR) — 응답이 비면 'undefined%' 가 그대로 보였다
 * ③ 정산 안내가 네 문장
 * ④ 마이의 주문 확인 판이 그림자 카드로 화면 왼쪽 끝에 붙어 그려졌다
 * ⑤ 이용권만 있는 매장의 상품 관리가 '등록된 상품이 없습니다'(온라인 상품 0개) 부터 보였다
 *
 * ⚠️ 이 시험이 못 막는 것: 화면이 *보기에* 깔끔한지. 그건 미리보기로 그려서 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { titleForPath } from '@/pages/user-profile/seller-section/ToolPageSheet'

const read = (p: string) => readFileSync(p, 'utf8')
const SHEET = read('src/pages/user-profile/seller-section/ToolPageSheet.tsx')
const BOOKINGS = read('src/pages/SellerStaysBookingsPage.tsx')
const PAYOUT = read('src/pages/user-profile/seller-section/PayoutSheet.tsx')
const PENDING = read('src/pages/user-profile/seller-section/PendingOrders.tsx')
const PRODUCTS = read('src/pages/SellerProductsPage.tsx')

describe('① 시트 머리 — 없어진 대시보드 이름으로 떨어지지 않는다', () => {
  const items = [{ path: '/seller', label: '대시보드' }, { path: '/seller/orders', label: '주문' }]
  it('색인에 없는 셀러 주소는 대시보드 홈 접두로 잡지 않는다', () => {
    expect(titleForPath(items, '/seller/stays')).toBe('판매 도구')
  })
  it('정확히 같은 주소는 그대로', () => expect(titleForPath(items, '/seller/orders')).toBe('주문'))
  it('숙소·숙소 예약·상품은 이름을 갖는다(휴면 숨김으로 메뉴에서 빠져도)', () => {
    expect(SHEET).toContain("{ path: '/seller/stays', label: '숙소' }")
    expect(SHEET).toContain("{ path: '/seller/stays/bookings', label: '숙소 예약' }")
    expect(SHEET).toContain("{ path: '/seller/products', label: '상품' }")
  })
})

describe('② 숙소 예약 — 쉬운 말 한 줄', () => {
  it('영어 지표 이름이 화면에 없다', () => {
    for (const w of ['예약률 (OCC)', '평균 객단가 (ADR)', 'label="RevPAR"', 'KPI 분석 +', 'function KpiCard']) expect(BOOKINGS).not.toContain(w)
  })
  it('숫자가 아닌 값은 그리지 않는다', () => {
    expect(BOOKINGS).toContain('data-testid="stay-kpi-summary"')
    expect(BOOKINGS).toContain('Number.isFinite(kpi.bookings)')
    expect(BOOKINGS).toContain('Number.isFinite(kpi.occupancy_rate)')
  })
})

describe('③ 정산 안내는 두 문장', () => {
  it('같은 사실(매주 목요일 · 1만 원 · 마지막 목요일)만 남긴다', () => {
    expect(PAYOUT).toContain('{STORE_PAYOUT_WHEN}에 자동으로 보내요. 1만 원보다 적으면') // 2026-12-22 문구 SSOT
    expect(PAYOUT).not.toContain('따로 신청하지 않아도 돼요')
  })
})

describe('④ 주문 확인 판 — 평면 · 옆 목록과 같은 여백', () => {
  it('그림자 카드가 아니고 좌우 여백 안에 있다', () => {
    expect(PENDING).not.toContain('shadow-lift')
    expect(PENDING).toContain('<div className="mt-3 px-4 overflow-hidden">')
  })
})

describe('⑤ 상품 관리 — 물건만 (2026-12-23 다시 정리)', () => {
  it('이용권만 파는 가게는 이용권 화면으로 간다', () => {
    expect(PRODUCTS).toContain('myOnline.length === 0 && myVouchers.length > 0) return <Navigate to="/seller/group-buy" replace />')
  })
  it('둘 다 있으면 물건만 줄 세우고 이용권은 그 화면으로 잇는다 — 같은 이용권이 두 목록에 있지 않다', () => {
    expect(PRODUCTS).toContain('const displayList = myOnline')
    expect(PRODUCTS).toMatch(/myVouchers\.length > 0 && \(\s*<Link to="\/seller\/group-buy"/)
  })
})
