/** 🧬 주입 — 손님 마이 · 유어샵 관리 합치기. 가드: src/tests/unit/customer-merge-2026-12-26.test.tsx */
const test = 'src/tests/unit/customer-merge-2026-12-26.test.tsx'
const T = 'src/components/ui/title-tabs.tsx'
export default [
  { name: '[손님합치기] 교환권이 이용권 제목 줄에 들어온다', file: 'src/shared/title-tabs.ts', find: "  { path: '/my-stays', label: '숙소 예약', route: 'myStays' },", replace: "  { path: '/my-stays', label: '숙소 예약', route: 'myStays' },\n  { path: '/my-gifticons', label: '교환권', route: 'myStays' },", test, why: '2026-08-31 대표 — 교환권은 교환권 페이지에만.' },
  { name: '[손님합치기] 탭을 누를 때마다 뒤로 가기가 한 칸씩 쌓인다', file: T, find: 'to={x.path} replace ', replace: 'to={x.path} ', test, why: '마이로 돌아가려면 탭 수만큼 뒤로를 눌러야 한다.' },
  { name: '[손님합치기] 처음 들어온 화면에서도 제목이 움직인다', file: T, find: 'const moved = from > -1 && from !== i', replace: 'const moved = true', test, why: '서버가 그린 제목이 마운트 때 튄다.' },
  { name: '[손님합치기] 형제 화면 코드를 등록하지 않는다', file: 'src/App.tsx', find: "registerRoutePreload('myStays'", replace: "registerRoutePreload('myStay'", test, why: '제목을 누를 때마다 전체 화면 로딩이 뜬다.' },
  { name: '[손님합치기] 숙소 예약에서 하단 탭이 꺼진다', file: 'src/components/main/BottomNav.tsx', find: "/^\\/my-(vouchers|stays)/.test(cur)", replace: "cur.startsWith('/my-vouchers')", test, why: '지금 어디인지 하단 탭이 말하지 않는다.' },
  { name: '[손님합치기] 교환권을 다 쓴 사람의 줄이 사라진다', file: 'src/pages/user-profile/useMyCounts.ts', find: 'gifticonAny: (vouchers ?? []).some(isGifticonVoucher)', replace: 'gifticonAny: (vouchers ?? []).some(v => isGifticonVoucher(v) && isUsableWalletItem(v))', test, why: '쓴 교환권·발송 실패 기록을 보러 갈 길이 없어진다.' },
  { name: '[손님합치기] 담은 이용권 목록에서 더 담는 버튼이 빠진다', file: 'src/pages/UShopManagePage.tsx', find: "onClick={() => navigate('/u/me/add')}", replace: 'onClick={() => setReorder(false)}', test, why: '담은 게 있는 사람은 이 화면에서 더 담으러 갈 길이 없다.' },
]
