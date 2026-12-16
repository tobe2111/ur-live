# 2026-12-16 [UNLOCK] 외국인 손님에게 해외카드 결제창 — client-key 응답의 variant 고르기 (꺼진 채)

- **잠금 파일**: `src/worker/routes/payment.routes.ts` — `GET /api/payments/client-key` 의 variant 두 값을 고르는 3줄 + 응답 필드 1개(`foreign_variant`) 추가.
- **대표 요청**: *"지금 토스페이먼츠에서 해외결제를 신청 중인데 외국인이 결제하게끔 하는 건 미리 세팅할 수 있을까? 외국인이 결제하는데 국내결제창이 뜨면 안되잖아."* (2026-12-16)
- **근거**: CLAUDE.md 전권 위임(2026-11-25). 병합은 대표 확인 뒤.
- **docs**: https://docs.tosspayments.com/guides/v2/learn/foreign-payment

## 무엇을 왜

토스 문서상 해외카드 **원화(KRW)** 결제는 지금 쓰는 KRW MID 그대로, 결제위젯 어드민에서 해외카드를 넣은 결제 UI variant 와
영문 약관 variant(`AGREEMENT-EN`)를 만들어 그 이름으로 그리면 된다. 우리 결제 화면(`TossWidgetPayPage` · `CheckoutPage` → `TossPaymentWidget` · `StayCheckout`)은
이미 variant 이름을 서버 `client-key` 응답에서 받는다 → **서버에서 손님에 따라 이름만 바꿔 주면** 화면 파일은 안 건드려도 된다.

외국인 판정은 구글 로그인 버튼(PR #2628)과 같은 규칙: Cloudflare 나라 코드가 한국 밖(`isAbroadCountry`) **또는** 브라우저 첫 언어(`Accept-Language`)가 한국어가 아님.
모르면(나라 XX·T1·빈 값, 언어 빈 값·`*`) 국내로 본다.

스위치(Cloudflare Pages `ur-live` 환경변수):
| 이름 | 값 | 없으면 |
|---|---|---|
| `TOSS_FOREIGN_PAY_ENABLED` | `true` | 꺼짐 — 누구에게나 지금 국내 결제창 |
| `TOSS_VARIANT_PAYMENT_FOREIGN` | 토스 어드민에서 만든 해외카드 결제 UI 이름 | 꺼짐 |
| `TOSS_VARIANT_AGREEMENT_FOREIGN` | 영문 약관 이름(예: `AGREEMENT-EN`) | 국내 약관 그대로 |

로직은 잠금 아닌 새 파일 `src/worker/utils/foreign-pay-variant.ts`(순수 함수).

## 불변으로 지킨 잠금 항목

- 금액·통화(KRW)·`setAmount`·`requestPayment`·승인(confirm)·금액 검증·시크릿 키·웹훅 무변경
- `toss-gateway.ts` · `TossWidgetPayPage.tsx` · `TossPaymentWidget.tsx` · `webhook.routes.ts` 무변경
- 응답 캐시 헤더(`no-store … private`) 그대로 — 손님마다 다른 응답이 캐시에 섞이지 않는다

## 가드

- `src/tests/unit/foreign-pay-variant-2026-12-16.test.ts` — 스위치 꺼짐·이름 빔·국내·해외 IP·외국어·모름·라우트 연결(7건)

## 이 변경이 못 막는 것

- 토스 어드민 variant 는 아직 없다(해외결제 심사 중) → 라이브 확인은 승인 뒤. 해외카드 실결제 1건 + 취소 1건으로만 판정된다.
- **PayPal(USD)은 범위 밖** — 별도 MID·별도 키·USD 금액·`foreignEasyPay`·다른 시크릿으로 승인이라 돈 경로 변경이 크다.
- 한국어 브라우저로 한국에서 결제하는 외국인은 국내 결제창을 본다(그래도 국내 결제창에서 해외카드가 안 되는 것은 지금과 같음).
- VPN 으로 해외 IP 인 한국인은 해외카드 결제창을 본다 — 토스 해외카드 variant 에 국내카드도 같이 넣어 두면 문제없다(어드민 설정 권장).

## 토스 승인 뒤 켜는 순서

1. 토스 어드민 → 결제위젯 → 결제 UI 에 해외카드 포함 variant 추가(국내카드도 함께 두기 권장), 약관에 영문 약관 추가.
2. Cloudflare Pages `ur-live` → 환경변수에 위 3개 넣기 → 재배포(환경변수는 다음 배포부터 반영).
3. 해외 IP 또는 영어 브라우저로 결제 화면 → 해외카드 결제창 확인 → 테스트 키면 토스 테스트 카드(Visa 4242…)로 1건.

## E 등급 · 롤백

- E2(시험 작성·로직 확인, 라이브 미확인 — 토스 variant 없음). 롤백 = `TOSS_FOREIGN_PAY_ENABLED` 지우기(재배포) 또는 이 커밋 revert.
