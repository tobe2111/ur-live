/** 🧬 주입: `/introduce` 서버 첫 화면 (2026-12-23). */
const T = 'src/tests/unit/introduce-first-screen-2026-12-23.test.tsx'
export default [
  { name: '소개첫화면: 경로에서 빠진다', file: 'src/shared/landing-photo.ts', find: "p === '/introduce' ? 'introduce' : null", replace: 'null', test: T, why: '첫 글자가 다시 앱 코드를 다 받은 뒤에 뜬다.' },
  { name: '소개첫화면: 앱만 제목 크기를 바꾼다', file: 'src/pages/IntroducePage.tsx', find: '<h1 className={I.h1Cls}>', replace: '<h1 className="text-[34px] font-bold">', test: T, why: '앱이 붙는 순간 제목이 움직인다.' },
]
