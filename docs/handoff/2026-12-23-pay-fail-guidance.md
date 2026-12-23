# 결제가 안 됐을 때의 안내 (2026-12-23)

대표 "응 모두 고쳐서 배포해줘"(세 가지: 실패 안내 · 취소 화면 · 막다른 화면 네 곳).

- 문장은 `src/shared/pay-fail.ts` 하나. 장바구니·이용권(폰·PC)·교환권의 결제 버튼 위와 `/payment/fail` 이 같이 읽는다.
- 영어 코드는 보이지 않는다. 이미 처리된 주문이면 "다시 결제" 라고 하지 않는다.
- 문의는 `COMPANY.kakaoChatUrl`·`supportHours`(10:00~18:00). 종전 화면만 09:00 이었고, `/refund` 등 약관 문서에는 아직 09:00 이 남아 있다(대표 확인 필요).
- 장바구니 "상품금액" 은 정가 합. 종전엔 깎인 값을 적고 그 아래에서 또 깎았다. 청구액은 그때도 지금도 같다.
- 확인: `/cart?fail=1&code=REJECT_CARD_COMPANY` · `/pass/2915?fail=1&code=REJECT_CARD_COMPANY` · `/payment/fail?code=PAY_PROCESS_CANCELED`.
- 실제 카드 거절로는 시험하지 않았다(주소로 재현).
