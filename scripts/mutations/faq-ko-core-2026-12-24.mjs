const TEST = 'src/tests/unit/faq-ko-core-2026-12-24.test.ts'
const file = 'scripts/i18n-split.mjs'
export default [
  { name: '[FAQ묶음] 질문·답을 다시 모든 화면에 싣는다', file, find: "'voucher', 'map', 'faq']", replace: "'voucher', 'map']", test: TEST, why: '답을 하나 더할 때마다 모든 화면의 첫 묶음이 늘어난다.' },
  { name: '[FAQ묶음] 글이 달라도 뺀다', file, find: "if (typeof ko !== 'string' || vals.some((v) => v !== ko)) continue", replace: "if (typeof ko !== 'string') continue", test: TEST, why: '번역 파일에서 고친 한국어가 화면에 안 나온다.' },
]
