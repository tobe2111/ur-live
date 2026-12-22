# 2026-12-22 오픈 알림 · 우리 사진 · 지도 순서

대표: *"응 추천한 대로 세 가지 모두 진행해줘"*. 결정 기록은 `docs/decisions/archive/2026-12-22-open-alert-own-photos.md`.

## 이어받는 세션의 첫 액션 (대표가 이 작업을 이어서 하라고 했을 때만)
- 사진: 배포 뒤 매시 25분 회차(`demo-image-rehost`)가 돌면 `/api/group-buy/products` 의 `boost:false` 상품 `image_url` 이 전부 `/assets/deals/` 로 시작해야 한다. 아니면 그 회차의 하트비트 결과 `ownPhotos` · `ownPhotosFailed` 를 본다.
- 알림: 하트비트 `open-alert-notify`. 밤에는 `quiet:true` 가 정상이다.

## 완료분
- 서버 `toOpenAlertFcfs`(공개 응답 한 자리) · `/api/fcfs/:id/apply` 의 시범 상품 갈래 · 발송 회차 `cron/open-alert-notify.ts`
- 사진 `utils/demo-own-photos.ts` + `public/assets/deals/` 61장
- 지도 순서 `fcfsRank`(앱과 서버 첫 줄 공용)

## 이번에 틀렸던 판단
- 가게 사진 수집 코드를 지우면서 대표가 따로 지시한 상품 설명 정리(`demo-description`)까지 지웠다가 되살렸다. 이름이 비슷해도 지시가 다르면 남긴다.
- 오픈 예정 목록(`/soon`)이 라이브에서 0건이었다. 카드마다 "오픈 예정" 이라고 적으면서 그 목록만 비어 있으면 말이 갈린다. 같은 조건을 넣었다.

## 남은 것
- 이름에 맞는 사진이 없는 견본 이름(마라탕·돈까스·족발·마사지·필라테스 등)은 새로 만들 때 건너뛴다. 더 필요하면 사진을 만들어 규칙에 한 줄 더한다.
- 사진이 이름과 어울리는지는 기계가 못 본다. 대표 폰 확인.
