/** 2026-12-25 — 사는 길에서 한 번 덜 누르기 */
const T = 'src/tests/unit/buy-path-2026-12-25.test.tsx'
export default [
  { name: '🛒 사는 길 — 객실이 하나여도 다시 고르게 한다', file: 'src/pages/StayDetailPage.tsx', find: 'if (rooms.length === 1) setCartQty(onlyRoom ?', replace: 'if (false) setCartQty(onlyRoom ?', test: T, why: '고를 것이 없는데 한 번 더 누른다.' },
  { name: '🛒 사는 길 — 인원이 넘는 객실을 미리 고른다', file: 'src/pages/stay-detail/stay-pick.ts', find: ' && guests <= r.max_guests', replace: '', test: T, why: '예약할 수 없는 객실로 예약 창이 열린다.' },
  { name: '🛒 사는 길 — 하나뿐인 객실에 비우기가 뜬다', file: 'src/pages/stay-detail/StayStickyBar.tsx', find: '{hasCart && onClear && (', replace: '{hasCart && (', test: T, why: '누르면 다시 고르라는 화면이 된다.' },
  { name: '🛒 사는 길 — 로그인 화면이 결제로 이어진다고 안 한다', file: 'src/pages/GroupBuyDetailPage.tsx', find: 'navigate(loginPathFromHere(`${window.location.pathname}?via=login', replace: 'navigate(loginPathFromHere(`${window.location.pathname}?x=login', test: T, why: '왜 로그인하는지 모른다.' },
  { name: '🛒 사는 길 — 예시에서 매장 되찾기를 약속한다', file: 'src/components/store/StoreReportSheet.tsx', find: "r.value === 'not_my_listing' && !sellerId", replace: 'false', test: T, why: '되찾을 매장이 없다.' },
]
