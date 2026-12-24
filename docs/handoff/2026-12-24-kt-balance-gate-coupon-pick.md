# 2026-12-24 KT 잔액이 모자라면 교환권 품절 · 안 맞는 쿠폰은 자동으로 안 넣기

## 한 일
- `kt-balance-gate.ts`: 교환권을 딜로 사는 길(`/join`, `/api/points/pay`)과 카드 주문(`/api/orders`)이 차감 전에 KT 잔액을 묻는다. 모자라면 409 `VOUCHER_PAUSED`.
- 상세 응답에 `kt_paused`(마지막으로 안 잔액 기준) → 버튼이 '일시 품절'. 화면은 `/api/group-buy/voucher-open/:id` 로 한 번 다시 물어 충전됐으면 스스로 풀린다(KT 호출은 1분에 한 번).
- `shared/coupon-pick.ts`: 결제 화면은 서버가 받아 줄 쿠폰 중 가장 많이 깎이는 것만 넣는다. 번호 입력(`/api/coupons/apply`)도 매장 범위와 상품값 상한을 본다.

## 남은 것
- 교환권 **목록**에는 품절 표시가 없다. 상세에 들어가야 보인다.
- KT 충전은 대표만 할 수 있다.

## 틀렸던 판단
- `/api/points/pay` 와 `/api/orders` 도 지금 뚫린 줄 알았다. 실제로는 쇼핑 결제가 11월 25일부터 410 으로 닫혀 있어 열린 구멍은 `/join` 하나였다.

## 이어받는 세션의 첫 액션
- `platform_settings.kt_alpha_biz_money_balance` 를 읽고, 충전됐는데도 `/vouchers/118` 버튼이 '일시 품절' 이면 `/api/group-buy/voucher-open/118` 응답을 본다.
