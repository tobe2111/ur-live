# [LOADING_ADDITIVE] 빈 화면·실패 화면 조각을 작은 봉투로 (2026-12-25)

- `vite.config.ts` `manualChunks`: `components/ui/list-empty`·`list-load-error` → `app-list-states`.
- 왜: 손님 목록 11곳의 빈 화면을 `ListEmpty` 하나로 모았더니 catch-all(`app-components`)에 떨어져 장바구니·마이가 +44KB 를 받았다(`check-surface-budgets` 가 잡음).
- 되돌리기: 그 한 줄 제거(그러면 예산 가드가 다시 빨개진다).
