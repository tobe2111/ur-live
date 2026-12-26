# 2026-12-26 — `/search?scope=exchange` 첫 화면 문구와 추천어 [LOADING_ADDITIVE]

`worker/index.ts` 의 `/search` 분기에 인자 하나(`searchScopeOf(url.search)`)를 더했다. 서버 첫 화면이 교환권 범위면 안내 문구만 다르게 그린다(앱의 `searchCopyOf` 와 같은 값이라 밀림 0). 이용권 검색의 출력은 글자 하나 안 바뀐다.
`products.routes.ts` 의 추천어 창구는 `?scope=exchange` 일 때 다른 KV 키(`search-picks-x1`, 10분)를 쓴다. 캐시 헤더는 그대로다.
