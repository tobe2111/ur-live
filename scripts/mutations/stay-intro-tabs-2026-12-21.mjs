/**
 * 🏡 숙소 소개 탭 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/stay-intro-tabs-2026-12-21.test.tsx
 */
const TEST = 'src/tests/unit/stay-intro-tabs-2026-12-21.test.tsx'

export default [
  {
    name: '[숙소 소개 탭] 머리줄 하나짜리 글도 탭으로 쪼갠다',
    file: 'src/pages/stay-detail/stay-intro-sections.ts',
    find: 'return headers >= 2 && out.length >= 2 ? out : null',
    replace: 'return headers >= 1 && out.length >= 2 ? out : null',
    test: TEST,
    why: '[주의] 같은 한 줄 강조만 쓴 사장님 글이 어색한 탭 두 개로 갈라진다.',
  },
  {
    name: '[숙소 소개 탭] 안 고른 탭 글을 DOM 에서 지운다',
    file: 'src/pages/stay-detail/StayIntroTabs.tsx',
    find: '{sections.map((s, i) => (\n          <div key',
    replace: '{sections.filter((_, i) => i === active).map((s, i) => (\n          <div key',
    test: TEST,
    why: '페이지 안 찾기·검색 로봇이 숨은 탭의 글(위치·반려견 조건)을 못 읽는다.',
  },
  {
    name: '[숙소 소개 탭] 세로 스크롤도 탭 넘기기로 읽는다',
    file: 'src/pages/stay-detail/StayIntroTabs.tsx',
    find: 'if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(',
    replace: 'if (Math.abs(dx) > 50) go(',
    test: TEST,
    why: '글을 위아래로 읽으며 손가락이 조금만 비껴도 탭이 휙 넘어간다.',
  },
]
