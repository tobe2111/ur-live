/** 2026-12-25 — 사장님 알림의 "사용 내역" 이 엉뚱한 화면을 연다 */
const T = 'src/tests/unit/store-deep-link-2026-10-10.test.tsx'
export default [
  { name: '🧾 판매 내역 링크 — 알림이 기프티콘 이력을 연다', file: 'src/shared/store-deep-link.ts', find: "orders: '/seller/orders',", replace: "orders: '/seller/voucher-orders',", test: T, why: '방금 쓰인 이용권을 찾으러 온 사장님이 0건을 본다.' },
  { name: '🧾 판매 내역 링크 — 이용권 화면의 판매 현황이 기프티콘 이력을 연다', file: 'src/components/deal/OwnerManageSheet.tsx', find: "sales: '판매 현황', salesPath: () => '/seller/orders'", replace: "sales: '판매 현황', salesPath: () => '/seller/voucher-orders'", test: T, why: '팔린 이용권이 없는 것으로 보인다.' },
]
