/** 🧬 주입: 두 역할을 가진 사람의 알림 링크 (2026-12-26) · 가드: src/tests/unit/tool-link-two-roles-2026-12-26.test.tsx */
const T = 'src/tests/unit/tool-link-two-roles-2026-12-26.test.tsx'
const WHY = '매장과 에이전시를 둘 다 가진 사장님이 알림 링크를 누르면 연 화면이 바로 사라지고 마이 첫 화면만 남는다.'
export default [
  { name: 'toollink: 임시 판이 링크를 써 버린다', file: 'src/pages/user-profile/seller-section/useToolDeepLink.ts',
    find: 'if (done.current || !ready || held) return', replace: 'if (done.current || !ready) return', test: T, why: WHY },
  { name: 'toollink: 코드 오기 전 판이 임시라고 말하지 않는다', file: 'src/pages/user-profile/MyAgencyZone.tsx',
    find: '<ToolLinkHold.Provider value={true}>', replace: '<ToolLinkHold.Provider value={false}>', test: T, why: WHY },
  { name: 'toollink: 에이전시 정보 오기 전 판이 임시라고 말하지 않는다', file: 'src/pages/agency-console/AgencySection.tsx',
    find: '<ToolLinkHold.Provider value={!loadError}>', replace: '<ToolLinkHold.Provider value={false}>', test: T, why: WHY },
  { name: 'toollink: 에이전시 조회가 실패하면 링크가 영영 안 열린다', file: 'src/pages/agency-console/AgencySection.tsx',
    find: '<ToolLinkHold.Provider value={!loadError}>', replace: '<ToolLinkHold.Provider value={true}>', test: T, why: '조회 실패가 사장님 도구까지 막는다.' },
]
