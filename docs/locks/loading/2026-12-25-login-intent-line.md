# 로그인 첫 화면 한 줄에 `intent` 를 넘긴다 (2026-12-25) [LOADING_ADDITIVE]

`src/worker/index.ts` 의 `buildGuestFirstScreen(...)` 호출에 `url.searchParams.get('intent')` 한 인자를 더했다.
하트·담기를 누르고 온 사람에게 서버 첫 화면과 앱이 같은 한 줄을 그리기 위해서다(다르면 글자가 바뀌어 보인다). 다른 화면·캐시·시드는 그대로다.
