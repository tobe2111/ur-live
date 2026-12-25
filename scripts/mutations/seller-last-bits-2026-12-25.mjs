/** 2026-12-25 — 판매 알림 · 엑셀 옵션 재고 */
const N = 'src/tests/unit/store-notifications-in-my-2026-10-12.test.tsx'
const P = 'src/tests/unit/product-sheet-2026-12-24.test.tsx'
const UI = 'src/pages/user-profile/seller-section/StoreNotifications.tsx'
export default [
  { name: '🔔 끝손질 — 알림을 못 불러오면 없다고 말한다', file: UI, find: 'catch { setFailed(true) }', replace: 'catch { setItems([]) }', test: N, why: '장애 때 새 주문을 놓친다.' },
  { name: '🔔 끝손질 — 좌석을 못 받아도 다른 가게 화면을 연다', file: UI, find: 'if (await enterStoreSeat(n.sellerId)) leaveAfterClose(t.path)', replace: 'if ((await enterStoreSeat(n.sellerId)) || true) leaveAfterClose(t.path)', test: N, why: '지금 가게 자료를 다른 가게 것으로 읽는다.' },
  { name: '📄 끝손질 — 엑셀 옵션이 전부 품절로 들어간다', file: 'src/components/BulkUploadModal.tsx', find: 'options: p.options, //', replace: 'options: p.options.map((o) => ({ ...o, stock: 0 })), //', test: P, why: '올린 상품을 아무도 못 산다.' },
]
