# 2026-12-12 `[LOADING_ADDITIVE]` 이용권 상세 — 추첨 응모 칸 자리 예약(밀림 0)

- 바꾼 잠금 파일: `src/pages/GroupBuyDetailPage.tsx`(응모 칸에 `reserve`·`reserveDeadline` prop 두 개) ·
  `src/features/group-buy/api/group-buy-public.routes.ts`(상세 응답 조립에 `fcfs_enabled`·`fcfs_deadline` 필드 — 같은 줄 안, 줄 수 불변).
- 대표 승인: 전권 위임(`docs/decisions/archive/2026-11-25-full-delegation.md`) — 세션 실행. CLAUDE.md "소비자 화면을 바꿨으면 배포 뒤 속도·밀림을 잰다" 의 후속 처방.
- 무엇을 왜: 라이브 `/pass/3066`(폰 4G·CPU 4배 3회) CLS **0.0374 × 3회 동일**. 밀린 요소 = `#gb-main` 의 팔아보기 칸·본문 칸,
  원인 = 바로 위 `#fcfs-apply-block` 이 `/api/fcfs/3066` 응답(≈1.9s) 때 0 → 100px(실측 높이 추적). 추첨 상품(`fcfs_enabled='1'`)은 라이브 수백 개라 전부 같은 모양.
  처방: 상세 응답(이미 읽는 `product_supply_meta` 묶음 — **쿼리·왕복 추가 없음**)이 `fcfs_enabled` 를 싣고, 화면은 응답 전에 같은 상자의 빈 칸(글자 visibility:hidden)을 그린다.
  빈 칸 높이 = 진짜 칸 높이를 라이브 DOM 에 끼워 재서 확인: 390·360px 마감 100.05/100.05 · 응모 118.05/118.05, 1440px 100.05/100.05.
- 불변으로 지킨 잠금 항목: `__SSR_INITIAL_DETAIL__` 즉시 사용 · CountdownRing·폴링 · below-fold lazy · 상세 라우트의 `Cache-Control`/`CDN-Cache-Control` 분리 · tiers 서버 parse — 손대지 않았다.
- 가드: `src/tests/unit/fcfs-reserve-slot-2026-12-12.test.tsx` — 주입 2건 빨강 확인(빈 칸 분기 끄기 → 2 fail · 응답 필드 끄기 → 1 fail) 후 복원.
- E4 판정: 배포 뒤 `node scripts/measure-live-vitals.mjs /pass/3066` → CLS ≤ 0.005. ⚠️ 상세 응답은 엣지 캐시(15분)라 배포 직후 옛 응답(필드 없음)이면 종전과 같다 — 캐시가 돈 뒤 잰다.
- 롤백: prop 두 개 제거(응답 필드는 남아도 무해).
