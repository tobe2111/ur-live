/**
 * 📷 상품 수정 화면의 사진 목록 (2026-12-15) — 주입 매니페스트.
 * 가드: src/tests/unit/edit-photos-load-2026-12-15.test.ts
 * 둘 다 **에러가 안 나는 결함**이다 — 저장은 "성공" 인데 사진이 사라지거나 안 붙는다.
 */
const TEST = 'src/tests/unit/edit-photos-load-2026-12-15.test.ts'
const ROUTE = 'src/features/seller/api/seller-orders.routes.ts'

export default [
  {
    name: '[수정 사진] GET 이 사진 목록을 다시 안 돌려준다',
    file: ROUTE,
    find: 'p.detail_images, p.images, p.category, p.product_type,',
    replace: 'p.detail_images, p.category, p.product_type,',
    test: TEST,
    why: '사진 5장인 이용권이 수정 화면에서 1장으로 보이고, 저장하면 나머지 4장이 사라진다.',
  },
  {
    name: '[수정 사진] PUT 이 한도 넘는 사진 목록을 다시 조용히 건너뛴다',
    file: 'src/features/seller/api/product-field-writers.ts',
    find: '    if (v.length > cap) return { tooLarge: f };',
    replace: '    if (v.length > cap) continue;',
    test: TEST,
    why: '"저장됐어요" 가 뜨는데 사진은 그대로다(2026-12-15 휴일도 부산점).',
  },
]
