/**
 * 🧮 셀러 대시보드 2차 (D3·A2·B2·C, 2026-09-15) — 주입 매니페스트.
 * 가드: src/tests/unit/seller-d3-2026-09-15.test.ts
 */
const TEST = 'src/tests/unit/seller-d3-2026-09-15.test.ts'

export default [
  {
    name: '🧮 D3 토큰이 어드민 래퍼로 새어 든다 (어드민 카드까지 8px)',
    file: 'src/index.css',
    find: '.seller-light-theme,\n.admin-light-theme {\n  --background: 0 0% 96%;',
    replace: '.seller-light-theme,\n.admin-light-theme {\n  --dash-radius: 8px;\n  --background: 0 0% 96%;',
    test: TEST,
    why: '공용 부품이 변수를 읽는 구조라, 변수를 어드민 스코프에 두는 순간 어드민도 D3 가 된다 — "셀러만" 이 이 설계의 약속이다.',
  },
  {
    name: '🧮 요약 API 가 앉을 수 없는(정지) 매장까지 센다 (좌석 전환은 거부되는데 합계엔 들어간다)',
    file: 'src/features/seller/api/seller-operators.routes.ts',
    find: "      .filter(s => isSeatableStoreStatus(s.status))\n      .slice(0, MAX_SUMMARY_STORES)",
    replace: '      .slice(0, MAX_SUMMARY_STORES)',
    test: TEST,
    why: '좌석 토큰(/stores/:id/token)과 같은 판정(isSeatableStoreStatus — 2026-09-20 부터 대기·반려 포함, 정지 제외). 요약이 그 밖을 세면 화면의 합계와 전환 가능한 매장이 어긋난다.',
  },
  {
    name: '🧮 요약 API 의 오늘 판정이 /dashboard/stats 와 갈린다 (UTC 날짜)',
    file: 'src/features/seller/api/seller-operators.routes.ts',
    find: "WHERE seller_id IN (${marks}) AND status IN ${PAID_ORDER_SQL} AND DATE(created_at, '+9 hours') = ?",
    replace: "WHERE seller_id IN (${marks}) AND status IN ${PAID_ORDER_SQL} AND DATE(created_at) = ?",
    test: TEST,
    why: '두 API 가 같은 "오늘" 을 말해야 합계 행과 현재 좌석 타일이 맞는다 — 2026-09-14 에 고친 UTC 어긋남이 여기서 재발할 자리.',
  },
]
