const T = 'src/tests/unit/stay-booking-honest-2026-12-23.test.tsx', API = 'src/features/group-buy/api/stays-public.routes.ts'
export default [
  { name: '숙소예약: 막힌 날에서 멈춘다', file: 'src/features/group-buy/api/stay-nights.ts', find: '    dates.push({ date: ds,', replace: '    if (avail <= 0) break\n    dates.push({ date: ds,', test: T, why: '달력이 그 뒤 요금과 예약된 날을 잃는다.' },
  { name: '숙소예약: 추가 인원 요금을 숨긴다', file: API, find: 'Math.max(0, Math.min(guestsAsked, r.max_guests) - r.base_guests)', replace: '0', test: T, why: '결제 화면에서야 금액이 올라간다.' },
  { name: '숙소예약: 예약된 밤을 끼고 고른다', file: 'src/pages/stay-detail/StayDateGuestPicker.tsx', find: 'if (sold.has(d)) { ok = false; break }', replace: 'void d', test: T, why: '다 고르고 나서야 안 된다고 한다.' },
  { name: '숙소예약: 로그인 없이 예약 창을 연다', file: 'src/pages/StayDetailPage.tsx', find: "if (localStorage.getItem('user_id')) openBooking(cartQty); else goLogin()", replace: 'openBooking(cartQty)', test: T, why: '적은 내용을 잃는다.' },
  { name: '숙소예약: 환불 안 되는 날에 아무 말이 없다', file: 'src/pages/stay-detail/StayRefundNotice.tsx', find: "'지금 예약하면 취소해도 환불되지 않아요'", replace: "''", test: T, why: '결제하고 나서 안다.' },
]
