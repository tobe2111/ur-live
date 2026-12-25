/** 🧬 주입: 숙소 달력 저장은 바꾼 칸만 (2026-12-26) · 가드: src/tests/unit/stay-calendar-partial-save-2026-12-26.test.ts */
const T = 'src/tests/unit/stay-calendar-partial-save-2026-12-26.test.ts'
const F = 'src/features/seller/api/stay-calendar-save.ts'
export default [
  { name: 'staycal: 가격만 바꿔도 막힘이 풀린다', file: F,
    find: "if (d.is_blocked !== undefined) sets.push(", replace: 'sets.push(', test: T, why: '막아 둔 날에 예약이 들어온다.' },
  { name: 'staycal: 막기만 해도 그날 가격이 지워진다', file: F,
    find: 'if (d.price_override !== undefined) {', replace: 'if (true) {', test: T, why: '연휴 가격이 조용히 평일 가격으로 돌아간다.' },
  { name: 'staycal: 예약된 방까지 다시 채운다', file: F,
    find: 'count = Math.min(want, free)', replace: 'count = want', test: T, why: '같은 방이 두 번 팔린다.' },
  { name: 'staycal: 취소된 예약도 나간 방으로 센다', file: F,
    find: " AND status IN ('confirmed', 'checked_in')", replace: '', test: T, why: '취소된 날을 다시 열 수 없다.' },
  { name: 'staycal: 화면이 안 고친 값까지 보낸다', file: 'src/pages/seller-product-edit/stay-calendar-edit.ts',
    find: '...(e.is_blocked !== undefined && { is_blocked: e.is_blocked }),', replace: 'is_blocked: !!e.is_blocked,', test: T, why: '가격만 바꿔도 막힘이 풀린다.' },
  { name: 'staycal: 대체공휴일 하나가 빠진다', file: 'src/shared/kr-holidays.ts',
    find: "'2027-07-17', '2027-07-19',", replace: "'2027-07-17',", test: T, why: '공휴일 가격을 넣어도 그날만 평일 가격이다.' },
]
