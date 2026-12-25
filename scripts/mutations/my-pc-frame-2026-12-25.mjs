/** 🧬 주입: 마이 하위 화면의 PC 틀 · 빈 장소 구역 (2026-12-25) */
const test = 'src/tests/unit/my-pc-frame-2026-12-25.test.ts'
export default [
  { name: '[마이틀] 쿠폰함이 PC 에서 폰 액자로 돌아간다', file: 'src/shared/pc-fullbleed.ts', find: "'/orders', '/my-coupons', ", replace: "'/orders', ", test, why: '마이에서 줄을 누르면 화면 폭이 접힌다.' },
  { name: '[마이틀] 주문내역의 상단 네비가 사라진다', file: 'src/lib/consumer-chrome.ts', find: "'/creators', '/store/scan'", replace: "'/creators', '/my-orders', '/store/scan'", test, why: 'PC 에서 제목이 가려지고 나갈 길이 뒤로가기뿐이다.' },
  { name: '[마이틀] 배송지 0곳인데 추가 버튼이 두 개', file: 'src/pages/AddressManagementPage.tsx', find: '{addresses.length > 0 && <div', replace: '{addresses.length >= 0 && <div', test, why: '같은 버튼이 위아래로 둘 뜬다.' },
  { name: '[마이틀] 빈 장소 구역이 다시 뜬다', file: 'src/shared/pet-places-page.ts', find: 'Number(r.total || 0) === 0 && r.places.length === 0', replace: 'Number(r.total || 0) < 0 && r.places.length === 0', test: 'src/tests/unit/pet-places-2026-12-23.test.tsx', why: '못 보여 주는 목록을 곧 준다고 약속한다.' },
]
