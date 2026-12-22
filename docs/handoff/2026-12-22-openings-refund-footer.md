# 2026-12-22 새 가게 목록 · 환불 약속 · 맨 아래 문구 · 체험단 · 블로그 태그 · 소개 사진

대표 "다른 개선할 것도 찾아줘" → 여섯 가지 보고 → "응".

- 완료분: `/new-openings` 는 식당·카페·미용만(학원·편의점 제외), 지역 버튼은 시·도 기준 · 자동환불 문구에 "숙소·교환권 제외"(내 이용권 비로그인 화면, 결제 화면, 입점 안내) · 맨 아래 배송 문구를 "결제 즉시 이용권 발급" 으로 · 체험단 화면을 밝은/어두운 테마 둘 다로, 메뉴 링크 제거 · 블로그 태그 최대 8개 · `/partners`·`/influencer`·`/about` 첫 사진을 서로 다르게. 시험 `openings-refund-footer-2026-12-22`, 주입 7건.
- 이어받는 세션의 첫 액션: `curl https://live.ur-team.com/api/public/new-openings?limit=120` 의 `category` 에 학원이 0건인지 본다.
- 틀렸던 판단: 이용권 상세의 구매 창 문구(`DealPurchaseBox`·`DealBottomBar`)도 고치려 했으나, 숙소는 `/stays` 로 넘어가 그 창을 안 쓴다. 그래서 그 둘은 그대로 두고, 숙소도 함께 쓰는 결제 화면(`TossWidgetPayPage`)만 고쳤다.
- 남은 것: 체험단을 다시 모집하면 `SiteFooter`·`home-footer-noscript` 에 `/experience` 링크를 되돌린다(주소는 그대로 열린다).
