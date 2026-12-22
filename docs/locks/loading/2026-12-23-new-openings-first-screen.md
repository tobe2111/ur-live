# 2026-12-23 새 가게 서버 첫 화면 `[UNLOCK_LOADING]`

- 대표 "새 가게 화면도 서버가 먼저 그리게 고쳐줘". 라이브 실측(폰 4G · CPU 4배 3회): 첫 글자 1.5~2.0초.
- `src/worker/index.ts`: `/new-openings`(쿼리 없음)에 시드 슬롯 `OPENINGS`(마감 600ms)와 첫 화면 갈래 하나. 기존 화면의 갈래는 그대로.
- `css-first-boot.ts`·`generate-critical-css.mjs`: 표면 `newOpenings` 추가. 기존 표면은 그대로.
- 모양·문구 한 벌 `src/shared/new-openings-page.ts`. 시험 `new-openings-first-screen-2026-12-23`, 주입 5건.
- 되돌리기: 이 커밋 revert. 배포 뒤 `node scripts/measure-live-vitals.mjs /new-openings` 로 잰다.
