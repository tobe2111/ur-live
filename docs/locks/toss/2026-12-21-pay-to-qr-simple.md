# 2026-12-21 [UNLOCK] 결제 화면 딜 카드 한 줄로 접기 · 완료 화면 [QR 바로 보기] (모양·이동만)

- **잠금 파일**: `src/pages/TossWidgetPayPage.tsx` — `<DealUseCard>` 에 `startCollapsed` prop 하나.
  `src/pages/group-buy/PaymentCompleteTicket.tsx` — 이용권 확인 버튼의 이동 주소(`/my-vouchers` → 발급 코드를 알면 `/my-vouchers?qr=<코드>`)와 글자.
- **대표 요청**: *"유어딜 그리고 지금 전체적으로 … 페이지들이 복잡하진 않은지 … 더 간소화할 수 있는 부분이 있는지 전체적으로 개선을 하고싶거든"*
  → 12곳 상세안 → *"이대로 시작"*. 2번 = 결제부터 QR 까지. 돈이 걸린 항목이라 **병합은 대표 확인 뒤**.
- **근거**: CLAUDE.md 전권 위임(2026-11-25) + 위 대표 요청.

## 무엇을 왜
- 구매 창(`DealUseChooser`)에서 딜을 고르고 결제 화면에 오면 같은 질문이 큰 카드(입력칸 + 전액 버튼)로 또 나왔다. 이제 결제 화면은
  "딜 사용 N딜 · 변경" 한 줄로 시작하고 [변경]을 누르면 종전 카드가 그대로 펼쳐진다. **2026-09-19 C안(결제 화면에서 고칠 수 있음) 유지.**
- 완료 화면 → 지갑 목록 → 줄 누르기 → QR 이던 것을 완료 화면 → QR 로. 코드를 아직 못 읽었으면 종전대로 지갑 목록.

## 불변
- 위젯 mount id·순서·hidden, `goodsAmount`/`chargeAmount`/`dealUseCap`/`clampDealUse`, 위젯 금액 재설정, 결제 요청·승인, 서버 `derivePartialDeal`.
- 가드: `src/tests/unit/pay-to-qr-simple-2026-12-21.test.tsx` + 종전 `pay-deal-use-card-2026-09-19.test.tsx` 그대로 통과.
- 롤백: revert.
