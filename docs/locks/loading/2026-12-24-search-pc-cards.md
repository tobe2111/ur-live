# 2026-12-24 — 검색 PC 첫 화면 · 상세 비슷한 이용권 `[LOADING_ADDITIVE]`

- `src/worker/index.ts`: `/search` 결과 HTML 과 사진 미리 받기에 폰/PC 판정을 넘긴다. PC 는 사진 카드 격자를 그리고 88px 썸네일을 미리 받지 않는다(안 쓰는 사진이다). SSR 주입·캐시 키·교체 순서는 그대로.
- `src/pages/GroupBuyDetailPage.tsx`: '이 가게의 다른 이용권' 이 받던 목록에서 비슷한 이용권을 고른다. 요청 수는 그대로이고 맨 아래가 보일 때만 돈다. 판매자 없는 이용권도 같은 조건에서 한 번 받는다.
- `src/worker/utils/deal-card-first-screen.ts`: 홈 첫 화면의 카드 함수를 그대로 옮겼다(마크업 0 변경). 검색 첫 화면 CSS 가 40KB 상한을 넘어서다.
- 되돌리기: 이 커밋 revert.

## 배포 뒤 실측과 수리 (같은 날)
PC `/search?q=왁싱` LCP 1052~1552ms → 1796~2240ms. 서버 카드가 작은 폭(200), 앱이 큰 폭(400)이라 첫 화면 사진을 두 번 받았다. 검색과 지역(`/region/*`, 전부터 있던 것) PC 첫 화면을 `HOME_CARD_IMG_WIDTH_LG` 로 맞췄다.
