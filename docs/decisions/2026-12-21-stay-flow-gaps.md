# 숙소 결제·취소에서 이용권과 다르게 빠져 있던 돈·알림 처리를 맞출까?

상태: approved
등급: C
역할: dev
올린 날: 2026-12-21
기한: 2026-12-21

## 질문
숙소 한 바퀴 점검에서 이용권에는 있고 숙소에는 없는 돈·알림 처리를 찾았다. 이용권과 같은 함수로 맞출까?

## 근거 (실측)
- 에이전시 몫: 스위치 `agency_share_payout_enabled` = `true`(라이브). 이용권 결제는 `creditBrokerShare` → `creditAgencyShare` 를 부르는데
  숙소 결제 확정(`stays-public.routes.ts` `/stays/bookings/confirm`)은 안 부른다. 플레이가비 상품 3126 은 에이전시 2 의
  `agency_product_periods`(진행 중) + `agency_store_links`(active) 에 있다 → 팔려도 에이전시 몫 0.
- 취소 수수료: 숙소 취소는 이용권을 `refunded` 로 닫고 사용 원장(`recordVoucherUsedLedger`)을 안 남긴다.
  환불 규정상 손님이 덜 돌려받은 금액(매장 몫)이 정산에서 통째로 빠진다. 취소 수수료를 원장에 적는 코드는 레포에 0곳.
- 회수 시점: 소개비 회수가 토스 취소 **즉시 성공** 때만 돌았다. 토스가 잠시 실패하면 재시도 cron 이 나중에 환불하지만 회수는 안 한다.
- 손님 알림톡: 이용권은 결제 직후 '이용권 발급 완료'(`voucher_issued`), 숙소는 인앱 알림뿐.
- 지난 숙소 예약 0건(라이브) — 옮길 데이터 없음.

## 선택지
1. 이용권과 같은 함수로 맞춘다 — 에이전시 몫 적립·회수, 취소 수수료 = 사용과 같은 원장(같은 요율·부가세·멱등), 회수는 환불액이 정해지면.
2. 숙소 전용 정산 규칙을 따로 설계한다.

## 기본안
1. 새 규칙을 만들지 않고 이미 이용권에 쓰는 함수만 숙소 길에서 부른다.

## 롤백
PR revert. 데이터: `agency_share_credits` 의 숙소 주문 행은 `clawbackAgencyShare` 로, 취소 수수료 원장은 `reverseVoucherUsedLedger` 로 되돌린다.

## 결정
전권 위임(2026-11-25)에 따라 세션 실행. 대표 지시: "숙소 점검 시작" (2026-12-21).
staging 실결제는 아직 못 했다 — 첫 실제 숙소 예약(또는 대표 소액 시험)이 E4 다. 확인할 것:
`agency_share_credits` 에 그 주문 1행 · 취소 시 `ledger_entries` `voucher:{id}` 에 남은 금액만큼 `merchant:` 행.

## 반영 커밋
fix(stay): 숙소 한 바퀴 점검 — PR 링크는 인계 문서 `docs/handoff/2026-12-20-playgabi-stay-info.md` 6차 참조
