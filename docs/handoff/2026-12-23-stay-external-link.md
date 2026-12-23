# 숙소: 영업신고 확인 · 예시 숙박 내리기 · 다른 예약 앱 달력 연결

대표 "응 순서대로 모두 진행해줘" · "가장 이상적인 방향으로." 세 가지를 순서대로 한다.

## 한 것
1. 예시 숙박권 내리기: `worker/utils/hide-demo-stays.ts`. 배포 뒤 수리(`repair-schema`)와 매일 정리 cron 이 같은 함수를 부른다. 결과는 배포 로그의 `backfill:hide-demo-stays (N건)`.
2. 영업신고 확인: 규칙 `shared/stay-permit.ts`, 결제 문 `worker/utils/stay-permit-gate.ts`, 사장님 `StayPermitCard`, 어드민 `/admin/stays` 영업신고 확인 탭.
3. 달력 연결(iCal 양방향): 형식 `shared/ical.ts`, 규칙 `worker/utils/stay-ical.ts`, 화면 `StayIcalTab`, 내보내기 `/api/stay-ical/<표>.ics`, 5분 cron `stay-ical-sync`.

## 라이브 확인 (2026-12-23 오후, #2707 배포 뒤)
- 숙소 목록 21개(예시 20) → 1개(상품 3126). 배포 수리가 내린 예시는 80건(목록에 안 보이던 것 포함). 예시 상세 3015 는 404.
- 그 배포의 마지막 점검이 빨개졌다: `check-live-search` 가 `숙소` 8개 이상을 요구했다. 배포는 됐고, 하한을 "숙소 목록에 나온 수" 로 바꿨다.

## 이번에 틀렸던 판단
- 예시를 내리면 라이브 점검의 숫자 하한도 바뀐다는 것을 머지 뒤에야 알았다. 상품을 줄이는 변경은 `scripts/check-live-*` 의 하한을 먼저 본다.
- 되돌리기 스위치(`demo_stays_allowed`)를 만들었다가 지웠다. 확인 문이 따로 막아서 켜도 아무 일이 없었다.

## 남은 것
- 진짜 에어비앤비 계정으로 양쪽 연결 확인(`docs/STAGING_CHECKLIST.md` S-STAYICAL). 이 환경에서는 가짜 달력으로만 돌렸다.
- 잠긴 옛 결제 길(`payment.routes.ts`)의 숙소 재고 차감은 다른 앱 막힘을 보지 않는다. 지금 숙소 결제는 `/stays/bookings/confirm` 으로만 간다.
- 상품 3126(규칙 전부터 판매)의 서류 확인은 사람이 한다.

## 이어받는 세션의 첫 액션 (대표가 이 작업을 이어서 하라고 했을 때만)
`GET /api/group-buy/products?limit=100` 에서 `slug` 가 `demo-` 인 `stay_voucher` 가 0 인지 본다. 0 이면 1번은 끝난 것이다.

## 조심할 것
- 확인 문은 `approvedSellerProductSql` 에 들어 있다. 새 소비자 목록이 이 함수를 안 쓰면 확인 전 숙소가 샌다.
- `activeSellerProductSql` 만 쓰는 곳(검색 · 상품 목록)에는 `stayPermitOkSql` 을 따로 붙였다.
