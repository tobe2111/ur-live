/**
 * 🎯 광고주 이메일 집중 (2026-12-02) — B2B 도메인 정지 + 광고주 시트. 주입 매니페스트.
 * 가드: src/tests/unit/advertiser-focus-2026-12-02.test.ts
 */
const TEST = 'src/tests/unit/advertiser-focus-2026-12-02.test.ts'
const P = 'src/worker-ads/lane-domain-pause.ts'
const S = 'src/features/marketing/api/advertiser-email-sheet.ts'

export default [
  {
    name: '🎯 B2B 정지가 광고주 단건 조회 레인까지 멈춘다',
    file: P,
    find: "new Set(['collect-commerce', 'silence-digest'])",
    replace: "new Set(['silence-digest'])",
    test: TEST,
    why: '통신판매 레인 뒤에 붙은 사업자번호 단건 조회가 같이 멎어 광고주 이메일이 영영 안 채워진다.',
  },
  {
    name: '🎯 도메인 정지가 아무 레인도 안 멈춘다',
    file: P,
    find: '  return paused.has(laneDomain(k))',
    replace: '  return false',
    test: TEST,
    why: 'B2B 보류 지시가 실행되지 않아 수집·읽기 비용이 그대로 나간다($5 상한).',
  },
  {
    name: '🎯 도메인 정지가 전부를 멈춘다',
    file: P,
    find: '  return paused.has(laneDomain(k))',
    replace: '  return true',
    test: TEST,
    why: '인플루언서 수집까지 멈춘다 — 대표가 보류하라고 한 것은 B2B 뿐이다.',
  },
  {
    name: '🎯 침묵 감시가 정지한 B2B 레인을 경보로 센다',
    file: 'src/worker/utils/cron-heartbeat.ts',
    find: '  return pausedDomains.size > 0 && laneDomainPaused(name, pausedDomains as ReadonlySet<AdsDomain>)',
    replace: '  return false',
    test: TEST,
    why: '멈춘 B2B 레인 20개가 매시 침묵 경보로 올라와 진짜 고장을 덮는다.',
  },
  {
    name: '🎯 광고주 시트가 이미 이메일 있는 행을 다시 묻는다',
    file: S,
    find: '    if (email || TERMINAL.has(status)) return',
    replace: '    if (TERMINAL.has(status)) return',
    test: TEST,
    why: '매시간 같은 번호를 다시 조회·재기록한다(읽기·쓰기 낭비).',
  },
  {
    name: '🎯 광고주 시트가 사람 칸까지 덮어쓴다',
    file: S,
    find: "data: todo.map(p => ({ range: `${ADV_TAB}!C${p.row}:F${p.row}`, values: [p.values] }))",
    replace: "data: todo.map(p => ({ range: `${ADV_TAB}!A${p.row}:D${p.row}`, values: [p.values] }))",
    test: TEST,
    why: '대표가 넣은 사업자번호·업체명이 지워진다.',
  },
  {
    name: '🎯 멈춘 레인이 다시 1분마다 깬다',
    file: 'src/worker-ads/lane-alarm-policy.ts',
    find: '  return (Math.floor(now / 3_600_000) + 1) * 3_600_000 + 20_000',
    replace: '  return now + 60_000',
    test: TEST,
    why: '일을 안 하는 레인 28개가 분마다 깨어 DO 요청이 한 달 200만(포함 100만의 두 배)으로 과금된다.',
  },
]
