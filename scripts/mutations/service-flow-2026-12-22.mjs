/** 🧭 2026-12-22 정산 안내 · 비밀번호 찾기 · 교환권 메뉴: 주입 매니페스트. */
const TEST = 'src/tests/unit/service-flow-2026-12-22.test.ts'
const RESET = 'src/worker/routes/auth-password-reset.ts'

export default [
  {
    name: '🔑 카카오 전용 계정에도 재설정 메일을 보낸다', file: RESET, test: TEST,
    find: 'if (!user?.password_hash) return', replace: 'if (!user) return',
    why: '비밀번호가 없던 계정에 비밀번호를 새로 달아 주는 길이 된다.',
  },
  {
    name: '🔑 만료된 재설정 링크가 통한다', file: RESET, test: TEST,
    find: "AND expires_at > ? RETURNING user_id", replace: "AND ? IS NOT NULL RETURNING user_id",
    why: '오래된 메일함이 새면 계정을 뺏긴다.',
  },
  {
    name: '🧾 정산 예정일이 이미 지난 월요일 회차를 가리킨다', file: 'src/shared/store-payout-day.ts', test: TEST,
    find: '>= 9 * 60 + 45) toMonday = 7', replace: '>= 9 * 60 + 45) toMonday = 0',
    why: '이번 회차에 못 들어간 돈을 이번 목요일에 준다고 말하게 된다.',
  },
]
