/**
 * 🪟 마이 `전체 도구` → 도구 시트가 **실제로 열리는가** 되돌려-검증 주입 (2026-09-28).
 * 가드: src/tests/unit/tool-page-sheet-renders-2026-09-28.test.tsx
 *       src/tests/unit/sheet-history-swap-2026-09-28.test.ts
 *
 * 이 경로는 **두 번 깨져 있었고 둘 다 에러가 0이었다**:
 *   ① 중첩 라우터 — 여는 즉시 throw(프로덕션은 메시지가 지워져 `Error` 만 남았다)
 *   ② 히스토리 칸 — 갈아 끼우기에서 새 시트가 스스로 닫혀 전체 도구로 되돌아왔다
 * 텍스트 가드는 둘 다 못 봤다("배선이 있는가" 만 봤다). 그래서 주입으로 잠근다.
 *
 * 규약: `export default [ … ]` 하나. 이름은 전체에서 유일.
 */
const RENDER_TEST = 'src/tests/unit/tool-page-sheet-renders-2026-09-28.test.tsx'
const HISTORY_TEST = 'src/tests/unit/sheet-history-swap-2026-09-28.test.ts'
const HIST = 'src/pages/user-profile/seller-section/sheet-history.ts'

export default [
  {
    name: '🪟도구시트 바깥 라우터와의 줄을 도로 잇는다 (중첩 라우터)',
    file: 'src/pages/user-profile/seller-section/ToolPageSheet.tsx',
    find: '    <RouterReset>',
    replace: '    <>',
    test: RENDER_TEST,
    why: 'react-router v6 은 중첩 라우터를 금지한다 — 이 줄이 없으면 시트는 여는 즉시 터진다(한 번도 동작한 적이 없었다).',
  },
  {
    name: '🪟도구시트 위치 컨텍스트만 끊고 라우트 컨텍스트는 남긴다',
    file: 'src/pages/user-profile/seller-section/ToolPageSheet.tsx',
    find: '      <UNSAFE_RouteContext.Provider value={{ outlet: null, matches: [], isDataRoute: false }}>',
    replace: '      <>',
    test: RENDER_TEST,
    why: '둘 다 끊어야 안쪽 라우터가 그 서브트리의 최상위가 된다. 하나만 끊으면 매칭이 바깥 경로를 물고 늘어진다.',
  },
  {
    name: '🔙시트히스토리 우리가 부른 이동을 사람의 뒤로가기로 읽는다 (새 창이 스스로 닫힌다)',
    file: HIST,
    find: 'if (returning) { returning = false; schedule(); return }',
    replace: 'returning = false',
    test: HISTORY_TEST,
    why: '닫힌 창의 칸이 빠지는 popstate 를 방금 연 창이 자기 뒤로가기로 알아듣는다 — 2026-09-28 사고의 다른 얼굴(에러 0).',
  },
  {
    name: '🔙시트히스토리 한 틱을 안 기다리고 맞춘다',
    file: HIST,
    find: "  const schedule = () => { if (!queued) { queued = true; env.defer(reconcile) } }",
    replace: "  const schedule = () => { void queued; reconcile() }",
    test: HISTORY_TEST,
    why: '갈아 끼우기 도중(A 닫힘, B 아직)의 0 을 진짜 닫힘으로 읽어 칸을 뺀다.',
  },
  {
    name: '🔙시트히스토리 다른 주소로 간 뒤에도 칸을 뺀다',
    file: HIST,
    find: 'if (env.current() === have) { returning = true; env.go(w - have) }',
    replace: '{ returning = true; env.go(w - have) }',
    test: HISTORY_TEST,
    why: '앱이 이미 옮겨 간 이동을 되돌려 버린다 — 눌러도 제자리다.',
  },
]
