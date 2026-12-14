# 2026-12-14 `[LOADING_ADDITIVE]` 카톡 미리보기 = 가격 카드 (`buildDetailMeta` 호출에 UA 인자 한 개)

- 바꾼 잠금 파일: `src/worker/index.ts` — DETAIL 슬롯 메타 rewrite 의 `buildDetailMeta(...)` 호출에 `{ kakaoScrap: isKakaoScrapUa(UA) }` 인자 한 개 + import 한 줄.
  SSR inject·`caches.default.match`·`__SSR_INITIAL_DETAIL__`·0-RTT·청크 프리로드 **무변경**(메타 문자열만 UA 로 갈린다).
- 왜 안전한가: 이 HTML 은 엣지 캐시되지 않는다(워커가 매 요청 rewrite — index.ts 1093 주석). 그래서 카카오 봇에게 준 og:image 가 다른 봇·사람에게 섞이지 않는다.
- 대표 지시: *"가격이랑 할인율 얹어줘. 어떻게 나오는지 보여줄래?"* — 전권 위임(2026-11-25)에 따라 세션 실행.
- 가드: `src/tests/unit/pass-og-price-card-2026-12-14.test.ts` (UA 분기 제거 주입 → 빨간불 확인).
- 롤백: revert.
