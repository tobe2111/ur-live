/**
 * 🪑 좌석 전환 → 판매 캐시 리셋 (2026-12-20 에이전시 '플레이가비를 눌렀는데 휴일도가 나옴') — 주입 매니페스트.
 * 가드: src/tests/unit/seat-switch-seller-cache-2026-12-20.test.ts
 */
const TEST = 'src/tests/unit/seat-switch-seller-cache-2026-12-20.test.ts'

export default [
  {
    name: '[좌석 전환] 좌석 세대가 올라도 판매 캐시를 안 비운다',
    file: 'src/lib/seller-seat.ts',
    find: "  void import('./react-query').then((m) => m.resetSellerQueriesOnSeatChange()).catch(() => null)\n",
    replace: '',
    test: TEST,
    why: '매장을 바꿔도 앞 매장의 이용권 목록이 그대로 보인다(refetchOnMount:false).',
  },
  {
    name: '[좌석 전환] 리셋 범위가 손님 캐시까지 넓어진다',
    file: 'src/lib/react-query.tsx',
    find: '  return queryClient.resetQueries({ queryKey: [SELLER_QUERY_ROOT] })',
    replace: '  return queryClient.resetQueries()',
    test: TEST,
    why: '가게를 바꿀 때마다 손님 화면(주문·검색) 캐시까지 날아가 다시 받는다.',
  },
  {
    name: '[좌석 전환] 에이전시 매장 진입이 세대를 안 올린다',
    file: 'src/pages/agency-console/agency-api.ts',
    find: '  bumpSeatGeneration()\n  return { ok: true }',
    replace: '  return { ok: true }',
    test: TEST,
    why: '에이전시 콘솔에서 매장을 바꿔도 캐시 리셋이 안 돌아 엇갈림이 재발한다.',
  },
]
