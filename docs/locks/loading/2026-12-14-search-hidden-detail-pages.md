# 2026-12-14 `[LOADING_ADDITIVE]` 상품별 외부 검색 미노출을 이용권·숙소 상세에도 (`<SEO noindex>` 한 줄 · 상세 API 필드 한 개)

- 바꾼 잠금 파일: `src/pages/GroupBuyDetailPage.tsx` — `<SEO>` 에 `noindex` prop 한 줄(`__SSR_INITIAL_DETAIL__` 즉시 사용·CountdownRing·폴링·below-fold lazy 무변경).
  `src/features/group-buy/api/group-buy-public.routes.ts` — 상세 응답에 `search_hidden: true` 를 **숨김일 때만** 싣는다(그 외 상품 응답 byte-동일, Cache-Control·CDN-Cache-Control 분리·tiers parse 무변경).
- 대표 지시: *"검색 노출이라는 건 구글이나 외부 사이트에 노출되는걸 얘기하는거야"* → *"응 다 해줘 이상적으로"*. 전권 위임(2026-11-25)에 따라 세션 실행.
- 무엇을 왜: 판매자 스위치(#2589)가 모든 상품 수정 화면에 보이는데 효과는 `/products/:id` 에만 있었다 — 이용권(`/pass`)·숙소(`/stays`)는 꺼도 색인됐다.
  이제 서버 메타(`buildDetailMeta`·`buildStayDetailMeta`)·화면 `<SEO>`·sitemap 이용권 쿼리가 같은 키(`product_supply_meta.search_noindex`)를 본다.
- 가드: `src/tests/unit/search-visibility-2026-12-14.test.ts` (서버 메타 주입 빨간불 확인).
- 롤백: revert.
