# 매출 분석 + 운영 요약 → 매출 한 화면 (2026-12-23)

시안·이유: `docs/design/sales-one-screen-2026-12-23.md`

## 한 일
- `src/pages/user-profile/my-sales/SalesReport.tsx`(달력 · 무엇이 · 누가 · 손님 · 한가한 시간 · 모든 매장). 마이와 `/seller/analytics` 가 같은 부품. `/seller/operating` 은 이동.
- 새 API `GET /api/seller/analytics/month?month=` 하나가 종전 요청 넷을 대신한다. `operating-summary`·`agency-link/performance` 는 `month` 를 받는다.
- 달·하루·"무엇이 매출인가" 정의는 `src/shared/sales-month.ts` 한 곳.
- 부르는 곳이 없어진 API 여섯(chart/revenue · customers · products/performance · detailed · products/monthly-trend · referral-commissions/summary) 삭제. DB 는 그대로.
- 마이의 주문·이용권 시트 돈 표기를 `₩` → `원` 으로 통일.

## 찾은 숫자 오류(고침)
종전 매출 차트는 ① 하루를 세계 표준시로 묶어 오전 9시 전 판매가 전날로 갔고 ② 결제 대기·환불 주문도 매출에 넣었다.

## 이번에 틀렸던 판단
- 첫 그림에서 매장 막대의 바탕 길이가 금액 글자 폭에 따라 달라져 비교가 거짓이었다. 그려 보고 알았다.
- "가장 많이 판 날" 이 같은 금액 두 날 중 하나에 붙었다.

## 이어받는 세션의 첫 액션(대표가 이어서 하라고 했을 때)
라이브에서 매장 둘 이상 계정으로 `/seller/analytics` → [모든 매장] → 지난달. 합이 매장 줄의 합과 같은지 본다.
