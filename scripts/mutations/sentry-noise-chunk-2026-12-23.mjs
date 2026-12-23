/**
 * 🧬 주입 — Sentry 잡음 필터: 자가복구되는 코드 조각 로드 실패 (2026-12-23 대표 신고 `app-desktop-chrome`).
 * 가드: src/tests/unit/feed-sort-and-sentry-noise.test.ts
 */
const T = 'src/tests/unit/feed-sort-and-sentry-noise.test.ts'

export default [
  {
    name: '[sentry-noise] 조각 로드 실패가 다시 Sentry 로 올라간다',
    file: 'src/lib/sentry-noise.ts',
    find: "  if (isChunkLoadError(text)) return true",
    replace: "",
    test: T,
    why: '배포할 때마다 스스로 낫는 오류가 대표에게 알림으로 간다 — 진짜 오류가 그 사이에 묻힌다.',
  },
  {
    name: '[sentry-noise] 판정이 넓어져 API 요청 실패까지 버린다',
    file: 'src/lib/sentry-noise.ts',
    find: "  if (isChunkLoadError(text)) return true",
    replace: "  if (/Failed to fetch/.test(text)) return true",
    test: T,
    why: '결제·주문 요청이 끊긴 진짜 오류까지 조용히 사라진다.',
  },
]
