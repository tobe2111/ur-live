# 2026-12-22 `[UNLOCK_LOADING]` 하단 탭 '교환권' → '지도'

- 바꾼 잠금 파일: `src/components/main/BottomNav.tsx`(둘째 탭 한 칸 · `isActivePath` 에 교환권 화면 → 마이 한 줄 추가) · `src/pages/GroupBuyDetailPage.tsx`(방문 기록 두 줄, '이 이용권 팔기' 줄을 이용 안내 아래로) · `src/App.tsx`(`/reset-password` 라우트 추가).
- 대표: *"비즈니스모델 개선. 서비스 흐름도 개선해줘."* 결재 `docs/decisions/2026-12-22-exchange-voucher-menu-hidden.md`.
- 왜: 딜 충전 종료(2026-07-18)로 딜 없는 손님은 살 수 없는 목록이 됐다.
- **불변**: `linkshopPath` localStorage 우선 · `isActivePath` 의 `/profile/`·`/s/` 유어샵 활성 · `VouchersPage`·예열(`HOT_PATHS`)·SSR 시드. 탭 수 5개, 높이 그대로.
- `lib/tab-warm.ts`: 탭에 없는 교환권 코드·목록은 미리 받지 않는다(그만큼 받는 양이 준다). 지도 코드는 종전에도 미리 받았다.
- 가드: `src/tests/unit/service-flow-2026-12-22.test.ts`.
- 롤백: `EXCHANGE_VOUCHER_TAB_HIDDEN = false`, 나머지는 revert.
