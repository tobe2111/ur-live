export default [
  { name: '상담시간: 한 화면만 9시로 돌아간다', file: 'src/shared/faq-page.ts', find: "supportHoursValue: '평일 10:00 - 18:00'", replace: "supportHoursValue: '평일 09:00 - 18:00'", test: 'src/tests/unit/support-hours-2026-12-23.test.ts', why: '화면마다 상담 시간이 달라 손님이 문 닫힌 시간에 문의한다.' },
]
