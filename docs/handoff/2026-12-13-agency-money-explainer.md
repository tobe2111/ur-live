# 에이전시 설명 한 장 "돈은 이렇게 나뉘어요" (2026-12-13)

대표: *"이렇게 계속 헷갈리는 이유는 뭘까?"* → *"응 그 설명 한 장 만들어서 넣어줘."*
계기: 에이전시를 하려는 업체 대표가 총 부담 % · 직접 홍보 시 둘 다 받는지 · 소개비를 상품마다 거는지를 되물었다.
원인: 화면이 % 만 보이고 **언제 붙는지 · 금액 예시 · 지금 되는 것/준비 중** 을 안 보였다.

## 한 것
- 계산 SSOT `src/shared/agency-money-explainer.ts` — 1만 원 · 수수료 5% · 상한 15% 예시(링크로 8,000원 / 없이 9,000원, 유어딜 5% 일 때).
- 공개 읽기 `GET /api/agency-console/money-facts` (`agency-money-facts.ts`) — 유어딜 수수료 %(`loadFeeRates().platformPct`) + 스위치 둘(`agency_influencer_deals_enabled` · `agency_share_payout_enabled`).
- 화면 `src/pages/agency-console/AgencyMoneyExplainer.tsx` — 가입 화면 옆 칸 + 마이 에이전시 구역 줄 "돈은 이렇게 나뉘어요"(시트).
  스위치가 꺼져 있으면 "준비 중 · 사장님과 직접 주고받기", 켜지면 문장이 저절로 바뀐다. 서버 값을 못 받으면 예시·진행 상황을 숨긴다.
- 시험 `src/tests/unit/agency-money-explainer-2026-12-13.test.tsx` 13건(되돌려-검증: 지급 문장 조건 제거 → 빨강 확인).

## 확인
- tsc 0 · 관련 시험 36파일 466건 · 테마/anti-slop/모바일 가드 초록.
- 빌드한 화면을 스텁 서버로 그려 폰·PC 모양 확인(가입 화면).

## 이번에 틀렸던 판단
- 없음. 다만 설명 글의 세 규칙(합 ≤ 상한 · 직접 홍보 시 둘 다 · 상품별 불가)은 시험이 코드(`fitsBudget` · 표에 product_id 없음 · `isOwnAgencyReferral` 부재)와 묶었다 — 규칙이 바뀌면 시험이 빨개진다.

## 남은 것
- 라이브 확인: 가입 화면 `https://urdeal.kr/agency/signup` 은 로그인 없이 볼 수 있다(머지 뒤 실측).
- 두 스위치 켜기(시험 결제 A/B 결정 대기) — 켜지면 이 설명의 "지금 되는 것" 이 자동으로 바뀐다.
