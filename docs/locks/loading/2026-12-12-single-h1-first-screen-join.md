# 2026-12-12 `[LOADING_ADDITIVE]` 첫 화면 + 크롤러 요약 조립 아홉 자리를 한 도우미로 (제목 h1 하나)

- 바꾼 잠금 파일: `src/worker/index.ts` — HTMLRewriter SSR inject 블록의 `#root` 조립 아홉 자리(stays · region · life · urshorts · map · search · faq · legal · landing)에서
  `xFirst + xNs` 를 `joinFirstScreenNoscript(xFirst, xNs)` 로 바꿨다. import 한 줄 추가(`./utils/first-screen-join`). 줄 수 불변.
- 대표 승인: 전권 위임(`docs/decisions/archive/2026-11-25-full-delegation.md`)에 따라 세션 실행. 상위 세션의 SEO 묶음 지시(라이브 Yeti 실측 기반).
- 무엇을 왜: 라이브 실측(Yeti UA, 2026-12-12) `/region/*` · `/faq` · `/terms` · `/refund` · `/stays` · `/urshorts` 서버 HTML 에 `<h1>` 이 둘이었다
  (첫 화면 빌더의 제목 + `buildStaticSurfaceNoscript` 의 `h1Of(crumb)`). noscript 제목은 첫 화면이 없던 시절(2026-10-12)에 넣은 것이고,
  표면들이 하나씩 서버 첫 화면을 얻으면서 겹쳤다. 도우미는 첫 화면에 `<h1` 이 있을 때만 noscript 의 첫 `<h1>…</h1>` 을 뺀다.
- 불변으로 지킨 잠금 항목: 첫 화면 HTML 자체 · 로더(`urdealLoaderHtml`) 위치 · 실패 폴백(`xNs + urdealLoaderHtml`) · `caches.default.match` 직접 read · SSR 슬롯 · 예열 키 — 전부 무변경.
  첫 화면에 h1 이 없는 표면(지도·검색·랜딩)은 출력이 **byte-동일**이다. 사람 화면도 그대로다(JS 가 돌면 noscript 는 렌더되지 않는다).
- 가드: `src/tests/unit/seo-crawler-meta-batch-2026-12-12.test.ts` ⑥-2(실제 빌더로 faq·terms·refund·region·urshorts 조립 시 h1 정확히 1 · 아홉 자리 배선 고정).
  주입 `scripts/mutations/seo-crawler-meta-batch-2026-12-12.mjs` 두 건(도우미 무력화 · FAQ 자리 우회) 빨간불 확인. 기존 배선 시험 5개(faq·legal·stays·landing·urshorts)의 고정 문자열과
  `landing-first-screen-2026-11-10.mjs` 주입 앵커를 새 모양으로 재조준.
- E4 판정: 배포 뒤 `curl -A 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)' https://urdeal.kr/faq | grep -c '<h1'` 이 1(같은 방법으로 `/region/서울` · `/terms` · `/refund` · `/stays` · `/urshorts`).
  첫 화면 HTML 이 같아 FCP·CLS 영향은 없다고 보지만 `node scripts/measure-live-vitals.mjs /faq /region/서울` 로 확인할 것.
- 롤백: index.ts 의 아홉 자리를 `xFirst + xNs` 로 되돌린다(도우미 파일은 남아도 무해).
