/** 🧬 주입 — 관리자 메뉴 정리(2026-12-21). 가드: src/tests/unit/admin-nav-trim-2026-12-21.test.ts */
const T = 'src/tests/unit/admin-nav-trim-2026-12-21.test.ts'
const F = 'src/components/admin/admin-nav-config.ts'
export default [
  { name: '관리자 메뉴 — 자료 묶음이 펼쳐진 채 시작한다', file: F,
    find: "    title: '자료',\n    section: 'home',\n    defaultCollapsed: true,", replace: "    title: '자료',\n    section: 'home',", test: T,
    why: '가끔 읽는 자료 다섯 줄이 매일 여는 상황판 바로 아래를 다시 차지한다.' },
]
