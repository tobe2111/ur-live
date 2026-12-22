/** 🎬 사장님·에이전시가 헷갈리던 네 곳(2026-12-23). */
const T = 'src/tests/unit/owner-agency-motion-2026-12-23.test.tsx'
const Q = 'src/tests/unit/store-start-step-2026-12-23.test.ts'

export default [
  {
    name: '🎬 헷갈리던 네 곳 — 숙소 가게에 QR 단계를 띄운다',
    file: 'src/features/seller/api/store-start-step.ts',
    find: '(p.is_active = 1 OR p.category = \'stay_voucher\')',
    replace: 'p.is_active = 1',
    test: Q,
    why: '준비 중인 숙소 사장님에게 이용권을 올리라고 한다 — 그 가게 일이 아니다.',
  },
  {
    name: '🎬 헷갈리던 네 곳 — 첫 손님이 쓴 뒤에도 카드가 남는다',
    file: 'src/features/seller/api/store-start-step.ts',
    find: 'if (f.used) return null',
    replace: 'if (f.used && !f.waiting) return null',
    test: Q,
    why: '장사 중인 사장님의 매출·이용권 칸이 다시 시작하기 카드로 덮인다.',
  },
  {
    name: '🎬 헷갈리던 네 곳 — 아직 못 하는 단계에도 버튼을 준다',
    file: 'src/pages/user-profile/seller-section/StartSteps.tsx',
    find: '{view === step ? (',
    replace: '{view ? (',
    test: T,
    why: '이용권이 없는데 QR 찍기를 눌러 빈 카메라로 간다.',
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
  {
    name: '🎬 헷갈리던 네 곳 — 역할 안내가 열 때마다 다시 뜬다',
    file: 'src/pages/agency-console/AgencyRoleMap.tsx',
    find: 'localStorage.setItem(KEY, \'1\')',
    replace: 'void KEY',
    test: T,
    why: '매일 쓰는 직원 화면을 안내가 매번 가린다.',
  },
]
