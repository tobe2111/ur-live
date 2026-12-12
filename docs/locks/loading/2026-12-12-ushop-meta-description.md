# 2026-12-12 `[LOADING_ADDITIVE]` 유어샵 서버 메타 설명을 진열 내용으로 (CURATOR 한 줄)

- 바꾼 잠금 파일: `src/worker/index.ts` — CURATOR 슬롯 메타의 `cDesc` 한 줄(시드 JSON 을 한 번 더 읽어 핀·사업자 진열을 꺼낸다) + import 한 줄.
  잠금표의 `src/pages/SellerPublicPage.tsx` 도 `<SEO description>` 한 줄만 바꿨다(`__SSR_INITIAL_SELLER__` 즉시 사용은 무변경).
- 대표 승인: 전권 위임(`docs/decisions/archive/2026-11-25-full-delegation.md`)에 따라 세션 실행. 상위 세션의 SEO 묶음 지시(라이브 Yeti 실측).
- 무엇을 왜: 라이브 유어샵 설명 14~33자(`/u/jiwon1228` 은 소개 한 줄 `전국의 맛집을 소개합니다.` 14자, `/s/*` 는
  `{가게}의 이용권·상품을 유어딜 유어샵에서 만나보세요.`). 새 SSOT `src/shared/seo/ushop-description.ts` 가 이름·소개·진열 개수·
  앞쪽 상품 셋의 이름·판매가(할인율)를 싣는다(실측 시드로 131~143자). 서버 SELLER(`surface-ssr-meta.ts`)·CURATOR(`index.ts`)·
  클라 `CuratorPage`·`SellerPublicPage` 가 같은 함수를 부른다. 사업자 유어샵(`linked_seller`)이면 화면이 그리는 가게 상품을, 아니면 핀을 쓴다.
- 불변으로 지킨 잠금 항목: SSR 슬롯·`caches.default.match`·첫 화면·noscript·og:image·canonical·JSON-LD 조립 — 무변경(JSON-LD 의 description 은 같은 `cDesc` 를 받는다).
  봇 셸(`/u/:handle` og 블록, 2407행 부근)은 DB 에서 이름·소개만 읽으므로 종전 폴백(`ushopDescFallback`)을 그대로 둔다.
- 가드: `src/tests/unit/seo-crawler-meta-batch-2026-12-12.test.ts` ① · 주입 `scripts/mutations/seo-crawler-meta-batch-2026-12-12.mjs`(서버 /s/ 되돌림 · 업종 단정) 빨간불 확인.
  `meta-copy-no-emdash-2026-10-14.test.ts` ⑤ 의 개수(2 → 1)와 `surface-ssr-meta.test.ts` 의 200자 기대를 새 모양으로 재조준.
- E4 판정: 배포 뒤 `curl -A 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)' https://urdeal.kr/u/jiwon1228 | grep -o '<meta name="description"[^>]*>'` 이 진열 상품·가격을 담는지.
- 롤백: `cDesc` 줄을 `String(cur.bio || '').slice(0, 200) || ushopDescFallback(cName)` 으로, `surface-ssr-meta.ts` 설명을 종전 두 줄로.
