/**
 * ⚡ 사업자번호 즉시 조회 + 국세청 상태 (2026-12-05) — 주입 매니페스트.
 * 가드: src/tests/unit/bizno-lookup-now-2026-12-05.test.ts
 */
const TEST = 'src/tests/unit/bizno-lookup-now-2026-12-05.test.ts'
const Q = 'src/features/marketing/api/company-bizno-queue.ts'
export default [
  {
    name: '⚡ 즉시 조회가 필터 무시를 보고도 계속 묻는다',
    file: Q,
    find: '  for (let i = 0; i < list.length && !filterIgnored && Date.now() < deadline; i += conc) {',
    replace: '  for (let i = 0; i < list.length && Date.now() < deadline; i += conc) {',
    test: TEST,
    why: '원부가 번호 필터를 무시하면 남의 업체 100곳을 묻느라 쿼터를 태운다.',
  },
  {
    name: '⚡ 즉시 조회가 오류 난 번호를 확인 끝으로 적는다',
    file: Q,
    find: "      if (x.outcome === 'error') { results.push({ business_no: x.no, outcome: 'error' }); continue }",
    replace: "      if (x.outcome === 'error') { results.push({ business_no: x.no, outcome: 'error' }); marks.push([x.no, 'none']); continue }",
    test: TEST,
    why: '네트워크·쿼터 오류 한 번에 그 번호가 "원부에 없음" 으로 굳어 다시 안 물어진다.',
  },
  {
    name: '⚡ 가려진 이메일 표시가 사라진다',
    file: Q,
    find: "masked: !lead.email && raw.includes('*') }",
    replace: 'masked: false }',
    test: TEST,
    why: 'ur-team.com 이 "없음" 과 "가려짐" 을 못 가른다.',
  },
  {
    name: '⚡ 국세청 폐업 코드를 다르게 읽는다',
    file: Q,
    find: "{ '01': '계속', '02': '휴업', '03': '폐업' }",
    replace: "{ '01': '계속', '02': '폐업', '03': '휴업' }",
    test: TEST,
    why: '폐업한 광고주가 살아 있는 것으로 보인다.',
  },
  {
    name: '⚡ 즉시 조회 경로가 예산 게이트에 막힌다',
    file: 'src/worker-ads/lane-pause.ts',
    find: "  '/__ads/bizno-lookup-now', // 1.",
    replace: "  // '/__ads/bizno-lookup-now', // 1.",
    test: TEST,
    why: '하루 읽기 예산이 차는 오후부터 다음 날 09시까지 광고주 조회가 조용히 0 이 된다(지금 매일 그렇다).',
  },
  {
    name: '⚡ 나라장터 조회가 남의 업체 정보를 붙인다(번호 필터 무시)',
    file: Q,
    find: "      const same = items.filter(it => g(it, 'bizno', 'brno', 'bizRegNo', 'bzmnRegNo').replace(/\\D/g, '') === no)",
    replace: '      const same = items',
    test: TEST,
    why: '번호 필터가 안 먹으면 아무 조달업체의 홈페이지·전화가 엉뚱한 광고주에 붙는다(멈춰야 한다).',
  },
  {
    name: '⚡ 나라장터가 없는 이메일을 지어내 붙인다',
    file: Q,
    find: "      if (r) { r.source = 'govreg'; if (n.website) r.website = n.website } // 이메일은 설정하지 않는다(없다)",
    replace: "      if (r) { r.source = 'govreg'; r.email = n.website || 'made-up@example.com' }",
    test: TEST,
    why: '나라장터엔 이메일 칸이 없다(공식 명세) — 여기서 email 을 채우면 지어낸 주소가 시트로 나간다.',
  },
]
