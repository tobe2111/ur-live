/** 🧬 주입 — PC 홈 찾기 판의 숫자. 가드: src/tests/unit/pc-home-finder-count-2026-12-24.test.ts */
const T = 'src/tests/unit/pc-home-finder-count-2026-12-24.test.ts'
export default [
  { name: '찾기판 — 지역을 골라도 전국 합계를 말한다', file: 'src/pages/pc-home/useRegionStats.ts', find: "scene.slug === 'national' || regionHeroForSido(s.sido)?.slug === scene.slug", replace: 'true', test: T, why: '"부산에서 쓸 이용권이 130개" — 거짓 숫자가 된다.' },
  { name: '카드제목 — 대괄호 매장명이 다시 두 번 보인다', file: 'src/utils/deal-title.ts', find: 'if (br && br[1].toLowerCase() === s.toLowerCase())', replace: 'if (false)', test: T, why: '매장명 줄 바로 아래 제목이 같은 이름으로 또 시작한다.' },
]
