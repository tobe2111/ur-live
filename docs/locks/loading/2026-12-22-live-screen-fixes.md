# 2026-12-22 [UNLOCK_LOADING] 라이브 점검에서 찾은 화면 고침

대표 "응 모두 고쳐서 배포하고 매장 질문지도 만들어줘". 전권 위임(2026-11-25)에 따라 실행.

- `worker/index.ts`: 로그인 서버 첫 화면에 `returnUrl` 을 넘긴다. 입점(`/store/new`)에서 온 사람은 사장님 문구를 본다. 앱도 같은 함수(`isStoreLogin`)로 정해 문구가 바뀌어 보이지 않는다. 요청 수·캐시 규칙은 그대로.
- `shared/stays-list.ts`: 숙소 첫 줄이 실제로 예약되는 숙소. 서버와 앱이 같은 함수를 쓴다. 자석 스크롤에 `scroll-px-4`(줄이 16px 밀려 뜨던 것).
- `curator.routes.ts`: 연결된 가게가 비었으면 담은 이용권을 싣는다. 이때는 유어샵 서버 첫 화면도 처음으로 그려진다(종전엔 가게 화면이라 로더뿐).
- `WishlistHeart`: 자리(`absolute`)를 받으면 `relative` 를 안 붙인다. 두 클래스가 같이 있으면 CSS 순서상 `relative` 가 이긴다.

되돌리기: PR revert 하나. DB 변경 없음.
