# 2026-12-23 [LOADING_ADDITIVE] 접는 칸 부품을 자기 묶음으로 (`vite.config.ts`)

- 무엇: `src/pages/owner-kit/Fold` → `app-fold`(규칙 한 줄 추가, 기존 규칙 무변경).
- 왜: 인스타 자동 DM 부품(`components/seller/instagram-autodm`)이 접는 칸을 쓰기 시작하자 묶음기가 그 파일을 `app-seller-components` 로 옮겼다.
  그러면 접는 칸을 쓰는 에이전시 콘솔이 셀러 묶음 전체를 받는다. `check-surface-budgets` 가 blog +1.6KB 로 먼저 잡았다.
- 되돌리기: 그 줄 삭제.
