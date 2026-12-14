# [LOADING_ADDITIVE] 2026-12-14 — 워커 fetch 맨 앞에 api.urdeal.kr 분기 한 줄

- 파일: `src/worker/index.ts` (`export default { fetch }` 의 `const host = …` 줄)
- 무엇: `host === 'api.urdeal.kr'` 일 때만 `routeApiHost`(features/open-api/api-host.ts)가 주소를 `/api/open/v1/…`·`/mcp`·`/openapi.json` 으로 바꿔 `app.fetch` 로 넘기거나 404/안내 JSON 으로 끝낸다.
- 잠긴 항목 영향: **없음**. SSR inject 블록·edge-cache·HOT_PATHS·`caches.default.match` 무수정. 소비자 호스트(urdeal.kr·www)는 비교 한 번(문자열 ===)만 더 탄다 — 몰 호스트 조회(D1/캐시)보다 앞이라 api 호스트는 그 조회도 안 탄다.
- 되돌리기: 그 줄의 `if (host === API_HOST) {…}` 삭제(또는 revert).
- 가드: `src/tests/unit/open-api-host-admin-keys-2026-12-14.test.ts` ①(배선 위치가 도메인 301·몰 호스트 조회보다 앞).
