# 2026-12-12 `[LOADING_ADDITIVE]` 짧던 메타 설명을 80~160자로 · 교환권 facet 요약에 카테고리 한 줄

- 바꾼 잠금 파일: `src/worker/index.ts` 두 자리뿐이다.
  1. `/blog` 메타의 `const bd` 를 새 상수 `BLOG_LIST_DESCRIPTION`(`src/shared/seo/blog-list-seo.ts`)로 + import 한 줄.
  2. 교환권 첫 화면 경로의 `voucherFacetNoscript(url.pathname)` 에 `url.search` 를 넘긴다.
- 대표 승인: 전권 위임(`docs/decisions/archive/2026-11-25-full-delegation.md`)에 따라 세션 실행. 상위 세션의 SEO 묶음 지시(라이브 Yeti 실측).
- 무엇을 왜:
  - `/blog` 설명 77자(서버)와 41자(클라 ko 번역)가 두 벌이었다 → 한 상수 133자를 둘이 읽는다.
  - `/vouchers?category=*` 21쪽의 `<noscript>` 가 같은 103자 링크 목록이었다 → 그 카테고리의 설명 한 줄(`<p>`, 메타 설명과 같은 문장)을 앞에 둔다.
    상품 이름·가격은 넣지 않는다(첫 화면이 이미 그렸다 — `voucher-facet-firstscreen-2026-10-18.test.ts` ⑤ 의 규칙).
- 불변으로 지킨 잠금 항목: SSR 슬롯·`caches.default.match`·교환권 첫 화면 HTML·facet 링크 목록·폴백 경로(`buildStaticSurfaceNoscript`) — 무변경.
- 같은 커밋의 잠금표 밖 변경: 정적 표면 설명(`consumer-surface-table.ts`) · 지역(`regionMetaDescription`·`REGION_HUB_DESCRIPTION`) ·
  숙소 상세(`stay-description.ts`, 서버 `detail-ssr-meta.ts` 와 클라 `StayDetailPage` 가 한 함수) · FAQ 클라 메타를 SSOT 직접 · 상권 리포트 지역 쪽.
- 가드: `src/tests/unit/seo-crawler-meta-batch-2026-12-12.test.ts` ③·③-2 · 주입 4건 추가(빨간불 확인).
  재조준: `urshorts-surface-seo-2026-10-13.test.ts` ④(메타가 화면 한 줄로 **시작**) · 주입 앵커 `voucher-facet-copy` · `legal-surface-body` 2 · `voucher-facet-firstscreen` 2.
- E4 판정(배포 뒤): `curl -A 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)' 'https://urdeal.kr/vouchers?category=%EC%B9%98%ED%82%A8'` 의 noscript 에 `치킨 기프티콘 교환권` 문장 ·
  `/blog`·`/region/서울`·`/stays/2944`·`/faq` 의 `<meta name="description">` 이 80~160자.
- 롤백: `const bd = BLOG_LIST_DESCRIPTION` 을 종전 문자열로, `voucherFacetNoscript(url.pathname, url.search)` 의 두 번째 인자를 뺀다(함수 기본값 `''` 이 종전 출력).
