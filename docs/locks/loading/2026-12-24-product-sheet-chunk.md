# 2026-12-24 [LOADING_ADDITIVE] 엑셀 읽기 코드를 셀러 묶음으로

- **무엇**: `vite.config.ts` `manualChunks` 에서 `lib/product-sheet`·`lib/read-table-file` 을 `app-seller-components` 로(기존 `product-template` 규칙과 한 줄).
- **왜**: 엑셀 올리기를 고치며 새로 생긴 모듈이 catch-all 로 `app-utils` 에, 다시 쓰이게 된 읽기 모듈이 `app-utils-deferred` 에 들어가 첫 화면 9곳이 1.7~3.2KB 무거워졌다(`check-surface-budgets` 빨간불).
- **예산**: 올리지 않았다. 옮긴 뒤 다시 재서 통과.
- **남은 것**: `lib/no-enter-submit`(0.2KB)은 손님 선물 받기 화면도 써서 공용에 둔다.
