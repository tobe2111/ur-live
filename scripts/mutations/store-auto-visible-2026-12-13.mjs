/**
 * 🧬 주입 — 국세청 세 가지 일치 → 승인 전 먼저 노출 (2026-12-13).
 * 가드: src/tests/unit/store-auto-visible-2026-12-13.test.ts
 */
const T = 'src/tests/unit/store-auto-visible-2026-12-13.test.ts'
const SQL = 'src/shared/db/consumer-visible-product.ts'
const ROUTE = 'src/features/seller/api/store-auto-visible.ts'
export default [
  {
    name: '먼저 노출 표식이 상태를 안 봐서 반려·정지 매장까지 연다',
    file: SQL,
    find: "AND NOT (s_appr.status = 'pending' AND EXISTS (",
    replace: 'AND NOT (EXISTS (',
    test: T,
    why: '어드민이 반려하면 다시 가려져야 한다 — 표식은 대기 매장에만 효과가 있다.',
  },
  {
    name: '빈 표식도 노출로 친다',
    file: SQL,
    find: "AND COALESCE(sm_av.value, '') != ''",
    replace: 'AND 1 = 1',
    test: T,
    why: '값이 빈 표식은 "안 열림" 이다 — 지운 자리가 문을 열면 안 된다.',
  },
  {
    name: '휴업·폐업도 먼저 노출된다',
    file: ROUTE,
    find: "if (r.valid === '01' && r.status === '계속사업자') return 'granted'",
    replace: "if (r.valid === '01') return 'granted'",
    test: T,
    why: '진위가 맞아도 문 닫은 사업자는 사람이 본다.',
  },
  {
    name: '국세청 무응답을 통과로 친다',
    file: ROUTE,
    find: "  if (!r.ok) return 'manual'",
    replace: "  if (!r.ok) return 'granted'",
    test: T,
    why: '키가 없거나 응답이 없으면 지금처럼 사람 확인 — 확인 못 한 것을 확인된 것으로 치지 않는다.',
  },
]
