# 2026-12-23 부산 애견 동반 안내 첫 화면 `[LOADING_ADDITIVE]`

- 대표 "응 만들어줘"(부산 애견 동반 안내 화면). 새 화면 `/pet/busan` 하나를 더한 것이고 기존 화면의 갈래는 그대로다.
- `src/worker/index.ts`: 시드 슬롯 `PETPLACES`(마감 600ms, 새 가게와 같은 값)와 첫 화면 갈래 하나. 장소가 5곳보다 적으면 noindex.
- `cache-prewarm.ts` HOT_PATHS 에 `/api/public/pet-places?area=busan` 추가. 이 요청이 장소 목록도 조금씩 채운다.
- `css-first-boot.ts`·`generate-critical-css.mjs`·`route-surface.ts`: 표면 `petBusan` 추가.
- `cf-image.ts` EXTERNAL_PROXY_HOSTS 와 `/api/image/resize` ALLOWED_HOSTS 에 `tong.visitkorea.or.kr` **추가**(제거 없음). 장소 사진을 80px 칸에 맞게 줄여 받는다.
- 시험 `pet-places-2026-12-23`, 주입 9건. 되돌리기: 이 커밋 revert.
