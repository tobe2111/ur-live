const T = 'src/tests/unit/load-fail-honest-2026-12-23.test.tsx'
export default [
  { name: '불러오기실패: 장바구니가 비었다고 한다', file: 'src/pages/CartPage.tsx', find: ' : <EmptyCart />\n', replace: ' : null || <EmptyCart />\n', test: T, why: '담아 둔 것이 날아간 줄 안다.' },
  { name: '불러오기실패: 모르는 잔액이 0딜', file: 'src/pages/MyDealHistoryPage.tsx', find: "balance === undefined ? '-' : formatNumber(balance)", replace: 'formatNumber(balance ?? 0)', test: T, why: '돈이 사라진 것처럼 보인다.' },
  { name: '불러오기실패: 저장 실패 알림까지 끈다', file: 'src/lib/quiet-load-errors.ts', find: "  if ((method || 'get').toLowerCase() !== 'get') return false\n", replace: '', test: T, why: '수량 변경이 실패해도 손님이 모른다.' },
]
