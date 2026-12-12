/**
 * 🧬 주입 — 공개 cron 헬스의 `paused` 필드(2026-12-12). 가드: src/tests/unit/cron-health-paused-2026-12-12.test.ts
 */
const T = 'src/tests/unit/cron-health-paused-2026-12-12.test.ts'
export default [
  {
    name: 'cron-health paused — 정상 반환에서 paused 를 빼 다시 stale:[] 만 보인다',
    file: 'src/worker/utils/cron-heartbeat.ts',
    find: '    never_fired: neverFired,\n    paused: pausedLabelsFrom(beats),\n',
    replace: '    never_fired: neverFired,\n',
    test: T,
    why: '정지 중인데 공개 응답이 "다 돈다" 로 읽히면 멈춘 것을 아무도 모른다.',
  },
  {
    name: 'cron-health paused — 모르는 도메인 이름까지 그대로 공개한다',
    file: 'src/worker/utils/cron-heartbeat.ts',
    find: '.filter(d => KNOWN_ADS_DOMAINS.has(d))',
    replace: '',
    test: T,
    why: '공개 엔드포인트는 고정 어휘만 내보낸다 — 표식 행 본문을 그대로 싣지 않는다.',
  },
]
