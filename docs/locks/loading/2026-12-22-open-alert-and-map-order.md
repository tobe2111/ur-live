# 2026-12-22 `[UNLOCK_LOADING]` 상세 응답에 `fcfs_alert` 한 칸 · 지도 첫 줄 순서

- 대표 승인: *"응 추천한 대로 세 가지 모두 진행해줘"* (① 견본 추첨을 오픈 알림으로 ② 견본 사진을 우리 사진으로 ③ 지도에서 입점 매장 먼저)
- 바꾼 잠금 파일: `group-buy-public.routes.ts` 상세 응답 한 줄(시범 상품일 때만 `fcfs_alert: true`). 나머지 응답은 그대로다.
- 왜: 상세 화면이 응모 칸 자리를 미리 비우는데(`reserve`), 글자가 달라지면 줄 수가 갈려 다시 밀린다. 그래서 상세 응답이 "오픈 알림 칸" 인지 같이 말한다.
- 비용: 추첨 설정이 있는 상품의 상세에서 `slug` 조회 1회 추가(상세 응답은 엣지 캐시).
- 목록은 `toPublicProductRows`(직렬화 직전 한 자리)가 정원·응모 수·마감을 비운다. SQL·정렬·캐시 키·캐시 헤더 불변.
- 지도: 서버가 그리는 첫 두 줄과 앱의 목록이 같은 함수 `fcfsRank` 를 쓴다(실제 추첨 → 입점 매장 → 오픈 예정). 거리순은 거리가 먼저라 건드리지 않는다.
- 사진 주소 `/assets/deals/*-v1.webp` 는 같은 출처라 `cfImage` 가 줄여 보낸다(허용 호스트 목록 불변).
- 가드: `open-alert-2026-12-22.test.tsx` · `demo-own-photos-2026-12-22.test.ts` · 주입 `open-alert-photos-2026-12-22.mjs`(14건)
- E4: `node scripts/measure-live-vitals.mjs /map / /pass/3111` 이 바꾸기 전(지도 LCP 600~888ms · CLS 0.0007)보다 나빠지지 않을 것. 롤백: PR revert(원본 사진 주소는 어드민 메타 `demo_src_image`·`demo_src_images` 에 있다).
