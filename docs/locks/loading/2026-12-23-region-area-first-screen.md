# 2026-12-23 지역 목록 · 상권 리포트 서버 첫 화면 `[UNLOCK_LOADING]`

- 대표 "응 모두 해줘"(지역 목록과 상권 리포트도 서버가 먼저 그리자는 제안). 라이브 실측(폰 4G · CPU 4배 3회):
  `/region` 첫 글자 1.56~1.76초 · 밀림 0.019, `/area-report/서울` 1.49~1.58초 · 0.009.
- `src/worker/index.ts`: `/region` 은 슬롯 `REGIONS`(지역 상세가 이미 쓰는 `/api/regions` 열쇠), `/area-report[/:지역]` 은 슬롯 `AREA`(마감 600ms). 첫 화면 갈래 하나. 기존 화면의 갈래는 그대로.
- `css-first-boot.ts` · `generate-critical-css.mjs`: 표면 `regionHub` · `areaReport` 추가. `areaReport` 는 페이지 코드도 미리 받는다(`route-surface.ts`).
- 모양·문구 한 벌: `src/shared/region-hub-page.ts` · `src/shared/area-report-page.ts`. 시드가 있으면 지역 목록의 "떠오르기"와 "세어 올리기"는 안 튼다(이미 보이는 것이 사라졌다 나온다).
- 시험 `region-area-first-screen-2026-12-23`, 주입 5건. 빌드본 대조: 폰은 좌표까지 같고, PC 는 공용 상단 메뉴에서 1px.
- 되돌리기: 이 커밋 revert. 배포 뒤 `node scripts/measure-live-vitals.mjs /region /area-report/서울` 로 잰다.
