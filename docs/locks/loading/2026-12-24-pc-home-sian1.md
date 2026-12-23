# 2026-12-24 [LOADING_ADDITIVE] PC 홈 시안 1

- `src/worker/index.ts` PC 홈 갈래: 배너 시드를 기다리지 않는다. 네비 + 지역 그림 + 찾기 판 + 종류 다섯 + 첫 섹션을 그린다. 지역 그림은 폰 홈과 같은 쿠키(`ur_home_hero`)로 고르고 LCP preload 헤더를 단다.
- 둘째 섹션과 유어쇼츠는 서버가 더 그리지 않는다. 첫 섹션과 둘째 섹션 사이에 숙소 칸이 서는데 그 자료가 시드에 없어, 그리면 앱이 켜질 때 밀린다.
- `vite.config.ts` `app-cat-icons` 신설, `scripts/surface-chunks.mjs` PINNED 에 `ui/select` · `category-icons`. 안 하면 블로그·마이·어드민이 PC 홈 봉투 27KB 를 같이 받는다(예산 실측 198→225KB).
- `home` 표면 critical CSS 는 상한 40,000B 에 거의 닿아 있다(실측 40,057 에서 줄임). 첫 화면 상수에 hover·dark 변형을 더하기 전에 빌드로 잴 것.
- 배포 전 PC 라이브: FCP 732~1000ms · LCP 820~1172ms · CLS 0.0001.
