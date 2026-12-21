/**
 * ✂️ 에이전시 콘솔 군더더기 정리 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/agency-console-trim-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/agency-console-trim-2026-12-21.test.ts'

export default [
  {
    name: '[에이전시 콘솔 정리] 머리 밑 여백이 다시 겹친다',
    file: 'src/pages/agency-console/AgencyMyPage.tsx',
    find: '        <div>\n          <AgencySection headless toss hideLogout onSessionEnd={onSessionEnd} />',
    replace: '        <div className="mt-8">\n          <AgencySection headless toss hideLogout onSessionEnd={onSessionEnd} />',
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
    name: '[에이전시 콘솔 정리] 매장 판 아래 설명이 두 줄로 돌아간다',
    file: 'src/pages/agency-console/agency-stores-model.ts',
    find: "  '주문·정산·사용처리는 사장님 화면에서 해요.'",
    replace: "  '우리가 맡은 이용권만 보여요. 이 매장의 다른 이용권과 주문·정산·사용처리는 사장님 화면에서 해요.'",
    test: TEST,
    why: '매장 판마다 두 줄 설명이 붙는다.',
  },
]
