# 2026-12-08 `[LOADING_ADDITIVE]` 이용권 상세 '이용 안내' 에 매주 쉬는 요일 prop 하나

- 바꾼 잠금 파일: `src/pages/GroupBuyDetailPage.tsx` — `<UsageGuide>` 에 `unusableWeekdays` prop 한 개(상세 응답의 `unusable_weekdays` 를 넘긴다).
- 대표 승인: 2026-12-08 대표가 휴일도 부산점 요청을 전달 *"정기휴무: 매주 수·목 / 추가 휴무: 12/21, 12/22, 12/28 래"* + 전권 위임(`docs/decisions/archive/2026-11-25-full-delegation.md`).
- 무엇을 왜: 사용 불가 날짜가 날짜 단위뿐이라 에이전시가 몇 달 치 수·목을 하나하나 넣었고, 손님 화면에 날짜가 20개 넘게 늘어섰다(에이전시 *"휴무날까지 포함되어 있어서 구매할 때 숨겨지는지"*).
  요일은 `product_supply_meta.unusable_weekdays` 로 따로 두고 화면은 "매주 수·목, 12월 21일 …" 한 줄로 그린다.
- 불변으로 지킨 잠금 항목: `__SSR_INITIAL_DETAIL__` 즉시 사용 · CountdownRing·폴링 · below-fold lazy — 손대지 않았다. 데이터는 기존 상세 응답(같은 meta 묶음)에 한 필드가 늘 뿐, 요청·왕복 추가 없음.
- 가드: `voucher-unusable-dates-2026-11-29.test.ts` '매주 쉬는 요일' — 규칙·배선(사용처리 판정·저장·상세 데이터·화면) 고정.
- E4 판정: 배포 뒤 `/pass/3123` '이용 안내' 가 "매주 수·목, 12월 21일, …" 로 보이는지 + 수·목 QR 사용이 막히는지(판정 함수 시험). 롤백: prop 제거(요일 meta 는 남아도 무해).
- 🩸 후속(같은 날): 상세 응답에 필드가 실리지 않아 라이브에서 요일 줄이 안 떴다 — `src/features/group-buy/api/group-buy-public.routes.ts` 상세 응답 조립에 `unusable_weekdays` 한 필드 추가(같은 meta 묶음, 쿼리·캐시 헤더 무변경). 잠긴 `Cache-Control`/`CDN-Cache-Control` 분리·tiers parse 불변.
