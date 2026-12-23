/** 라이브 오류 정리 — src/tests/unit/live-errors-2026-12-23.test.ts */
const TEST = 'src/tests/unit/live-errors-2026-12-23.test.ts'
export default [
  {
    name: '[라이브 오류] 만료된 로그인에 500 을 준다',
    file: 'src/worker/utils/safe-error.ts', find: 'if (isLoginTokenError(err)) {', replace: 'if (false) {', test: TEST,
    why: '앱은 401 일 때만 자동으로 다시 로그인한다.',
  },
  {
    name: '[라이브 오류] 오류 기록에 로그인 토큰이 남는다',
    file: 'src/worker/utils/safe-error.ts', find: "/g, '***')", replace: "/g, '$&')", test: TEST,
    why: '기록에 남은 토큰은 그 자체로 열쇠다.',
  },
  {
    name: '[라이브 오류] 남의 오류까지 적어 진짜가 묻힌다',
    file: 'src/worker/routes/error-telemetry.routes.ts', find: 'if (!message || isForeignError(message))', replace: 'if (!message)', test: TEST,
    why: '3주 126건 중 상당수가 메일 검사 로봇·인스타 앱 것이었다.',
  },
]
