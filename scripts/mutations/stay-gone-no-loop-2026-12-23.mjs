export default [
  {
    name: '[숙소내림] 내린 숙소가 이용권 화면과 끝없이 주고받는다',
    file: 'src/pages/StayDetailPage.tsx',
    find: 'if (st && st >= 400 && st < 500) navigate(`/pass/${productId}?nostay=1`',
    replace: 'if (st && st >= 400 && st < 500) navigate(`/pass/${productId}`',
    test: 'src/tests/unit/stay-gone-no-loop-2026-12-23.test.ts',
    why: '2026-12-23 라이브에서 화면이 안 열리고 서버에 초당 다섯 번 넘게 요청이 갔다.',
  },
]
