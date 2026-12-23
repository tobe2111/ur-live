# 상권 리포트에 자료 날짜 한 줄 (2026-12-23) [LOADING_ADDITIVE]

서울 화면이 "최근 90일, 새로 연 가게 121곳" 이라고 말하는데 실제 자료는 10월 23일까지였다.
총계 아래에 "2026.10.23까지 모은 자료예요." 를 더했다. 서버 첫 화면과 앱이 `shared/area-report-page.ts` 의 `areaAsOf` 하나를 같이 쓴다.

같은 응답에 `collect: { state, at }` 을 실었다. 정해진 낱말만 나간다:
`ok` · `not_run` · `not_configured` · `filter_ignored_*` · `api_<상태번호>` · `stale` · `error`.
확인: `GET /api/public/area-report?region=서울` 의 `collect.state`. 되돌리기는 이 커밋 revert.
