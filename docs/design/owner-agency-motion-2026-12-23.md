# 사장님·에이전시가 헷갈리는 네 곳을 움직이는 그림으로 (2026-12-23)

대표: *"더 UI나 디자인 상으로 사장 및 에이전시가 헷갈리지 않게 모션그래픽 넣으면서 개선 안될까?"*

- 시안: `assets/owner-agency-motion-2026-12-23.html` · 비공개 페이지 https://claude.ai/artifact/KTsaq3NfA8YHBGrXJ1qbgc
- 공통: 한 번 움직이고 멈춘다 · transform·opacity 만 · '동작 줄이기' 면 멈춘 그림 · 유달이 없음(2026-11-02 대표) · 숫자는 서버 값만

| # | 자리 | 지금 | 시안 | 상태 |
|---|---|---|---|---|
| 1 | 사장님 마이, 첫 손님 전 | 매출 0원·주문·정산이 먼저 | 할 일 셋(올리기·링크 보내기·QR 찍기)만 | 🟢 구현 |
| 2 | 사장님 정산 | 긴 설명 글 + '송금 대기' | 결제 → 사용 → 모으기 → 입금 길 | 🟢 구현 |
| 3 | 에이전시 수익의 '돈은 이렇게 나뉘어요' | 숫자 표 | 만 원이 나뉘는 막대 | 🟢 구현 |
| 4 | 에이전시 매장 화면 | 작은 글 한 줄 | 우리 일 / 사장님 일 + 이용권이 넘어가는 순서 | 🟢 구현 |

- [x] 대표 확정 *"응 네 곳 다 실제 화면으로 만들어줘"*
- [x] 구현 (1은 `SellerSection.tsx` 600줄 한도라 새 파일로 · 2 `PayoutSheet` · 3 `AgencyMoneyExplainer` · 4 `AgencyStorePlate`)
- 2번 규칙 문장은 `STORE_PAYOUT_WHEN` 하나만 쓴다('입금 규칙'에 접어 둠). 시안의 "아직 안 쓴 이용권" 금액은 **뺐다** — 매장 돈은 손님이 쓴 순간 원장에 잡혀서 서버가 그 값을 안 준다.

## ✅ 구현 완료
1. `seller-section/StartSteps.tsx` + `start-step-pictures.tsx`, 판정 `features/seller/api/store-start-step.ts`(요약 응답 `start_step`). 숙소·일반 상품·생활 업체는 원래 화면
2. `seller-section/MoneyPath.tsx` ← `PayoutSheet` · 3. `agency-console/MoneySplit.tsx` ← `AgencyMoneyExplainer` · 4. `agency-console/AgencyRoleMap.tsx` ← `AgencyStorePlate`
- 막대 색은 시안의 주황 대신 블루 농도 + 회색(강조색 하나 규칙)
