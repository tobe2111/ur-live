# 2026-12-12 `[LOADING_ADDITIVE]` 셀러 유어샵(`/s/:slug`) — 시드에 동봉된 상품을 첫 렌더에 쓴다

- 바꾼 잠금 파일: `src/pages/SellerPublicPage.tsx` — `__SSR_INITIAL_SELLER__` 시드의 `products`(서버가 2026-10-14 부터 최대 8개 동봉)를
  상품 목록의 **동기 초기값**으로 쓰고, 상한(8) 미만이면 `/api/products?seller_id` 요청을 생략한다(꽉 차 왔으면 먼저 그리고 전체를 받는다).
- 대표 승인: 전권 위임(`docs/decisions/archive/2026-11-25-full-delegation.md`) — 세션 실행.
- 무엇을 왜: 라이브 `/s/store_mt9rvbhg1i6`(폰 4G·CPU 4배) CLS **0.088**. 높이 추적: 마운트(≈1.4s) 때 헤더 판 72px·본문 130px →
  `/api/products?seller_id=14&limit=100` 응답(≈1.9s) 뒤 헤더 판 103px(숫자 줄 `이용권 1` 31px 추가)·본문 293px. 시드엔 그 상품이 이미 있었다(`products: 1건`, x-ssr-status `SELLER:edge-hit`).
- 불변으로 지킨 잠금 항목: `__SSR_INITIAL_SELLER__` 즉시 사용(`readSellerSeed` 정체성 검증 그대로) · `/u/` 경로의 `productsSeed` 우선(그 값이 있으면 새 경로는 안 탄다) · `limit=100` 클라 요청.
- 서버(`worker/utils/seller-public-payload.ts`)는 **무변경**(리터럴 8 — 같은 시간 크롤러 본문 작업과 겹쳐 손대지 않음). 상한 상수 `src/shared/seller-public-products.ts` 와 그 리터럴이 같은지 시험이 대조한다.
- 가드: `src/tests/unit/seller-seed-products-2026-12-12.test.ts`(주입: 초기값·요청 생략 되돌리기 → 2 fail 확인 후 복원) · `linkshop-products-seed.test.ts` 재조준(productsSeed 우선 불변).
- E4 판정: 배포 뒤 `node scripts/measure-live-vitals.mjs /s/store_mt9rvbhg1i6` → CLS ≤ 0.005, `/api/products?seller_id` 요청 없음.
- 롤백: 초기값·`embeddedComplete` 두 줄 되돌리기.
