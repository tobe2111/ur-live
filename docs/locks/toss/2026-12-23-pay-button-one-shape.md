# 결제 버튼 모양 한 벌 (2026-12-23) [UNLOCK]

대표 "결제하기 버튼 개선해줘. 지금 별로다."

- `TossPaymentWidget.tsx` · `TossWidgetPayPage.tsx`: 버튼의 `className` 과 준비 상태 문구만 `shared/pay-cta.ts` 로 옮겼다("31,000원 결제하기").
- 안 바뀐 것: `onClick` · `disabled` · 위젯 마운트 · `setAmount` · `requestPayment` · 상태별 나머지 문구.
- 같이 맞춘 곳: 이용권 구매 창 · 숙소 결제 · 교환권 카드 결제.
- 되돌리기: 이 커밋 revert.
