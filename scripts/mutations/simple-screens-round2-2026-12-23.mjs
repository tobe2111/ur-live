/** 🧹 복잡하던 사장님 화면 2차 (2026-12-23) — 주입 매니페스트. */
const TEST = 'src/tests/unit/simple-screens-round2-2026-12-23.test.tsx'

export default [
  {
    name: '[심플 2차] 인스타 연결 전에도 빈 규칙·기록 표가 선다',
    file: 'src/pages/SellerInstagramDmPage.tsx',
    find: '{status.data.connected && (',
    replace: '{true && (',
    test: TEST,
    why: '할 일은 연결 하나인데 빈 상자 셋이 먼저 보인다.',
  },
  {
    name: '[심플 2차] 정산에 빈 표가 돌아온다',
    file: 'src/pages/SellerSettlementsPage.tsx',
    find: '{settlements.length > 0 && <SettlementsTable',
    replace: '{<SettlementsTable',
    test: TEST,
    why: '한 번도 채워진 적 없는 표가 돈 화면 한가운데에 선다.',
  },
  {
    name: '[심플 2차] 새 가게 날짜가 D+2 로 돌아간다',
    file: 'src/shared/new-openings-page.ts',
    find: '`${n}일 전`',
    replace: '`D+${n}`',
    test: TEST,
    why: '손님은 D+2 가 무슨 뜻인지 모른다.',
  },
]
