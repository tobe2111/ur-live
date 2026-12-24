/** 🧬 주입 — 매장 영입 링크(2026-10-31 대표). 가드: src/tests/unit/agency-invite-link-2026-10-31.test.tsx */
const T = 'src/tests/unit/agency-invite-link-2026-10-31.test.tsx'
export default [
  {
    name: '영입 링크 — 카톡 스크래퍼 길의 등록이 빠진다',
    file: 'src/worker/utils/surface-list-jsonld.ts',
    find: 'registerDynamicSurfaceSeo(agencyInviteSurfaceSeo)\n',
    replace: '\n',
    test: T,
    why: '주소를 카톡에 붙여 넣으면 다시 유어딜 홈 카드(index, follow)가 뜬다. 에러 0.',
  },
  {
    name: '영입 링크 — 동적 표면의 noindex 가 리졸버에서 떨어진다',
    file: 'src/shared/seo/consumer-surfaces.ts',
    find: ', ...(l.noindex ? { noindex: true } : {}) } }',
    replace: ' } }',
    test: T,
    why: '토큰이 든 초대 주소가 검색 색인 대상이 된다(그 에이전시만의 열쇠다).',
  },
  {
    name: '영입 링크 — 폰 마이 머리에서 버튼이 빠진다',
    // 🔁 2026-11-02 재조준 — 대표 확정 버튼 ①: 입구가 구역 안 카드 → 마이 머리로 옮겨 갔다.
    file: 'src/pages/UserProfilePage.tsx',
    // 🔁 2026-11-02 재조준(안 1 탭) — 폰 마이가 `나 | 에이전시` 탭으로 갈려 게이트(`showMe`/`showAgency`)가 끼었다. 불변식 그대로.
    find: '            {!tabbed && <AgencyInviteDoor />}\n',
    replace: '',
    test: T,
    why: '매장 영입 입구가 폰에서 사라진다 — 대표가 "맨 위에 매장 영입 버튼을 넣는 건 맞는데" 라고 정한 자리.',
  },
  {
    name: '영입 링크 — 관리자 판정이 응답을 기다린다',
    file: 'src/pages/agency-console/agency-stores-model.ts',
    find: "useState(() => readAgencyProfile()?.staff.role === 'admin')",
    replace: 'useState(false)',
    test: T,
    why: '응답이 오는 순간 버튼이 판 위로 끼어들어 매장 판 전체가 아래로 밀린다.',
  },
  {
    name: '영입 링크 — 링크가 없으면 만들지 않는다',
    file: 'src/pages/agency-console/AgencyInviteLinkCard.tsx',
    find: 'const t = setTimeout(() => { void make() }, 350)',
    replace: 'const t = setTimeout(() => {}, 350)',
    test: T,
    why: '시트를 열어도 보낼 링크가 없어 [만들기] 를 한 번 더 눌러야 한다.',
  },
  {
    name: '영입 링크 — 살아 있는 링크를 무시하고 매번 새로 만든다',
    file: 'src/pages/agency-console/AgencyInviteLinkCard.tsx',
    find: 'if (!canManage || !loaded || has) return',
    replace: 'if (!canManage || !loaded) return',
    test: T,
    why: '시트를 열 때마다 같은 조건의 링크가 하나씩 더 생긴다.',
  },
  {
    name: '영입 링크 — 카톡 카드에서 에이전시 이름이 빠진다',
    file: 'src/pages/agency-console/AgencyInviteLinkCard.tsx',
    find: '    const c = agencyInviteCardCopy(agencyName, i.sharePct, i.budgetPct)', // 2026-11-11 수수료 인자 추가 — 이름 불변식은 그대로
    replace: '    const c = agencyInviteCardCopy(null, i.sharePct, i.budgetPct)',
    test: T,
    why: '사장님이 어느 에이전시인지 모르는 카드를 받는다.',
  },
  {
    name: '영입 링크 — 매장 없는 사장님이 토큰 없이 등록으로 간다',
    file: 'src/pages/StoreAgencyInvitePage.tsx',
    // 🎯 2026-10-31 재조준: 제휴 위젯(partner) 분기가 같은 줄에 붙었다 — 초대 링크 쪽 결함은 그대로.
    find: "  const registerHref = partner ? '/store/new' : `/store/new?${AGENCY_INVITE_QUERY}=${encodeURIComponent(token)}`",
    replace: "  const registerHref = '/store/new'",
    test: T,
    why: '등록은 되는데 에이전시와 연결이 안 된다 — 사장님이 링크를 다시 찾아 열어야 한다. 에러 0.',
  },
  {
    name: '영입 링크 — 등록 뒤 맡기기를 안 부른다',
    file: 'src/pages/StoreClaimPage.tsx',
    find: `    await entrustToInviter(sellerId)
`,
    replace: ``,
    test: T,
    why: '링크로 들어와 가입해도 매장만 생기고 에이전시에 안 붙는다.',
  },
]
