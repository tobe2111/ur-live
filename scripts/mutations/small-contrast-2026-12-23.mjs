/** 묻힌 스위치·개수 — src/tests/unit/small-contrast-2026-12-23.test.ts */
const TEST = 'src/tests/unit/small-contrast-2026-12-23.test.ts'
export default [
  {
    name: '[작은 대비] 다크에서 켜진 스위치의 동그라미가 까맣다',
    file: 'src/pages/user-profile/AccountControlsSection.tsx', find: 'bg-white dark:bg-white rounded-full', replace: 'bg-white dark:bg-[#11141C] rounded-full', test: TEST,
    why: '켜졌는지 꺼졌는지 안 보인다.',
  },
  {
    name: '[작은 대비] 지도 필터 개수가 흰 바탕에 흰 글자다',
    file: 'src/pages/restaurant-map/SheetFilterBar.tsx', find: 'rounded-full bg-white/25 text-[12px]', replace: 'rounded-full bg-white text-[12px]', test: TEST,
    why: '몇 개를 걸었는지 안 보인다.',
  },
]
