/** 🧬 주입 — 사장님·에이전시 화면 간소화(2026-12-22). 가드: src/tests/unit/owner-agency-simpler-2026-12-22.test.ts */
const T = 'src/tests/unit/owner-agency-simpler-2026-12-22.test.ts'
export default [
  {
    name: '[간소화] 할 일이 없어도 맡김 요청 줄이 선다',
    file: 'src/pages/agency-console/AgencyStoresPanel.tsx',
    find: '{pending.length > 0 && !firstRun && <ListRow',
    replace: '{!firstRun && <ListRow',
    test: T,
    why: "'없음 · 없음' 두 줄이 늘 서서 무엇을 하라는 건지 헷갈린다.",
  },
  {
    name: '[간소화] 영입 링크가 옛 주소로 나간다',
    file: 'src/features/agency-console/api/agency-auth.routes.ts',
    find: "test(base)) return 'https://urdeal.kr'\n",
    replace: 'test(base)) return base\n',
    test: T,
    why: '사장님이 낯선 이름의 주소를 카톡으로 받는다. 에러 0.',
  },
  {
    name: '[간소화] 저장 안 한 조건인데 보내기가 보인다',
    file: 'src/pages/agency-console/AgencyInviteLinkCard.tsx',
    find: 'const ready = made[key] ?? (canManage ? undefined : sent[0])',
    replace: 'const ready = made[key] ?? sent[0]',
    test: T,
    why: '화면엔 새 % 가 적혀 있는데 사장님께는 옛 % 로 나간다.',
  },
]
