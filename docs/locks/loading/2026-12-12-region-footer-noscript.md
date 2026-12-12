# 2026-12-12 `[LOADING_ADDITIVE]` 지역 화면 크롤러 문서에 화면 푸터(SiteFooter) 링크

- 바꾼 잠금 파일: `src/worker/index.ts` 세 자리.
  1. 지역(시도·시군구) 분기 `const regionNs = …` 끝에 `+ siteFooterNoscriptFor(url.pathname)`.
  2. 정적 표면 기본 분기 `const staticNs = … + siteFooterNoscriptFor(url.pathname)` — `/region` 허브만 값이 있고 나머지 경로는 `''`(byte-동일). `staticNs + urdealLoaderHtml` 자리는 그대로.
  3. import 한 줄에 `siteFooterNoscriptFor` 추가.
- 대표 승인: 전권 위임(`docs/decisions/archive/2026-11-25-full-delegation.md`)에 따라 세션 실행. 상위 세션의 SEO 묶음 지시(라이브 Yeti 실측).
- 무엇을 왜: Yeti 로 받은 문서에서 `/about`·`/faq`·`/privacy`·`/terms/seller` 로 가는 링크가 **홈 하나뿐**이었다(`/faq`·`/about`·`/vouchers`·`/region`·`/blog`·`/stays` 전부 0).
  지역 화면 33쪽은 사람에게 `SiteFooter` 를 그리는데 크롤러 문서엔 없었다 ⇒ 홈과 **같은** 푸터 noscript(`homeFooterNoscript`, SiteFooter 와 한 벌 — `home-footer-noscript-2026-10-24.test.ts`)를 붙인다.
  푸터를 안 그리는 화면(`/faq`·`/blog`·`/stays` …)에는 주지 않는다(크롤러 전용 링크 = 클로킹).
- 불변: 로더(`urdealLoaderHtml`)는 끝에 그대로 · 첫 화면 HTML · SSR 슬롯 · `caches.default.match` 무변경. `<noscript>` 라 사람 화면 byte-동일.
- 같은 커밋: `landing-seo.ts` 에 `/introduce`(약관 버튼 셋)·`/join`(홈·교환권)·`/about`(입점·소개) 링크 — 그 화면에 실제로 있는 목적지만(시험이 페이지 소스와 대조).
  `/gdpr` 은 소비자 화면 어디에도 링크가 없어 **넣지 않았다**.
- 가드: `seo-crawler-meta-batch-2026-12-12.test.ts` ④ + 주입 4. 재조준: `home-footer-noscript-2026-10-24` ③ import 줄 · 주입 앵커 1(`crawler-heading` /about).
- E4 판정(배포 뒤): `curl -A 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)' https://urdeal.kr/region/%EC%84%9C%EC%9A%B8 | grep -c 'href="/terms/seller"'` ≥ 1.
- 롤백: 세 자리에서 `siteFooterNoscriptFor(...)` 를 지운다.
