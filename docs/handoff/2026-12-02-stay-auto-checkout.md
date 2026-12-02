# 2026-12-02 숙소 — QR 없이 기간이 지나면 '체크아웃(이용 완료)' + 결제 직전 안내

## 대표 지시
*"무인 체크인 숙소는 사장님이 QR을 못 찍을 때가 많은데…"* 질문 → *"응 그러자. 숙박은 그렇게 하자. 그리고 소비자가 숙박권 구매할 때도 그런 안내를 하자. 체크아웃 처리된다고 구매 시 환불이 어렵다고."*

## 바꾼 것
- `src/worker/cron/stay-no-show.ts`: 기간이 지난 미사용 숙소 이용권의 예약을 `no_show` → **`checked_out`** 으로 닫는다(`confirmed`·`checked_in` 만, CAS). 사장님이 누른 노쇼는 그대로.
  - 이유: 실제 투숙객이 노쇼로 찍히고, 후기 게이트(`checked_out`)가 영구히 잠겼다(새벽 3시 마감이 저녁 6시 `stay-checkout-transition` 보다 먼저 돈다).
  - 손님 알림 문장 중립화 + 후기 유도. 돈(사용 처리·원장·환불 없음)은 무변경.
- 결제 직전 안내 SSOT `src/shared/stay-auto-complete-notice.ts` → 예약 창 2개(`StayBookingModals.tsx`) + PC 예약 상자(`StayBookingPanel.tsx`).
- 라이브 실측: 시스템이 `no_show` 로 닫은 예약 0건(소급 수리 불필요).
- 시험 `stay-auto-checkout-2026-12-02.test.ts` · `stay-full-flow-2026-11-25` 기대값 갱신.

## 이어받는 세션의 첫 액션
배포 뒤 `/stays/:id` 에서 예약 창을 열어 안내 문장이 보이는지 확인. 다음 숙소 만료가 생기면 `stay_booking_status_log` 의 reason `기간 경과 · QR 기록 없음 — 이용 완료로 마감` 행을 조회.

## 틀렸던 판단
처음 답에 "체크아웃 날 밤"이라 했지만 실제 마감은 **다음 날 새벽 3시(KST)** 다(이용권 만료 23:59:59 → 머니 레인 18 UTC).
