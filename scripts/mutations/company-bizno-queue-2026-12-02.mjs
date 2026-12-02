/**
 * 🔗 사업자번호 단건 조회 대기열 + 조회 전용 열쇠 (2026-12-02) — 주입 매니페스트.
 * 가드: src/tests/unit/company-bizno-queue-2026-12-02.test.ts
 */
const TEST = 'src/tests/unit/company-bizno-queue-2026-12-02.test.ts'
const Q = 'src/features/marketing/api/company-bizno-queue.ts'
const R = 'src/features/marketing/api/partner-pool-email-lookup.routes.ts'

export default [
  {
    name: '🔗 대기열이 풀에 이미 있는 번호도 쌓는다',
    file: Q,
    find: "  WHERE NOT EXISTS (SELECT 1 FROM ad_company_leads l WHERE l.company_key = 'b:' || j.value)`",
    replace: '`',
    test: TEST,
    why: '원부가 이메일을 가려 줘서 비어 있는 업체를 매일 다시 물어 외부 쿼터를 태운다(같은 답이 온다).',
  },
  {
    name: '🔗 원부가 필터를 무시해도 돌아온 첫 업체를 저장한다',
    file: Q,
    find: "  const same = items.filter(it => g(it, 'brno', 'bizrno', 'bzmnRegNo').replace(/\\D/g, '') === no)",
    replace: '  const same = items',
    test: TEST,
    why: '번호 필터를 안 받는 API 면 아무 업체나 돌아온다 — 광고주 번호에 남의 업체·남의 이메일이 붙는다.',
  },
  {
    name: '🔗 필터 무시가 나와도 회차를 멈추지 않는다',
    file: Q,
    find: '  for (let i = 0; i < rows.length && !s.filter_ignored; i += conc) {',
    replace: '  for (let i = 0; i < rows.length; i += conc) {',
    test: TEST,
    why: '필터가 안 먹는 걸 안 뒤에도 대기열 전부를 물어 그날 외부 쿼터를 다 쓴다.',
  },
  {
    name: '🔗 오류 난 번호를 확인 끝으로 적는다',
    file: Q,
    find: "      if (x.outcome === 'error') { s.errors++; continue } // 확인 안 한 것으로 남긴다",
    replace: "      if (x.outcome === 'error') { s.errors++; marks.push([x.no, x.outcome]); continue }",
    test: TEST,
    why: '쿼터 초과·네트워크 오류 하루면 그 번호들은 영영 다시 안 물어진다(이메일을 놓친다).',
  },
  {
    name: '🔗 열쇠 입구가 발급 전에도 빈 비교로 통과한다',
    file: R,
    find: '  if (a.length !== b.length || !a.length) return false',
    replace: '  if (a.length !== b.length) return false',
    test: TEST,
    why: '열쇠 비교가 빈 값을 같다고 보면 방어선 하나가 사라진다.',
  },
  {
    name: '🔗 열쇠 입구가 열쇠를 안 본다',
    file: R,
    find: "  if (!given || !row?.value || !sameHex(await sha256Hex(given), row.value)) return c.json({ success: false, error: 'Unauthorized' }, 401)",
    replace: "  if (!given) return c.json({ success: false, error: 'Unauthorized' }, 401)",
    test: TEST,
    why: '아무 열쇠로나 업체 이메일 5만 건을 빼 갈 수 있다.',
  },
]
