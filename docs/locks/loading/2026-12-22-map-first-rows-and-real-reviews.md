# 2026-12-22 `[UNLOCK_LOADING]` 지도 첫 줄을 서버가 그린다 · 목록의 후기 즉석 생성 제거

- 대표 승인: *"응 겹친 버튼이랑 교환권 가짜 후기부터 모두 고쳐줘"* (직전 보고가 지도 속도 LCP 약 2.4초를 포함했다)
- 바꾼 잠금 파일: `src/worker/index.ts`(`/map` 첫 화면 호출), `group-buy-public.routes.ts`·`products.routes.ts`(목록을 읽다가 후기를 만들어 넣던 호출 제거)
- 왜: `/map` LCP 는 시트 첫 줄의 사진·제목이고, 앱 코드가 다 온 뒤에야 그려졌다(라이브 2.38~2.51초). 줄 재료는 `__SSR_INITIAL_MAP__` 로 이미 HTML 에 와 있다.
- 한 것: `mapFirstRows` 가 화면과 같은 순서로 두 줄을 고르고 `passRowHtml`(검색 결과와 공용)이 그린다. `ur_loc` 쿠키가 있으면(가까운 순) 안 그린다. PC 는 그대로다.
- 불변: Cache-Control / CDN-Cache-Control 분리, 시드 슬롯·키, `publicCache` 기본값, 사진 변환 호스트 목록.
- 가드: `map-first-screen-2026-11-09.test.tsx` ⑦ · 주입 `real-numbers-2026-12-22.mjs`
- E4: `node scripts/measure-live-vitals.mjs /map` 폰 LCP 가 2.4초보다 줄고 CLS 0.005 이하. 롤백: PR revert.
