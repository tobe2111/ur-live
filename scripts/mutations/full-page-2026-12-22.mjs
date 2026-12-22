/** 📄 보통 화면(FullPage) — 쓰던 글이 묻지 않고 사라지던 것, 뒤로가기 한 번에 마이까지 나가던 것. */
const T = 'src/tests/unit/full-page-2026-12-22.test.tsx'
const S = 'src/pages/user-profile/seller-section/'

export default [
  {
    name: '📄 보통 화면 — 쓰던 글이 있어도 묻지 않고 나간다',
    file: `${S}useUnsavedGuard.ts`,
    find: 'if (!writing) { go(); return true }',
    replace: 'if (!writing || on) { go(); return true }',
    test: T,
    why: '소개글을 쓰다 뒤로가기를 스치면 통째로 사라진다(2026-12-22 라이브 실측).',
  },
  {
    name: '📄 보통 화면 — 묻는 동안 이력 칸을 도로 안 쌓는다',
    file: `${S}FullPage.tsx`,
    find: 'if (!goBack(false)) sheetHistory.restore()',
    replace: 'void goBack(false)',
    test: T,
    why: '계속 쓰기를 고른 뒤 다음 뒤로가기가 마이를 통째로 떠난다.',
  },
  {
    name: '📄 보통 화면 — 사진만 올려도 저장된 것으로 친다',
    file: `${S}useUnsavedGuard.ts`,
    find: '!/upload|image|photo|',
    replace: '!/',
    test: T,
    why: '글을 쓰고 사진을 올린 뒤 나가면 묻지 않고 글이 사라진다.',
  },
  {
    name: '📄 보통 화면 — 끝난 고치기 화면이 이력에 남는다',
    file: `${S}ToolPageSheet.tsx`,
    find: 'if (seen >= 0) navigator.go(seen - at)',
    replace: 'if (seen < -1) navigator.go(seen - at)',
    test: T,
    why: '저장하고 목록에서 뒤로가기를 누르면 방금 끝낸 고치기 화면으로 다시 들어간다.',
  },
  {
    name: '📄 보통 화면 — 안에서 들어간 단계를 이력에 안 알린다',
    file: `${S}FullPage.tsx`,
    find: 'useSheetBack(1 + under + step,',
    replace: 'useSheetBack(1 + under,',
    test: T,
    why: '숙소 목록 → 숙소에서 뒤로가기 한 번이면 마이까지 나간다(2026-12-22 라이브 실측).',
  },
  {
    name: '📄 보통 화면 — 창이 닫히기 전에 다른 주소로 떠난다',
    file: `${S}sheet-history.ts`,
    find: 'if (sheetHistory.idle || (sheetHistory.size > 0 && waited > 80) || waited > 800)',
    replace: 'if (waited >= 0)',
    test: T,
    why: '닫힘의 history.go() 가 이동을 취소한다 — 전체 도구에서 사용처리를 눌러도 마이에 남는다(2026-12-22 라이브).',
  },
]
