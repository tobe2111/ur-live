/** 🧬 주입 — 관리자 처리 대기 작업 정리(2026-12-21). 가드: src/tests/unit/admin-home-tasks-2026-12-21.test.ts */
const T = 'src/tests/unit/admin-home-tasks-2026-12-21.test.ts'
const F = 'src/pages/AdminPage.tsx'
export default [
  { name: '관리자 첫 화면 — 건이 있어도 미발송 칸이 숨는다', file: F,
    find: '.filter((task: { value: number; quietWhenZero?: boolean }) => !task.quietWhenZero || task.value > 0)',
    replace: '.filter((task: { value: number; quietWhenZero?: boolean }) => !task.quietWhenZero)', test: T,
    why: '실제로 처리할 주문·반품이 생겨도 첫 화면에서 안 보인다.' },
]
