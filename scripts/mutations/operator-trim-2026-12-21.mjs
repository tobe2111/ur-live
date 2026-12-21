/**
 * ✂️ 사장님 화면 군더더기 정리 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/operator-trim-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/operator-trim-2026-12-21.test.ts'

export default [
  {
    name: '[사장님 화면 정리] 시트 머리가 대시보드 홈 접두로 떨어진다',
    file: 'src/pages/user-profile/seller-section/ToolPageSheet.tsx',
    find: '.filter((it) => !HOME_LIKE.has(it.path) && base.startsWith(`${it.path}/`))',
    replace: '.filter((it) => base.startsWith(`${it.path}/`))',
    test: TEST,
    why: "숙소·숙소 예약 시트 머리가 없어진 화면 이름 '대시보드' 로 나온다.",
  },
  {
    name: '[사장님 화면 정리] 방이 찬 비율을 숫자 확인 없이 그린다',
    file: 'src/pages/SellerStaysBookingsPage.tsx',
    find: '{Number.isFinite(kpi.occupancy_rate) && (',
    replace: '{(',
    test: TEST,
    why: "응답이 비면 'undefined%' 가 사장님 화면에 그대로 보인다.",
  },
  {
    name: '[사장님 화면 정리] 주문 확인 판이 다시 화면 끝에 붙는다',
    file: 'src/pages/user-profile/seller-section/PendingOrders.tsx',
    find: '<div className="mt-3 mx-4 overflow-hidden">',
    replace: '<div className="mt-3 rounded-2xl bg-surface shadow-lift overflow-hidden">',
    test: TEST,
    why: '그림자 카드가 왼쪽 여백 없이 화면 끝에 붙어 글자가 잘려 보인다.',
  },
  {
    name: '[사장님 화면 정리] 이용권만 있는 매장이 빈 상품 목록부터 본다',
    file: 'src/pages/SellerProductsPage.tsx',
    find: "myKind ?? (myOnline.length === 0 && myVouchers.length > 0 ? 'voucher' : 'product')",
    replace: "myKind ?? 'product'",
    test: TEST,
    why: "이용권 2개가 있는데 '등록된 상품이 없습니다' 가 먼저 떠서 사장님이 등록이 안 된 줄 안다.",
  },
]
