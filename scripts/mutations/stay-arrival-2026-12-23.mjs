const TEST = 'src/tests/unit/stay-arrival-2026-12-23.test.tsx'
export default [
  { name: '[숙소도착] 확정 전 손님에게도 상세 주소를 준다', file: 'src/features/group-buy/api/stays-public.routes.ts',
    find: "if (!['confirmed', 'checked_in'].includes(String(b.status))) b.stay_address_detail = null", replace: '', test: TEST, why: '결제하지 않은 사람에게 동·호가 나간다.' },
  { name: '[숙소도착] 결제 안 한 예약이 영어로 나온다', file: 'src/pages/MyStaysPage.tsx',
    find: "  expired: { label: '결제 안 함'", replace: "  expired_x: { label: '결제 안 함'", test: TEST, why: "손님 화면에 'expired' 가 그대로 보였다." },
  { name: '[숙소도착] 주소가 사라진다', file: 'src/pages/my-stays/StayArrival.tsx',
    find: '      {address && (', replace: '      {!address && (', test: TEST, why: '비대면 숙소 손님이 찾아갈 수 없다.' },
]
