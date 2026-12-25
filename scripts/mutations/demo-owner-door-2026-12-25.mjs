/** 2026-12-25 — 예시 이용권과 그 가게의 진짜 사장님 */
const D = 'src/tests/unit/demo-owner-door-2026-12-25.test.tsx'
const R = 'src/tests/unit/store-report-2026-09-21.test.ts'
const U = 'src/worker/utils/retire-demo.ts'
export default [
  { name: '🏪 예시와 사장님 — 예시가 아닌 것까지 내린다', file: U, find: "WHERE p.id = ? AND p.seller_id IS NULL AND p.is_active = 1 AND ${demoSlugSql('p')}", replace: "WHERE p.id = ? AND p.is_active = 1", test: D, why: '교환권이나 파는 매장의 이용권이 사라진다.' },
  { name: '🏪 예시와 사장님 — 정지된 매장도 예시를 내린다', file: U, find: "s.status IN ('approved', 'pending')", replace: "1 = 1", test: D, why: '반려된 가짜 등록이 예시를 지운다.' },
  { name: '🏪 예시와 사장님 — 매시간 도는 자리가 빠진다', file: 'src/worker/scheduled.ts', find: "('demo-retire', async", replace: "('demo-retire-off', async", test: D, why: '등록해도 지어낸 가격이 남는다.' },
  { name: '🏪 예시와 사장님 — 제보해도 안 내린다', file: 'src/worker/utils/store-reports.ts', find: "demoOnly && reason === 'not_my_listing' && !!res", replace: "false", test: R, why: '사장님이 내려 달라고 할 길이 없다.' },
  { name: '🏪 예시와 사장님 — 두 번째 가게 제보가 버려진다', file: 'src/worker/utils/store-reports.ts', find: "demoOnly ? -productId :", replace: "demoOnly ? -1 :", test: R, why: '(매장, 제보자) 중복 막기에 걸린다.' },
  { name: '🏪 예시와 사장님 — 같은 신청 버튼이 다시 둘', file: 'src/features/group-buy/FcfsApplyBlock.tsx', find: "  if (reserveAlert || alert) return null\n", replace: '', test: 'src/tests/unit/open-alert-2026-12-22.test.tsx', why: '본문 칸과 하단 바에 같은 버튼이 둘 뜬다.' },
  { name: '🏪 예시와 사장님 — 등록 화면이 이름을 안 받는다', file: 'src/pages/store-new/StoreFindStep.tsx', find: 'useState(initialQuery)', replace: "useState('')", test: D, why: '사장님이 자기 가게를 다시 쳐서 찾아야 한다.' },
  { name: '🏪 예시와 사장님 — 갈 곳 없는 가게 보기 버튼', file: 'src/pages/GroupBuyDetailPage.tsx', find: 'detail.seller_handle || detail.seller_username || detail.seller_id ? goStore : undefined', replace: 'goStore', test: D, why: '눌러도 아무 일도 없다.' },
  { name: '🏪 예시와 사장님 — 제보 하루 상한이 풀린다', file: U, find: 'if (Number(n?.n) >= REPORT_TAKEDOWNS_PER_DAY) return false', replace: '', test: R, why: '로그인 없이 예시를 전부 내릴 수 있다.' },
]
