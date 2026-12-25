# 2026-12-25 `[LOADING_ADDITIVE]` 카톡으로 받아 여는 화면 일곱 — 청크 미리받기 · 소개비 시드

대표: *"계속 개선"* (전권 위임 2026-11-25). 추가만 했다.

- **실측(전, 폰 390 · 4G · CPU 4배 · 3회)**: `/i/join/:code` FCP 2.54 / 2.42 / 2.32s · `/store/stats/:id` 2.37 / 2.04 / 2.04s. 페이지 코드가 앱 부팅 뒤에야 출발했다.
- `shared/route-surface.ts` · `generate-route-chunk-map.mjs` `PRELOAD_ONLY_ROUTES` · `App.tsx` `registerBootPage` 에 introJoin · introOffer · giftVoucher · storeStats · storeInvite · storeNew · storeFind 추가. `ROUTES`(청크 묶음 입력)는 그대로다.
- 로그인이 필요한 셋(storeInvite·storeNew·storeFind)은 로그인 전이면 `login` 표면 — 실제로 뜨는 화면의 코드를 받는다.
- `worker/index.ts`: `COLLAB` 슬롯(소개비 제안·협업 코드) 추가. 시드 `__SSR_INITIAL_COLLAB__` 을 두 화면이 첫 렌더에 쓴다.
- **불변**: 기존 표면·슬롯·KV·`caches.default`·로더·첫 화면 CSS 전부 그대로.
- 가드 `private-link-cards-2026-12-25.test.tsx` + 주입 7.
- **E4**: 배포 뒤 `node scripts/measure-live-vitals.mjs /i/join/MSFTNVW5 /store/stats/3128` 를 위 값과 나란히.
- **롤백**: 이 PR revert.
