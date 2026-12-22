# 2026-12-23 생활 칩 숨김 `[UNLOCK_LOADING]`

- `src/worker/utils/map-first-screen.ts`·`MapTopBar.tsx`: 생활 칩이 빠져 패널 격자 8칸 → 7칸(짝으로).
- `src/worker/cron/group-buy-feed-cache.ts`·`group-buy-public.routes.ts`: 조회 조건에 생활 제외 추가. 캐시 시간·키·머리말은 그대로. KV 의 옛 목록은 읽을 때 한 번 더 거른다.
- `group-buy-public.routes.ts` 상세: `is_active=0` 이면 마감·검색 제외로 내보낸다.
- 왜: 대표 "응 모두 고치고 생활 이용권도 숨겨줘". 되돌리기: `LIFE_PUBLIC_CLOSED` 또는 이 PR revert.
