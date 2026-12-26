# 2026-12-26 `[UNLOCK_LOADING]` 제목 탭 — 내 이용권 | 숙소 예약

대표 *"합칠 수 있는건 최대한 합쳐줘"*.

- `src/pages/MyVouchersPage.tsx` — 제목 `<h1>` 한 줄이 `TitleTabs` 로 바뀌었다(글자 크기·자리 그대로). 데이터 읽기(`refetchOnMount: 'always'`)·지도 lazy·목록은 안 건드렸다.
- `src/worker/index.ts` · `css-first-boot.ts` — 로그인한 사람의 제목 줄 서버 첫 화면이 `/my-stays` 도 그린다(`walletTabOf`). 종전 `/my-stays` 는 마이 하위 화면 머리줄이었다 — 그리는 조건(세션 쿠키 · 폰)은 같다.
- `src/App.tsx` — `WishlistPage` · `MyFollowsPage` · `MyStaysPage` 를 `lazyPage` 로 바꾸고 미리받기에 등록(추가). 옆 탭 코드를 0.6초 뒤 받아 눌러도 전체 로딩이 안 뜬다.
- `src/components/main/BottomNav.tsx` — 숙소 예약은 '내 이용권', 단골 가게는 '마이' 탭이 켜진다(추가). 유어샵 규칙은 그대로.

되돌리기: 이 커밋을 되돌리면 된다(주소·데이터 변경 없음).
