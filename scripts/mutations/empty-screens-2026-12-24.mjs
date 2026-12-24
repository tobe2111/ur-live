/** 🧬 주입 — 비어 보이는 화면·허가 서류 말투 (2026-12-24) */
const T = 'src/tests/unit/empty-screens-2026-12-24.test.tsx'
export default [
  { name: '빈화면 — 업종이 다시 허가 서류 말로 나온다', file: 'src/shared/new-openings-page.ts', find: 'openingKind(o.uptae, o.category)', replace: 'o.uptae || o.category', test: T, why: '일반조리판매가 무슨 가게인지 손님은 모른다.' },
  { name: '빈화면 — 지점 이름까지 뗀다', file: 'src/shared/opening-kind.ts', find: '(?:한시적?|조건부|임시|일부)', replace: '[^)]*', test: T, why: '상호의 일부를 지우면 다른 가게가 된다.' },
  { name: '빈화면 — 상권 리포트 첫 화면이 다시 빈다', file: 'src/worker/utils/area-report-first-screen.ts', find: "d && !region ? '' : !d ?", replace: '!d ?', test: T, why: '서버와 앱의 모양이 갈려 움직인다.' },
]
