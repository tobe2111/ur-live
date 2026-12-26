/** 2026-12-25 — 엑셀 옵션 재고 (판매 알림 두 건은 owner-merge-2026-12-26 으로) */
const P = 'src/tests/unit/product-sheet-2026-12-24.test.tsx'
export default [
  { name: '📄 끝손질 — 엑셀 옵션이 전부 품절로 들어간다', file: 'src/components/BulkUploadModal.tsx', find: 'options: p.options, //', replace: 'options: p.options.map((o) => ({ ...o, stock: 0 })), //', test: P, why: '올린 상품을 아무도 못 산다.' },
]
