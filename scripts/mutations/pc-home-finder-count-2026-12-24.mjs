/** 🧬 주입 — 카드 제목의 매장명 중복. 가드: src/tests/unit/pc-home-finder-count-2026-12-24.test.ts */
const T = 'src/tests/unit/pc-home-finder-count-2026-12-24.test.ts'
export default [
  { name: '카드제목 — 대괄호 매장명이 다시 두 번 보인다', file: 'src/utils/deal-title.ts', find: 'if (br && br[1].toLowerCase() === s.toLowerCase())', replace: 'if (false)', test: T, why: '매장명 줄 바로 아래 제목이 같은 이름으로 또 시작한다.' },
]
