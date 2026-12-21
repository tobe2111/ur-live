/**
 * 🗓️ 예약 화면 — 매장이 쓰는 종류만 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/booking-tabs-used-only-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/booking-tabs-used-only-2026-12-21.test.ts'

export default [
  {
    name: '[예약 탭 정리] 링크로 연 탭도 숨긴다',
    file: 'src/pages/SellerBookingsPage.tsx',
    find: "kinds[k] !== false || k === requested)",
    replace: "kinds[k] !== false)",
    test: TEST,
    why: "알림톡의 '전화 예약 손님' 링크가 그 탭 없이 다른 화면으로 열린다.",
  },
  {
    name: '[예약 탭 정리] 모르는 종류(null)를 숨긴다',
    file: 'src/pages/SellerBookingsPage.tsx',
    find: "kinds[k] !== false || k === requested)",
    replace: "kinds[k] === true || k === requested)",
    test: TEST,
    why: '조회 하나가 실패하면 그 종류의 예약 목록이 통째로 안 보인다.',
  },
  {
    name: '[예약 탭 정리] 지난 숙소 예약을 안 센다',
    file: 'src/features/appointments/api/appointments.routes.ts',
    find: 'UNION ALL SELECT 1 FROM stay_bookings WHERE seller_id = ?',
    replace: 'UNION ALL SELECT 1 FROM products WHERE 0 AND seller_id = ?',
    test: TEST,
    why: '숙소 상품을 내리면 그동안 받은 숙소 예약 목록이 탭째 사라진다.',
  },
]
