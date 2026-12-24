# 내 예약(시간 예약) — 환불 구멍과 화면 (2026-12-24)

대표 *"계속 개선해줘"* — 안 눌러 본 손님 화면을 보다가 찾았다. 결정 기록 `docs/decisions/archive/2026-12-24-appointment-refund-path.md`.

- **환불 구멍**: 예약이 주문을 안 봤고, 취소가 그 주문을 전액 환불했다 → `src/features/appointments/api/appointment-rules.ts`.
- **지난 시간**: 서버·화면이 세계 표준시로 오늘을 계산해 자정~오전 9시엔 어제가 잡혔고, 오늘 지난 시간도 예약됐다 → 한국 시각(`slotPassed`).
- **화면**: 달력을 열어 아무 날이나 찍어 보던 것을 여는 날만 칩으로(`my-appointments/BookingSheet.tsx`, 서버가 `open_days` 를 준다). 취소 이유는 선택. 12시간 안쪽이면 취소 버튼 대신 전화만.
- 빈 화면·머리줄을 다른 마이 하위 화면과 같게. 빈 교환권 화면의 번지는 버튼 그림자·화살표 제거.

## 판정법
`appointment-refund-hole-2026-12-24.test.ts` 가 진짜 라우트를 라이브 구조 위에서 돌린다. 화면은 `/my-appointments` 를 폰 667 높이에서.
