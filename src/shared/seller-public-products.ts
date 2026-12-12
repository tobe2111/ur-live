/**
 * 🛍️ 셀러 공개 페이로드(`GET /api/sellers/:id/public` — `/s/:slug` 의 서버 시드)에 동봉하는 상품 수 상한.
 *
 * 서버(`worker/utils/seller-public-payload.ts`)는 이 수만큼만 싣고, 화면(`SellerPublicPage`)은
 * **이보다 적게 왔으면 그게 전부**라고 보고 상품 목록 요청을 생략한다(이 수만큼 꽉 차 왔으면 더 있을 수 있어
 * 먼저 그리고 전체를 받는다). 두 쪽이 다른 수를 쓰면 상품이 조용히 잘린다.
 * ⚠️ 서버 쪽은 아직 리터럴 `8` 이다(그 파일은 크롤러 본문 작업과 겹쳐 손대지 않았다) — 둘이 같은지는
 *    `src/tests/unit/seller-seed-products-2026-12-12.test.ts` 가 대조한다.
 */
export const SELLER_PUBLIC_PRODUCTS_CAP = 8
