# [LOADING_ADDITIVE] 없는 부품(/assets/*)은 200 HTML 이 아니라 404 (2026-12-22)

**증상**: PR 2679 배포 직후 라이브 여러 화면이 빈 화면. 콘솔 `Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html"`.

**원인**: 배포가 전 세계로 퍼지는 몇 초 동안 새 HTML 이 부르는 새 해시 부품을 **옛 배포**가 받는다. 그 배포엔 파일이 없어 Pages 가
SPA 폴백(홈 HTML, 200)을 주고, `/assets/*` 의 1년 캐시 헤더가 붙어 **그 엣지 지역에 저장**된다. `Origin` 헤더가 있는 요청(모듈 스크립트)의
사본만 굳어서 `curl` 로는 멀쩡해 보인다 — **확인할 땐 `-H "Origin: https://urdeal.kr"` 을 붙일 것.**

**고침**: `public/assets/404.html` 추가(Pages 는 404 의 Cache-Control 을 no-store 로 강제) + `Cloudflare-CDN-Cache-Control` 제거.

**로컬 재현**(`wrangler pages dev`, 없는 부품 요청):

| | 상태 | Cache-Control | 엣지 전용 헤더 |
|---|---|---|---|
| 고치기 전 | 200 HTML | 1년 immutable | 1년 |
| 404.html 만 추가 | 404 | no-store | **1년(함정)** |
| 지금 | 404 | no-store | 없음 |

있는 부품은 셋 다 200 · 1년 immutable 로 같다.

**틀렸던 판단**: 2026-11-09 `_headers` 의 "위험은 옛 해시 주소에만 생긴다". 새 해시도 옛 배포에 도착한다.

**되돌리기**: 이 PR revert.
