/** 🎬 사장님·에이전시가 헷갈리던 네 곳(2026-12-23). */
const T = 'src/tests/unit/owner-agency-motion-2026-12-23.test.tsx'

export default [
  {
    name: '🎬 헷갈리던 네 곳 — 시작하기 카드가 다시 마이를 덮는다',
    file: 'src/pages/user-profile/SellerSection.tsx',
    find: '      <div className="grid grid-cols-2 gap-2">\n',
    replace: '      <p>시작하기</p><div className="grid grid-cols-2 gap-2">\n',
    test: T,
    why: '2026-12-26 대표 "시작하기 이거 필요한가? 없어도 될 것 같지 않아?" — 할 일보다 안내가 먼저 선다.',
  },
  {
    name: '🎬 헷갈리던 네 곳 — 돈이 없는데 길이 채워진다',
    file: 'src/pages/user-profile/seller-section/MoneyPath.tsx',
    find: 'const on = i < reach',
    replace: 'const on = i <= reach',
    test: T,
    why: '받을 돈이 0원인데 결제가 온 것처럼 보인다.',
  },
  {
    name: '🎬 헷갈리던 네 곳 — 1만 원이 안 되는데 입금 날짜를 약속한다',
    file: 'src/pages/user-profile/seller-section/PayoutSheet.tsx',
    find: 'nextRun >= DEFAULT_PAYOUT_MIN_KRW || isLastThursdayOfMonth(nextRunDate)',
    replace: 'nextRun > 0',
    test: T,
    why: '그 목요일에 돈이 안 들어온다.',
  },
]
