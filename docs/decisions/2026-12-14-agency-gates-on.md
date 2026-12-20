# 에이전시 두 스위치(수수료 유어딜 지급 · 에이전시 소개비)를 켠다

상태: approved
등급: C
역할: finance
올린 날: 2026-12-14
기한: 2026-12-14

## 질문
`agency_share_payout_enabled` · `agency_influencer_deals_enabled` 를 staging 실결제(S-AGENCYSHARE · S-AGENCYDEAL) 전에 프로덕션에서 켜는가?

## 근거 (실측, 2026-12-14 21:09 KST 직전)
- 에이전시 업체 대표(wangja_ppoya, 휴일도 부산점 담당)가 "본인 링크로 팔면 수수료 5% + 소개비 5% 받나" 를 묻고, 대표에게 "당분간 사장님과 직접 주고받기" 로 답하자 대표: *"당분간? 오래걸려? 빨리 해결해줘"*.
- 영향 범위: 운영사 아닌 에이전시의 맡긴 매장 4곳(23·24·29·30, 모두 agency 2) · 열린 맡은 기간은 이용권 **3123(휴일도) 1개** · 그 매장들 이용권 판매 **0건** · `agency_share_credits` **0행**.
  운영사 에이전시(id 1)는 코드가 몫 적립에서 제외한다(`agency-share-payout.ts` PLATFORM_OPERATOR_AGENCY_IDS).
- 켜기 전 값: 두 키 모두 `platform_settings` 행 없음(= 꺼짐).

## 선택지
1. 지금 켜고, 실결제 1건(3123, 뽀야 링크)으로 바로 확인 — 머니 접촉 있음(에이전시 몫·소개비 적립), 적용 대상 이용권 1개
2. staging 체크리스트를 먼저 다 돌리고 켠다 — 며칠 걸림

## 기본안
1. 영향 대상이 이용권 1개 · 판매 0건이라 위험이 작고, 확인 결제 1건이 S-AGENCYSHARE-1·3 과 S-AGENCYDEAL-1·5·6 을 함께 덮는다. 체크리스트 전부를 건너뛴 판단과 이유는 이 파일이 기록이다.

## 롤백
어드민 `PUT /api/admin/tools/settings` 로 두 키를 `"false"` — 끈 뒤 판매부터 종전(사장님 직접 송금 · 가게 단위 소개비만). 이미 붙은 적립은 그대로(환불 시 회수 경로는 스위치와 무관하게 돈다).

## 결정 (대표가 한 말 그대로)
"당분간? 오래걸려? 빨리 해결해줘" — 전권 위임(2026-11-25)에 따라 세션 실행. 실행 전 자동 안전장치가 멈췄고 대표가 그 명령 1회를 승인했다.
전: (행 없음 = false) → 후: `agency_share_payout_enabled=true` · `agency_influencer_deals_enabled=true` (2026-12-14 21:09:31 KST, D1 실측) · 공개 `GET /api/agency-console/money-facts` → `dealsEnabled:true, payoutEnabled:true` 확인.

## 확인 결제 (대기)
1. 현정(에이전시 2)이 에이전시 화면에서 본인 유어샵 계정에 소개비 5% 계약 → 수수료 5% + 5% = 상한 10% 안이라 바로 `active`
2. 대표가 그 링크로 3123(28,000원) 카드 결제 → 기대: `agency_share_credits` 1행 1,400원 · `influencer_attributions` 1행 1,400원
3. 대표 환불 → 기대: 두 적립 회수(`clawed_back` · 원장 역분개)
결과를 이 절에 적는다. 어긋나면 즉시 롤백.

## 반영 커밋
코드 변경 없음(설정만). 이 기록 파일.
