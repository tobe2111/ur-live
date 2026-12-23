/**
 * ✂️ 에이전시 콘솔 군더더기 정리 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/agency-console-trim-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/agency-console-trim-2026-12-21.test.ts'

export default [
  {
    name: '[에이전시 콘솔 정리] 머리 밑 여백이 다시 겹친다',
    file: 'src/pages/agency-console/AgencyMyPage.tsx',
    find: '        <div>\n          <AgencySection headless toss hideLogout onStoresReady={onStoresReady} onSessionEnd={onSessionEnd} />',
    replace: '        <div className="mt-8">\n          <AgencySection headless toss hideLogout onStoresReady={onStoresReady} onSessionEnd={onSessionEnd} />',
    test: TEST,
    why: '콘솔 첫 화면 머리 밑이 한 화면의 1/6 비어 보인다.',
  },
  {
    name: '[에이전시 콘솔 정리] 매장 하나인데 합계 카드가 같은 숫자를 또 그린다',
    file: 'src/pages/agency-console/AgencyStoresPanel.tsx',
    find: '{rows !== null && active.length > 1 && <AgencyTodayCard rows={active} />}',
    replace: '<AgencyTodayCard rows={rows === null ? null : active} />',
    test: TEST,
    why: '매장이 하나인 에이전시가 오늘 매출을 두 번 본다.',
  },
  {
    name: '[에이전시 콘솔 정리] 매장 판 아래에 설명 문장이 돌아온다',
    file: 'src/pages/agency-console/AgencyStorePlate.tsx',
    find: '>역할 보기</button>',
    replace: '>주문·정산·사용처리는 사장님 화면에서 해요. 역할 보기</button>',
    test: TEST,
    why: '대표가 부연설명을 빼라고 했다. 같은 말을 역할 판이 이미 한다.',
  },
]
