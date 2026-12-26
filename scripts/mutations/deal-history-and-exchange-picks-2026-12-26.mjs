const test = 'src/tests/unit/deal-history-and-exchange-picks-2026-12-26.test.tsx'
const D = 'src/shared/deal-history.ts'
export default [
  { name: '딜내역: 산 딜이 다시 + 로 보인다', file: D, find: '? -Math.abs(raw) : raw', replace: '? raw : raw', test, why: "라이브에서 산 돈이 '+7,500딜' 로 보였다" },
  { name: '딜내역: 충전을 결제한 원화로 읽는다', file: D, find: 'Number(tx.points_amount) || Number(tx.amount) || 0', replace: 'Number(tx.amount) || 0', test, why: '10,000원을 내고 8,500딜을 받았는데 10,000딜로 보였다' },
  { name: '딜내역: 결제하지 않은 충전이 보인다', file: D, find: "NOT (type = 'charge' AND payment_key IS NULL AND COALESCE(amount, 0) > 0) AND ", replace: '', test, why: '결제창만 열고 닫은 7건이 받은 딜로 보였다' },
  { name: '딜내역: 쓴 딜 칸이 회수된 줄을 놓친다', file: D, find: "out: `(type IN (${SPEND_IN}) OR COALESCE(NULLIF(points_amount, 0), amount) < 0)`", replace: 'out: `(type IN (${SPEND_IN}))`', test, why: '칸과 화면 부호가 갈린다' },
  { name: '딜내역: 빈 내역에도 고르는 칸을 그린다', file: 'src/pages/MyDealHistoryPage.tsx', find: '{(filter || total > 0) && <div', replace: '{<div', test, why: '누를 이유가 없는 버튼이다' },
  { name: '교환권추천어: 이용권 말을 낸다', file: 'src/features/products/api/search-picks.ts', find: 'exchange ? EXCHANGE_PICKS : SEARCH_PICKS', replace: 'SEARCH_PICKS', test, why: "'애견동반' 을 누르면 0건이었다" },
  { name: '교환권추천어: 화면이 범위를 안 보낸다', file: 'src/hooks/queries/usePopularSearches.ts', find: "exchange ? '/api/search/popular?scope=exchange' : '/api/search/popular'", replace: "'/api/search/popular'", test, why: '서버가 갈라 줘도 화면이 이용권 말을 받는다' },
  { name: '교환권추천어: 두 답이 한 캐시에 섞인다', file: 'src/features/products/api/products.routes.ts', find: "exchange ? 'search-picks-x1' : 'search-picks-v1'", replace: "'search-picks-v1'", test, why: '먼저 온 쪽의 말이 10분 동안 양쪽에 나온다' },
]
