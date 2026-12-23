const TEST = 'src/tests/unit/stay-notice-2026-12-23.test.ts'
export default [
  { name: '[숙소안내] 오늘 밤을 밤늦게까지 판다', file: 'src/shared/stays-early.ts', find: 'return kstYmd(offsetDays, now + CUTOFF_SHIFT)', replace: 'return kstYmd(offsetDays, now)', test: TEST, why: '숙소가 준비하지 못한 채 환불 안 되는 예약이 팔린다.' },
  { name: '[숙소안내] 당일 안내가 저녁에 간다', file: 'src/worker/scheduled.ts', find: "slotCron('20 0 * * *')('stay-reminder-today'", replace: "slotCron('40 9 * * *')('stay-reminder-today'", test: TEST, why: '입실 시각이 지난 뒤에 안내가 간다.' },
  { name: '[숙소안내] 안내를 눌러도 이동하지 않는다', file: 'src/worker/cron/stay-reminder.ts', find: "'/my-stays', datetime('now')", replace: "NULL, datetime('now')", test: TEST, why: '주소와 입실 방법을 못 찾는다.' },
  { name: '[숙소안내] 미뤄 둔 결제로 마감된 밤을 산다', file: 'src/features/group-buy/api/stays-public.routes.ts', find: "b.status === 'pending' && b.check_in_date && String", replace: "b.status === 'never' && b.check_in_date && String", test: TEST, why: '마감을 우회하는 길이 생긴다.' },
]
