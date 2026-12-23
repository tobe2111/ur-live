# 🧪 STAGING 검증 체크리스트 (SSOT)

> **2026-07-05 신설 (대표 승인 "모두 이상적으로 진행" — 1인 운영 유지보수 개선)**
>
> CLAUDE.md audit log 곳곳에 흩어져 있던 "⚠️ staging 실결제 검증 필수" 항목을 한 곳으로 통합.
> **게이트 플래그는 여기 시나리오를 통과하기 전에 프로덕션에서 켜지 말 것.**
> 어드민 현황판: `/admin/system-monitoring` → "게이트·하트비트" 탭 (`GET /api/admin/ops-status`)
> — 어떤 게이트가 활성인지 + S# 검증 참조가 표시됨.
>
> **운영 룰**:
> 1. 항목 검증 통과 시 아래 표의 상태를 ✅ + 날짜로 갱신하고 같은 커밋에 기록.
> 2. 새 게이트/staging-필수 기능이 생기면 **같은 커밋에서** 이 문서에 항목 추가
>    + `admin-system-monitoring.routes.ts` `OPS_GATES` 에 등록(staging_ref 부여).
> 3. staging 배포: `npm run deploy:staging` (`scripts/deploy-staging.sh`).
>
> ---
>
> ### 🔁 2026-09-21 대표 승인 — "staging 실결제" 는 **대표 통제 매장에서의 프로덕션 검증**으로 대체한다
>
> 결재 `docs/decisions/archive/2026-09-19-staging-gate-unperformable.md`(대표 *"모두 승인"*, 기본안=안 2).
> **배경**: 이 규칙이 2.5개월간 **한 건도 닫지 못했다** — 프로덕션 D1 을 공유하면 의미가 없어 별도 D1 이
> 필요한데, 1인 운영에서 그 유지보수를 아무도 시작하지 않았다. 그동안 머니 경로 변경은 *"배포는 됐지만
> 검증은 안 된"* 상태로 쌓였고, **문서가 거짓말을 하고 있었다**(audit log 는 "검증 필수" 라고 적어 두지만
> 아무도 안 하고, 다음 세션은 그 문장을 믿는다). S7 이 이미 그 대안으로 실제 검증을 했다 — 그걸 규칙으로 올린다.
>
> **⚠️ 진짜 프로덕션이다.** 그래서 조건 넷을 못 박는다. 하나라도 못 지키면 그 항목은 검증하지 않는다:
>
> | | 조건 |
> |---|---|
> | ⓐ | **실매출 영향 0 을 먼저 실측** — 해당 매장·상품의 주문이 0건임을 쿼리로 확인하고 그 근거를 적는다 |
> | ⓑ | 게이트는 **검증 직후 되돌린다**(계속 켜 두려면 그건 별도 결재) |
> | ⓒ | 판정 근거는 화면이 아니라 **원장 행**(`ledger_entries`·`influencer_attributions`) |
> | ⓓ | 결과를 이 문서에 **날짜와 함께** 기록한다 |
>
> 🔴 **바뀐 것은 *어디서 검증하는가* 하나뿐이다.** 머니 경로 변경은 여전히 **단독 세션 + 결재(등급 C)**이고,
> **실제 결제는 대표가 한다** — 세션이 대신 결제하지 않는다.

## S# — 게이트 플래그 (검증 전 활성 금지)

| ID | 게이트 | 위치 | 시나리오 | 통과 기준 | 상태 |
|---|---|---|---|---|---|
| **S1** | `commission_budget_enabled='true'` | platform_settings | 영입자 커미션 + 추천트리 커미션이 **겹치는** 3P 주문 결제 → 환불 | ① Σ(모든 커미션 적립) ≤ 주문당 예산(수수료−`pg_reserve_pct`) ② 환불 시 전 커미션 역전 대칭 ③ OFF 복귀 시 기존 동작과 동일 | ⬜ 미검증 (2026-07-04 배선). **2026-09-07 결재 Q4-2 로 켜기 확정(대표)** — 이 항목 통과가 선행. 지금 살아 있는 플랫폼 부담 축은 **영입 2%(직접 입점 매장만)** 하나라 시나리오를 그에 맞춘다: ⓐ 직접 입점 매장(채널 direct · `introduced_by_influencer_id` 있음) 주문 1건 → 영입 적립 = 2% 이고 총합 ≤ 10% − `pg_reserve_pct` ⓑ 같은 매장에 추천트리(`multi_tier_enabled`)까지 켜서 겹친 주문 1건 → Σ 적립이 예산에 비례 배분돼 상한을 안 넘는다 ⓒ 중개 매장 주문 1건 → 영입 0(08-31) ⓓ 환불 → 전 커미션 역전 ⓔ OFF 복귀 → 종전 동작. 판정 근거는 `ledger_entries`·`influencer_attributions` 행과 어드민 `/admin/commission-settings` 표시값의 일치 (PR [#1394](https://github.com/tobe2111/ur-live/pull/1394) 머지됨 `95d172157`) | 🔴 **2026-10-01 — 켜기 전에 판정 도구를 먼저 고쳤다**: 합격선의 재료인 수수료를 0원으로 읽고 있어 판정이 양쪽으로 틀렸다(§완료 기록 2026-10-01). 이제 라이브 주문에서 `platform_fee_krw=50 · budget_krw=22` 가 나온다.
| **S2** | `promo_funding_source='owner'` | platform_settings | 이용권 구매 → 매장에서 사용 → 환불 | ① 사용 시 매장 원장 promo debit **정확히 1회** ② 쇼핑 원장 fee 합산 정합 ③ 환불 시 debit 복원 | ⬜ 미검증 (2026-07-04 배선) |
| **S3** | `SHOPPING_LEDGER_ENABLED='true'` | Cloudflare env | 일반 쇼핑 주문 결제 → 환불 (쇼핑탭 재오픈 전 필수) | ① 셀러 원장 net 크레딧(gross+fee) **정확히 1회**(이용권/공구 주문은 skip — 이중적립 0) ② 환불 시 역전 → receivable 0 | ⬜ 미검증 (2026-07-01 배선) |
| **S5** | `pickup_unclaimed_policy_enabled='true'` | platform_settings | 🔴 **머니 경로 · 이미 흐르는 환불의 방향을 바꾼다**(cron `0 18` 실행 확인됨). 절차: P10 참조 | ① 게이트 OFF 로 되돌리면 **즉시 전액 환불 복귀** ② `storage` 미설정 상품은 **전액**(모르면 안 깎는다) ③ cron 2회 실행에도 **이중 환불 0**(CAS) ④ 깎인 만큼 `ledger_entries` 에 `unclaimed_forfeit` 1행 ⑤ **유어딜 5% 불변** | ⬜ 미검증 (2026-08-01 배선, 기본 OFF) |
| **S6** | `partial_refund_enabled='true'` | platform_settings | 🔴 **머니 경로.** 부분환불 금액을 사람이 정한다. 절차: P11 참조 | ① OFF 면 금액 설정 API **403**(=현행 전액 환불 그대로) ② 결제액 초과 입력이 **서버에서** 클램프 ③ 환불 실행 후엔 금액 변경 불가 ④ 저장 값이 Toss 취소·딜 비례 복원·정산 clawback 에 **그대로** 반영 | ⬜ 미검증 (2026-08-01 배선, 기본 OFF) |
| **S7** | `fee_channel_rates_enabled='true'` | platform_settings | 🔴 **머니 경로 · 플랫폼 take 율 자체를 바꾼다.** 직판 상품 주문 1건 + 중개(벤더) 상품 주문 1건 각각 결제 → 환불 | ① 직판 주문의 원장 fee 가 **10%** ② 중개 주문이 **5%** ③ 채널이 **확정된** 매장은 채널이 `sellers.commission_rate` 를 **이긴다**(2026-08-27 — 그 컬럼은 tier cron 이 덮어써서, 아래에 두면 채널 요율이 조용히 지워진다) ④ 채널 **미지정**이면 종전 경로 폴백(모르면 바꾸지 않는다) ⑤ 환불 시 fee 역전 대칭 ⑥ **유어딜 5% 불변식**([INV-#44]) 위반 0 | 🔴 **2026-08-29 라이브 ON** (대표 지시 *"채널 요율은 지금 켜줘"* — **staging 실결제 없이 켰다**). 당시 판매 중 이용권 0개·성공 주문 0건이라 잘못 걷힐 돈이 없었고, 첫 실매출 전에 맞춰 두는 판단. 저장값: `fee_channel_rates_enabled=true` / `platform_fee_pct_direct=10` / `platform_fee_pct_brokered=5`. 채널 지정된 매장은 홍대돈까스(14, brokered→5%) 하나뿐이고 나머지는 정지됨. 🔑 **2026-08-30 대표 확인: 그 홍대돈까스도 AB테스트용 가상 매장이다 — 실제 사업자 매장은 0곳.** 즉 지금 이 게이트가 영향을 주는 실제 돈은 없고, **대표가 통제하는 매장이라 실결제 검증을 여기서 돌릴 수 있다**(brokered 로 1건 → 5% 확인, `direct` 로 바꿔 1건 → 10% 확인). ✅ **2026-09-21 첫 실결제 통과** — 대표가 01:36 KST 에 홍대돈까스(14) 이용권을 **토스 카드 1,000원**으로 결제했다. 🧾 **2026-10-01 — ① 직판 10% 준비물 확인됨**: `urdeal.kr/group-buy/2917`(매장 24 구서 우성아파트 · `approved` · `store_channel=direct` · 10% · 재고 200 · 10,000원 ⇒ 수수료가 **1,000원**으로 떨어져 10% 인지 눈으로 보인다). 새로 만들 것 없다.
원장 실측(`ledger_entries` id=3, `reference_id=GB-3-1789611467065`): `amount=1000` · `debit=user:3` · `credit=seller:14` ·
**`fee_amount=50`(정확히 5%)** · `fee_account=platform:commission`. 홍대돈까스는 `seller_meta.store_channel='brokered'` 이므로
**중개 요율 5% 가 채널대로 찍혔다**(①직판 10% 는 아직 미측정 — 직판 채널 매장의 주문이 0건). 유어딜 5% 불변식 위반 0.
⚠️ **남은 검증**: ⑤ **환불 시 fee 역전 대칭**(그 주문을 환불해 원장 역전 1행 확인) + ① 직판 10%(채널을 `direct` 로 바꿔 1건). 롤백은 `/admin/platform-settings` 에서 게이트를 `false` 로 (즉시 종전 동작). · 2026-08-25 손잡이 신설 · **2026-08-27 재작업**: 대행사도 자기 키에서 요율을 받고, 채널이 매장별 값보다 위로 올라갔다. 라이브 실측상 매장 7곳 전부 `commission_rate=10` 이라 그 전엔 대행사가 10% 를 냈다) |
| **S4** | `FEE_RESOLVER_ENABLED='true'` | Cloudflare env | 다양한 소유모델 주문 여러 건 결제 (그림자 — 정산 무영향) | ① `order_fee_breakdown` 에 주문당 1행 기록 ② 기록된 분배 vs 현행 정산 비교 검증 → 일치 확인 후에만 authoritative 전환 논의 | ⬜ 미검증 (2026-06-27 배선) |
| **S8** | (없음 — 상시) | 코드 | 🔴 **머니 경로 · 소개자 몫 계산이 바뀐다.** 딜 계약(`seller_influencer_deals`) 있는 매장에서 소개자 링크로 결제 1건 + 딜 없는 매장에서 결제 1건 | ① 딜 있는 주문: 소개자 몫 = **딜 % 그대로**(2% 로 안 잘림) ② 딜 없는 주문: 소개자 몫 **0원**(자동 1% 안 나감) ③ 매장 정산액이 그만큼 늘었는지 ④ `payout_method='deal'` 인 소개자가 어드민 지급대기 알림에 **뜨는지**(종전엔 계좌 없다고 누락) | ⬜ 미검증 (2026-08-30 — 대표 "자동분은 빼줘"). 게이트 없음: 머지 즉시 적용된다. **2026-09-07 결재 Q2-1("상한 없음") 로 확정** — 정산 순수함수의 옛 clamp 인자까지 제거(PR [#1392](https://github.com/tobe2111/ur-live/pull/1392) 머지됨 `6c50b8fac`). 이 항목 ①이 그 판정이다. | 🔎 **2026-10-01 실측 정정 — "지금 돈이 그 규칙으로 흐르고 있다" 는 사실이 아니다**: `influencer_attributions`·`affiliate_earnings`·`referral_commissions` **전부 0행**이고, 유일한 딜 계약(id=1 · 매장 15 ↔ 소개자 37 · 5% · active)이 걸린 매장의 주문이 **0건**이다. 코드는 게이트 없이 라이브지만 **돈이 그 경로를 지난 적은 없다**(지금 틀려 있어도 피해자가 없다). 검증 준비물은 `urdeal.kr/group-buy/2916`(매장 15, 재고 10) — ⚠️ 그냥 사면 ②만 재어진다. ①을 재려면 **소개자 37 의 `?ref=` 링크로** 들어가야 한다. 상세: `docs/handoff/2026-10-01-money-gate-judge-broken.md` §7-B.
| **S9** | `voucher_deal_payment_enabled='true'` + 클라 `VOUCHER_DEAL_PAYMENT_ENABLED` | platform_settings + 배포 | 🔴 **머니 경로 · 2겹 게이트.** 이용권을 딜로 결제 1건 → 매장 사용 → 환불. **선행 필수: `influencer_deal_bonus_pct=0`** | ① 게이트 OFF 면 이용권 딜 결제가 **400 `DEAL_PAYMENT_NOT_ALLOWED`**(=이 PR 이 닫은 기존 구멍) ② 교환권(`deal_only=1`) 딜 결제는 **영향 0** ③ 딜 차감이 **무상 버킷 우선**, 정확히 1회 ④ 매장 원장 크레딧이 카드 결제와 **동일 금액** ⑤ 환불 시 딜이 **무상으로** 복원(현금 유출 0) ⑥ 보너스가 0 인지 재확인 — 20% 면 건당 8~14원 적자 | 🟡 **2026-09-04 라이브 ON** (대표 지시 *"머지하고, 너가 직접 켜줘"*). 선행 조건 실측 확인: `influencer_deal_bonus_pct = 0`. 게이트·클라 플래그 둘 다 켜짐. **남은 것은 실결제 1건** — 잔액 충분 계정으로 전부-딜 구매(Toss 호출 0) → 매장 원장 크레딧 → 환불 시 딜이 **무상으로** 복원. 롤백: `/admin/platform-settings` 에서 `OFF` (배포 불필요) |
| **S10** | `influencer_payout_cash_fee_pct` > 0 | platform_settings | 🔴 **머니 경로 · 인플루언서가 받는 돈이 줄어든다.** 현금 수령 소개자 1건 지급 처리 + 딜 수령 1건 | ① 수수료 0 이면 종전과 **동일 금액**(기본값) ② 율 설정 후 어드민 화면·확인창·실송금 안내가 **같은 숫자** ③ 딜 수령엔 수수료 **0** ④ 원천징수 대상액이 `총액 − 수수료` 인지 (**세무 확정 선행**) ⑤ 기타소득 원천징수가 1원 늘어난 것(부동소수점 수리) 확인 | ⬜ **배선 안 됨** — 🩸 2026-09-15 정정: 여기 *"2026-08-31 배선"* 이라 적혀 있었으나 `influencer_payout_cash_fee_pct` 가 **main 에 없다**(레포 전체 grep 0). 코드는 PR [#1269](https://github.com/tobe2111/ur-live/pull/1269) 에 있고 **아직 열려 있다.** ⇒ 검증 이전에 **머지가 선행**이다. 그때까지 이 행은 '켤 수 있는 게이트' 가 아니다 |
| **S12** | `voucher_partial_deal_enabled='true'` | platform_settings | 🔴 **머니 경로 · 결제 금액이 두 갈래로 갈린다.** 딜 잔액이 있는 계정으로 이용권 카드결제 1건 → 전액 환불 1건. 잔액이 총액보다 많은 경우도 1건 | ① 카드 청구액 + 딜 차감액 = **상품 총액**(어느 쪽도 더 걷히지 않는다) ② `orders.total_amount` 는 **총액 그대로** — 딜을 써도 매장 정산이 안 줄어든다 ③ 딜 차감 **정확히 1회**(웹훅이 또 빼지 않는지 `point_transactions` 로 확인 — 주문이 PAID 로 들어가 웹훅이 즉시 return 하는 설계) ④ 무상 딜이 **먼저** 빠진다 ⑤ 환불 시 딜이 복원되고 무상분은 무상으로 복원 ⑥ 잔액이 총액보다 많아도 카드가 최소 100원은 청구된다(전부-딜은 별도 흐름) ⑦ 게이트 OFF 복귀 시 총액과 다른 청구액은 `AMOUNT_MISMATCH` | 🟡 **2026-09-04 라이브 ON** (같은 지시). 선행 조건(`influencer_deal_bonus_pct = 0`) 실측 확인. ⚠️ **켜자마자 환불 결함 2건이 드러나 같은 날 수리**했다 — `refundOrderFully` 와 `returns.routes` 가 카드에 **총액**을 취소 요청해 `EXCEED_CANCEL_AMOUNT` 로 환불이 통째로 막히거나(전액) 딜이 따로 더 나가 과다 환불(부분)되던 것. 지금은 환불액을 카드 몫과 딜 몫으로 나눈다. **남은 것은 실결제 1건** — 딜+카드 구매 → 결제창에 `상품/딜/카드` 3줄 표시 → 환불 → **카드 몫 취소 + 딜 몫 복원, 합계 = 총액**. 롤백: 게이트 `OFF` (배포 불필요) |
| **S-CART** | `voucher_cart_enabled='true'` + 클라 `VOUCHER_CART_UI_ENABLED` | platform_settings + 배포 | 🔴 **머니 경로 · 2겹 게이트.** 이용권 장바구니로 여러 매장을 한 번에 결제. 절차 15항목: 아래 `## S-CART` 절 | ① 서로 다른 매장 이용권이 **전부** 발급되고 정산이 셀러별로 갈린다 ② 한 줄이라도 막히면 **결제창이 안 열린다**(부분 구매 0) ③ 교환권(`deal_only=1`)은 400 `DEAL_ONLY_NOT_SUPPORTED` — 딜로 살 것이 원화로 청구되지 않는다 ④ 환불 시 매장별로 각각 회수 | 🟡 **2026-09-15 서버 게이트 ① ON** (대표 "장바구니 켜줘"). ②`VOUCHER_CART_UI_ENABLED` 는 **여전히 OFF** — 담기 버튼이 없어 신규 유입 0(당시 장바구니 내 이용권 0건 실측). ①을 켠 이유는 **이 표를 실행할 수 있게 하려는 것**이다(게이트가 꺼져 있으면 S-CART 자체를 못 돈다). ⛔ **아래 15항목 실결제 미실시** — 통과 전에는 ②를 켜지 않는다. 롤백: 어드민에서 `voucher_cart_enabled='false'`(배포 불필요, 1초) |
| **S11** | `review_bonus_owner_funded='true'` | platform_settings | 🔴 **머니 경로 · 매장 정산에서 돈이 나간다.** 매장이 셀러 대시보드에서 후기 보너스 금액 설정 → 그 매장 상품에 후기 제출 → 어드민 승인 | ① 유저에게 보너스가 **먼저** 지급되고, 그 뒤에만 매장 원장 debit ② debit **정확히 1회**(`reference_id='review:{id}'` 멱등 — 같은 건 재승인해도 추가 0) ③ 게이트 OFF 로 되돌리면 판정이 `platform` 이라 **차감 0**(즉시 현행 복귀) ④ 매장이 금액을 설정하지 않았으면 게이트가 켜져 있어도 `platform`(=차감 0) ⑤ 셀러 대시보드 문구가 서버 판정(`funded_by`)과 일치 ⑥ **유어딜 5% 불변식**([INV-#44]) 위반 0 | ⬜ 미검증 (2026-09-01 배선, 기본 OFF) |

| **S-SEED** | `seeding_pass_charge_enabled='true'` | platform_settings | 🔴 **머니 경로(신청권 카드 구매).** `/my-seeding` → 5장 묶음 결제 → 체험 승인된 신청에 일정 제출 → 매장 사정 취소 | ① 결제 1건에 신청권 **정확히 5장**(새로고침·두 번 승인해도 5장 — `seeding_pass_tx(kind,ref)` UNIQUE) ② 금액이 묶음 가격과 다르면 승인 안 됨 ③ 일정 제출 시 **무료 칸부터** 1장 ④ 매장 사정 취소 시 쓴 칸으로 1장 반환 ⑤ 체험 이용권이 `is_experience=1` 로 발급되고 자동 정산에 안 잡힌다 ⑥ 안 쓴 묶음 구매 취소 → 토스 전액 취소 + 유료 칸 차감, 1장이라도 썼으면 거절 | ⬜ 미검증 (2026-10-31 배선, 기본 OFF — 가입 혜택 무료 3회는 게이트 무관하게 동작) |
| **S-SHELLSW** | `shell_sw_enabled='true'` | platform_settings | 🟡 **머니 접촉 간접(결제 복귀 URL 을 SW 가 손대지 않아야 한다).** 2026-04-27 SW 사고 이력. `?__shellsw=1` 로 **자기 폰에서만** 켠 뒤 ① 홈 두 번째 방문이 서버 응답 전에 뜸(`X-Shell-Served: cache` 또는 `<meta name="ur-shell-cache">`) ② 카카오 로그인 시작→콜백→홈 로그인 상태 ③ 토스 결제 성공 복귀(`paymentKey` 쿼리) 정상 ④ `/u/me` 리다이렉트 ⑤ 어드민 로그인 ⑥ `?__shellsw=0` 으로 끄면 SW 가 사라짐. 전부 통과 후 어드민에서 켜고 **1주 관찰**(CLAUDE.md 재도입 조건) | ⬜ 미검증 (2026-11-09 배선, 기본 OFF) |

## P# — 게이트 없는 staging-필수 검증 (코드 경로 변경분)

| ID | 항목 | 시나리오 | 통과 기준 | 상태 |
|---|---|---|---|---|
| **P1** | 가상계좌(무통장) 조기확정 방어 (2026-07-01) | 가상계좌 결제 → 입금 전/후 확인 | 입금 전: 주문 `AWAITING_PAYMENT` + 재고/딜/교환권 발송 미실행. 입금 webhook 후: 확정 + KT 발송 **1회** | ⬜ |
| **P2** | 혼합결제 딜 차감 bind fix (2026-07-01, 쇼핑 재오픈 전) | 쿠폰+딜 혼합 결제 → 환불 | confirm 통과 + 딜 잔액 차감 1회 + 환불 시 복원 | ⬜ |
| **P3** | 결제 felt-latency waitUntil 이동 (2026-07-02) | 교환권 딜결제 1회 | 응답 즉시 + 교환권 수초 내 도착 + `kt-alpha-voucher-retry` 스위퍼 무발동(정상 주문) | ⬜ |
| **P4** | webhook-only 확정 알림 대칭 (2026-07-01) | 브라우저 confirm 누락 상태로 webhook 확정 / Toss측 취소 | 셀러 '결제 확정' 벨 1회 / 구매자 취소 알림 1회 | ⬜ |
| **P5** | 확정경로 side-effect 대칭 3종 (2026-06-26) | 디지털 상품·교환권·혼합결제 각 1회 (webhook-only 포함) | 디지털 보관함 발급 1회 / KT 발송 1회(이중발송 0) / 딜 차감 1회 | ⬜ |
| **P6** | TossPaymentWidget 약관 클릭-시점 검증 (2026-06-26) | 미동의 클릭 / 동의 후 결제 | 미동의: 안내+스크롤(Toss 미호출) / 동의: 정상 진행 | ⬜ |
| **P7** | 결제 셀프취소 3건 fix (AUDIT_INVARIANTS 2026-06-26, 쇼핑 재오픈 전 fix 필요) | TECHNICAL_DEBT 등록분 — fix 후 시나리오 확정 | 쇼핑 재오픈 전 fix + 검증 | ⬜ (fix 선행) |
| **P8** | 링크샵 공유 카드 (2026-07-01) | `/u/{handle}` 카톡 공유 + 하드로드 | 큐레이터 이름·프로필 OG 카드 / 로더 1종만 노출 | ⬜ |
| **P13** | 리뷰 자격 = 이용권 사용자 (2026-09-02) | 이용권 구매 후 **사용 전** 리뷰 시도 / 매장 사용 후 리뷰 | 사용 전: 403 "이용권을 사용한 뒤에" + 리워드 0 / 사용 후: 등록 + 리워드 1회(사용한 장의 주문) · 교환권·쇼핑은 종전대로 구매만으로 등록 · **배송 상품(식품/리빙)도 구매만으로 등록**(09-02 2차 — 카테고리 조건 추가) | ⬜ |
| **P14** | 이용권 셀프 사용 = 매장 확인코드 (2026-09-03 대표) | 실매장 이용권을 코드 없이 셀프 사용 시도 / 코드 입력 후 시도 / 데모 이용권 셀프 시도 | 코드 없음: 403 `STORE_CODE_REQUIRED` · 코드 일치: 사용 처리 1회 · 데모: 403 `NO_STORE` · **직원 QR 스캔(use-by-seller)은 세 경우 모두 정상 동작** | ⬜ |
| **P15** | 🥕 승인 전 매장 좌석 개방 + 정산 승인 게이트 (2026-09-20) | ① 중개사가 새 매장 등록(pending) → 그 매장 좌석으로 전환 → 이용권 등록·협업 코드 발급 ② 그 매장 이용권을 직링크로 1건 결제·사용 처리 ③ `payouts-generate` 수동 실행 ④ 어드민 승인 뒤 다시 실행 | ①: 전환 200 + 등록·발급 성공 + 메인 피드에 **미노출** · ②: 원장 `seller:{id}` credit 1행 · ③: 그 매장 `payouts` **0행**(로그 `skip unapproved seller`) · ④: `payouts` 1행(전기간 외상 회수) — 승인 전에 돈이 나가면 실패 | ⬜ |
| **P9~P11** | 🔴 **통합 실결제 절차 (결제 방문 1회)** — 공구 특가 · 미수령 환불 · 부분환불 | [gb-price-production-verification.md](./design/gb-price-production-verification.md) §통합 | 아래 §통합 실결제 표 참조 | ⬜ |
| **P12** | 자기 링크 자기 구매 보상 0 (2026-09-02 대표) | 사업자 유저가 `?ref={자기 sellers.id}` 로 이용권 카드 결제 | `affiliate/influencer` 적립 0 · 사용자 보너스 0 · 구매 자체는 정상 발급 (`gb-purchase-guards.isSelfReferral`) | ⬜ |
| **P16** | 💸 결제된 주문의 `payment_status` (2026-09-21) | 🔴 **머니 경로 · 환불 게이트를 연다.** ① 이용권 카드 결제 1건 → `orders` 행 확인 ② 그 주문을 **소비자 앱에서** 환불 요청 ③ 셀러 대시보드에서 환불 1건 ④ `repair-schema` 1회 실행 후 재실행 | ①: `payment_status='approved'`(종전 `pending`) · ②: 400 *"결제가 완료되지 않은 주문입니다"* 가 **안 뜬다**(⚠️ 공구 카드 주문은 `toss_payment_key` 가 NULL 이라 여기서 422 `PAYMENT_KEY_MISSING` 에 막힌다 — 그건 이 항목 범위 밖이고 아래 후속에 적었다) · ③: 환불 뒤 `payment_status='refunded'`(머지 전엔 `approved` 로 남아 **매출로 계속 집계**됐다) · ④: backfill 이 결제 흔적 있는 `PAID/DONE/DELIVERED` 행만 바꾸고 `CANCELLED` 57건은 **그대로**, 2회 실행해도 결과 동일(멱등) | ⬜ 미검증 |

| **P17** | 🎟️ 이용권 **일부 환불**(장 단위, 2026-09-28 대표 *"일부 환불 가능하게 해줘"*) | 🔴 **머니 경로 · 게이트 `voucher_partial_refund_enabled`(기본 OFF).** ① 같은 이용권 **3장**을 한 주문으로 카드 결제 ② 그중 **1장을 매장에서 사용** ③ 게이트 OFF 상태로 마이 → 부분 취소 시도 ④ 게이트 ON 후 **1장** 환불 ⑤ 남은 1장(미사용) 환불 ⑥ 이미 쓴 1장 환불 시도 | ③: **403** `VOUCHER_PARTIAL_REFUND_DISABLED`(현행과 동일) · ④: 금액이 **장당가 그대로**(사람이 못 정한다) · `vouchers` 에서 **그 1장만** `refunded`, 나머지 2장 불변 · `orders.refunded_amount` = 장당가 · 토스 부분취소 1건 · ⑤: 남은 미사용 전부를 무르면 **전액 경로**로 넘어가 주문이 `CANCELLED`·쿠폰/커미션까지 대칭 역전 · ⑥: **400** `NO_REFUNDABLE_VOUCHER`(매장이 이미 내준 것은 셀프 환불 불가) · ⚠️ 어필리에이트·영입 커미션은 **비례 역전이 없어** 무른 장의 몫이 남는다(의도 — 적게 회수하는 쪽) | ⬜ 미검증 (2026-09-28 배선, 기본 OFF) |

### 🔴 통합 실결제 (대표 결제 방문 **1회**) — 2026-08-02 대표 확정 ⑥

> 🧭 **실행할 때는 [`VERIFICATION_DAY.md`](./VERIFICATION_DAY.md) 를 열어라** — 이 절의 근거를
> 반나절 순서(준비물 만드는 화면 → 결제 4건 → 다음날 조회 → 기록)로 풀어 놓은 실행서다.
> 이 절은 *무엇을 왜* 보는지, 그쪽은 *어디서 어떻게* 하는지를 담는다.

**목적**: 대표의 결제 세션 횟수를 최소화한다. 아래는 **한 번의 방문에 몇 건까지 되는지 실제로 판정**한 결과다.

⚠️ **2026-08-12 정정 — 준비물은 DB 가 아니라 화면에서 만든다.** 아래 표가 `pickup_storage=room`,
`공구가` 를 **products 컬럼처럼** 읽히게 적어 놨는데, 실측하면 그 둘은 products 에 **없다** —
`product_supply_meta` 사이드테이블의 K-V(`pickup_storage` · `gb_price`)다(products 는 컬럼 예산제).
⇒ DB 를 직접 고치려 들면 막힌다. **셀러 `/seller/products/quick`(⚡ 빠른 공구 등록)** 한 화면이
공구가·마감·픽업일·보관구분을 함께 받고 서버가 알아서 저장한다.

| 준비물(테스트 상품) | 왜 |
|---|---|
| **A** 공구가만 설정 | P9 ① |
| **B** 공구가 + tiers **병존** | P9 ② — 이중할인 없이 공구가 그대로여야 한다(더 싸면 실패) |
| **C** `voucher_expiry` 를 **오늘**로 · 보관구분 **실온(room)** | P10 — 만료를 기다리지 않으려면 상품에서 만료일을 당겨야 한다 |
| **D** 아무 소액 상품 | P11 반품용 |

**한 방문에 되는 것 (결제 4건)**
1. **P9** — A·B 결제 → 원장 플랫폼 분 = **결제액의 5%**(상시가 5% 아님) → 즉시 전액 환불
2. **P11** — D 결제 → 반품 신청 → 승인 → 검수 통과 → **금액을 결제액보다 작게 저장** → 환불 실행
   → ① Toss 취소액 = 저장액 ② 딜 **비례** 복원 ③ 초과 입력 클램프 안내 ④ 환불 후 변경 400
3. **P10 — 결제까지만.** C 결제 후 종료

**한 방문에 안 되는 것 (판정만 다음날, 결제 없음)**
- **P10 판정**: 미수령 스윕은 cron `0 18 * * *` = **KST 03:00** 에 하루 한 번 돈다.
  ⇒ 다음날 아침 어드민에서 **조회만** 한다 — 환불액이 설정 비율인지 · `ledger_entries` 에
  `unclaimed_forfeit` 1행인지 · cron 재실행에도 추가 환불 0인지.
  ⚠️ 이때 `pickup_unclaimed_policy_enabled` 가 **켜져 있어야** 한다(꺼져 있으면 전액 환불이 정상 동작).

> 🔴 **게이트를 언제 켜는가**: 아래 §점등 순서. 이 절차서의 검증은 **게이트를 켠 상태에서** 해야 의미가 있고,
> 실패하면 **즉시 끄면 현행으로 복귀**한다(전 게이트 공통 설계).

### 🔴 S12 선행 — 딜 보너스가 0 이 되기 전에는 켜지 않는다 (2026-09-01 신설)

**부분결제는 "딜을 쓸 수 있게" 하는 것이고, 딜은 지금 액면가보다 비싸다.**

`influencer_deal_bonus_pct` 의 시드 기본값이 **20** 이다(`repair-schema/column-repairs.ts`).
인플루언서가 현금 대신 딜로 정산받으면 20%가 더 붙으므로, **딜 1,000원은 유어딜에게
1,200원짜리 부채**다. 그 딜이 마진 5~10%인 이용권 결제로 흘러가면 **팔릴수록 손해**다.

| | 마크업 | 딜 보너스 | 상쇄 |
|---|---|---|---|
| 교환권(KT) | 소비자 20% | 20% | ✅ 상쇄됨 |
| **이용권** | **5~10%** | 20% | ❌ **건당 적자** |

교환권은 소비자 마크업 20%가 보너스를 상쇄해 왔다. **이용권엔 그 상쇄가 없다.**

⇒ **점등 순서**: `influencer_deal_bonus_pct = 0` **먼저** → 그다음 `voucher_partial_deal_enabled`.
   같은 이유로 PR #1272 의 `voucher_deal_payment_enabled`(전부-딜)도 같은 선행 조건을 갖는다 —
   그 PR 본문이 이 구조를 먼저 지적했고, 순서를 맞출 것.

⚠️ **이 절은 뒤늦게 추가됐다.** 2026-09-01 에 부분결제를 배선하면서 이 선행 조건을 빠뜨렸고,
같은 레일을 건드리는 PR #1272 를 읽다가 발견했다. **게이트를 만든 사람이 "무엇이 선행돼야 하는가"를
안 적으면, 켜는 사람은 그걸 알 방법이 없다.**

### 🚦 게이트 점등 순서 (2026-08-02 대표 확정 ⑤)

1. **P9 통과** → `gb_engine_enabled` ON (⚠️ 클라 `GB_ENGINE_ENABLED` 도 함께)
2. **파일럿 1호 몰 개설 시점** → 그 몰의 `wholesale_malls.consumer_path = 1`
3. **첫 픽업 공구 개설과 동시** → `pickup_unclaimed_policy_enabled` + `partial_refund_enabled` 동시 ON

각 게이트의 *"무엇이 확인되면 켜는가"* 는 **어드민 `/admin/system-monitoring` → 게이트·하트비트 탭**에
한 줄씩 표시된다(`OPS_GATES.turn_on_when`). **점등 조건 없는 게이트는 영원히 안 켜진다** —
실제로 13개가 전부 미설정인 채로 있었다.

### 🔍 게이트 판정은 **주문번호 하나**로 한다 (2026-09-15 확장)

```
GET /api/admin/promo-ledger/order/:orderNumber      (read-only, finance)
```

결제 한 건 하고 그 주문번호를 넣으면 **여섯 게이트가 한 화면에서 판정**된다. 게이트마다 표를
서너 개씩 손으로 대조해야 했던 것이 이 게이트들이 몇 달째 미검증인 이유였다 —
**손으로 세야 하는 검증은 아무도 안 한다.**

| 응답 `gates.*` | 무엇을 보나 | 통과선 |
|---|---|---|
| `s2` | 이용권 사용 시 매장 원장 promo debit | `exactly_once` · `reversal_symmetric` |
| `s3` | 쇼핑 주문 셀러 net 크레딧 | 〃 |
| `s4` | `order_fee_breakdown` 그림자 기록 | `one_row_per_order` |
| `s5` | 미수령 몰수(`unclaimed_forfeit`) | `no_double_forfeit` |
| `s6` | 사람이 정한 부분환불 금액 | `within_paid` |
| **`s8`** | **소개자 몫 = 매장이 합의한 딜 %** | `matches_deal_pct` |

🔴 **읽는 법 셋** — 안 지키면 통과가 아닌 것을 통과로 읽는다.
1. **`readable: false` 는 실패가 아니라 "판정 불가"** 다. 통과로 세지 말 것.
2. **0건은 `gate_on` 과 같이 읽는다.** 게이트가 꺼져 있으면 0건이 정상이다.
3. **`s8` 만 게이트가 없다** — 2026-08-30 머지 즉시 라이브다. 나머지는 켜야 도는 코드다.

⚠️ 이 화면이 **못 보는 것**: S8 의 ③매장 정산액 증가분·④`payout_method='deal'` 소개자의 지급대기
노출은 주문 한 건으로 판정되지 않는다(`/admin/payout-center` 에서 본다). S10 은 **코드가 아직
main 에 없다**(PR #1269 미머지).

### 🔍 S1 절차 — 손으로 더하지 않는다 (2026-09-15 신설)

S1 의 통과 기준은 *"Σ적립 ≤ 주문당 예산"* 인데, 그걸 보려면 `affiliate_earnings` ·
`referral_commissions` · `influencer_attributions` · `agency_store_intro_commissions` ·
`ledger_entries` 를 **손으로 조회해 더해야** 했다. **손으로 더해야 하는 검증은 아무도 안 한다** —
그래서 2026-07-04 에 배선된 이 게이트가 두 달 넘게 미검증으로 남았다. 이제 서버가 판정한다.

```
GET /api/admin/promo-ledger/order/:orderNumber      (read-only, finance 권한)
```

응답의 **`verdict` 두 줄**이 판정이다.

| 필드 | 뜻 |
|---|---|
| `within_budget` | Σ적립 ≤ 예산인가 — **S1 의 합격선** |
| `over_by_krw` | 넘었다면 얼마나 |

같이 오는 것: `budget`(이 주문의 실제 원장 `fee_amount` − PG 준비금) · `grants`(4축 적립,
축별 금액·행수) · `platform_revenue`(credit/debit).

**절차 4단계**

1. **게이트를 끈 채로** 결제 1건 — 커미션 축이 **겹치게**(직접 입점 매장 · `introduced_by_influencer_id`
   있음 · `multi_tier_enabled` ON). 여기서 `within_budget: false` 가 나오는 것이
   **이 게이트가 필요하다는 증거**다. `true` 가 나오면 축이 안 겹친 것이니 준비물을 다시 본다.
2. `commission_budget_enabled = 'true'` 로 켜고 같은 조건으로 결제 1건 → `within_budget: true`.
3. 그 주문을 **환불** → 4축 적립이 전부 역전되는지(`grants` 가 0 으로).
4. 게이트 `'false'` 복귀 → 종전 동작과 같은지.

⚠️ **`platform_revenue.debit_krw > 0` 은 결함이 아니다.** 2026-09-07 결재 Q4-2 로
*"유어딜 5% 는 어떤 커미션에도 안 쓴다"*(2026-07-08 원칙)가 **폐기**됐다 — 성장 커미션은
플랫폼 수수료 안에서 부담하되 총합이 예산을 못 넘게 아비터가 강제하는 쪽으로 갔다.
그래서 S1 의 합격선은 `within_budget` **하나**이고, 원장 debit 은 참고 수치다.

## 🧾 S-EXBOOK — 만료 환불이 주문 장부에 적힌다 (2026-10-06)

게이트 없음(배포되면 바로 적용). 결재 `docs/decisions/archive/2026-10-02-expired-refund-not-booked.md`.

**왜 staging 이 필요한가**: 유닛 시험은 SSOT SQL 을 실제 sqlite 에 돌려 *"적으면 두 번째 환불액이
0"* 까지 증명했지만, **라이브 cron 이 그 자리에서 실제로 부르는지**는 발화해 봐야 안다
(2026-09-30 에 "조회·선점은 멀쩡한데 환불이 0건" 이던 것이 정확히 그 층의 사고였다).

| # | 무엇 | 기대 |
|---|---|---|
| S-EXBOOK1 | 만료 이용권 1장을 만들고 `0 18 * * *`(03:00 KST) 회차를 기다린다 | `vouchers.refund_status='refunded'` + 딜/카드 환불 1회 |
| S-EXBOOK2 | 그 주문의 `orders.refunded_amount` | **환불액과 같다**(전엔 0 이었다) |
| S-EXBOOK3 | 어드민 주문 환불을 **그 주문에** 눌러 본다 | 더 나갈 금액이 **0** — 이중환불이 구조적으로 막힌다 |
| S-EXBOOK4 | 이용권 **두 장**이 한 주문인 건 | 장당 누적되고 합이 `total_amount` 를 **안 넘는다** |
| S-EXBOOK5 | 로그 | 기록 실패 시 `장부 기록 실패` 가 **크게** 남는다(조용히 지나가지 않는다) |

⚠️ **반대 방향 사고도 본다**: 장부가 총액을 넘겨 적히면 상한이 거짓이 되어 **정당한 환불을 막는다.**
S-EXBOOK4 가 그 방향이다.

## 🔗 S-MATCH — 딜 링크로 판 이용권에 소개자 커미션이 붙는다 (2026-10-10, 대표 *"고쳐줘"*)

**바뀐 것**: 이용권 구매 세 곳(`/join` 딜 · `/confirm-toss` 카드 · 장바구니 `/cart/init`)이 소개자를 본문 `ref` 가 비면
`X-Affiliate-Ref` 헤더 → `affiliate_ref` 쿠키에서 읽는다(`pickGbRefSource`). 커미션 계산은 무수정이다 — **활성 딜이 있을 때만** 나간다.
같은 PR 에서 이용권 사용 시 영입 셰어(수수료 20%)를 코드에서 삭제했다(대표 "마저 폐지해줘").

| # | 하는 일 | 맞으면 |
|---|---|---|
| S-MATCH-1 | 매장 A ↔ 소개자 B 활성 딜(예 5%) 준비 · **다른 계정** C 로 B 의 딜 링크(`?ref=B`) 열기 | `localStorage.affiliate_ref = B` |
| S-MATCH-2 | C 가 카드로 그 이용권 결제 | `influencer_attributions` 에 `influencer_id=B` · 금액 = 결제액 × 5% · pending |
| S-MATCH-3 | C 가 딜로 결제(전부 딜) | 같은 행이 생긴다(딜 경로도 귀속) |
| S-MATCH-4 | 활성 딜이 **없는** 매장 이용권을 `?ref=B` 로 결제 | 커미션 행 **0** (귀속만 넓어졌지 지급 조건은 그대로) |
| S-MATCH-5 | B 본인이 자기 링크로 결제 / B 의 연결 셀러 id 를 ref 로 | 커미션 행 **0** (자기 귀속 차단) |
| S-MATCH-6 | 그 이용권을 매장에서 사용 처리 | 사용 처리 정상 · 원장에 `voucher:N:intro-inf` 행이 **안 생긴다**(영입 셰어 삭제) |
| S-MATCH-7 | 그 결제 환불 | S-MATCH-2 의 attribution 이 회수(clawed_back)된다 |
| S-MATCH-8 | (2026-10-11 24시간·마지막 링크) B 링크로 들어온 뒤 C 의 딜 링크로 다시 들어와 결제 | attribution 이 **C** 에게 간다 |
| S-MATCH-9 | 링크로 들어오고 24시간 지나 결제(`affiliate_ref_at` 을 25시간 전으로 바꿔 재현) | 커미션 행 **0** · 요청 헤더에 `X-Affiliate-Ref` 없음 · `affiliate_ref` 쿠키 지워짐 |

## 검증 데이 권장 순서 (반나절)

1. staging 배포 + `bash scripts/audit-gate.sh` GREEN 확인
2. **P1→P6** (게이트 무관 경로 변경분 — 현재 라이브에 이미 나가 있는 코드) 먼저
3. **S1→S4** 게이트를 staging 에서만 켜고 순서대로 (각각 켜기→검증→끄기, 상호간섭 배제)
4. 통과 항목 이 문서에 ✅ + 날짜 기록 → 프로덕션 게이트 활성은 별도 커밋/기록으로

## 완료 기록

| 날짜 | 항목 | 결과 | 비고 |
|---|---|---|---|
| 2026-10-15 | ✅ **딜 거래 기록 옛 CHECK 제거(VERIFICATION_DAY 0단계)** | ✅ **E4 통과** | 대표 승인 *"딜 사용 내역 이거 승인해줄테니 너가 해줘"*. 도구가 라이브 인덱스 `idx_point_tx_user_type(user_id,type)` 때문에 `DROP COLUMN` 에서 멈출 상태라 먼저 수리(#1835 `81fe2527b`). 10:05 KST 어드민 API apply → `verified:true`. D1 sqlite_master 실측: CHECK 0 · 26행 유지(charge 9/donate 10/refund 7) · 인덱스 3개 존재. 이제 `usage`·`admin_gift` 기록이 저장된다 ⇒ S12·S13 '딜 차감 1회' 판정 가능. ⚠️ 주문 89·90 의 과거 미기록분은 소급되지 않는다 |
| 2026-10-15 | **S-USEGATE-2** — 미사용 이용권의 소개비는 성숙하지 않는다 | ✅ **라이브 판정** | 게이트 `payout_requires_voucher_use='true'` · `influencer-payout` cron 이 `available_at`(10-14 04:55Z) **이후** 10-14 19:01Z 에 정상 실행(`cron_hb` ok) · 그 뒤에도 `influencer_attributions` id 1 `pending` · 이용권 id 4 `unused`. 송금 대기에 안 뜬다 |
| 2026-10-14 | **S-VC1 · S-VC4** — 딜·카드 구매가 에스크로로 | ✅ **원장 판정**(결제 0건 — 대표가 이미 한 주문 90·91·92) | `group_buy_join` 3건 전부 `credit=platform:escrow` · `fee_amount=0` |
| 2026-10-14 | **S-VC2** — 사용 처리 분개 | ✅ 원장 판정(주문 90 · 이용권 3) | `voucher_used` 7,125 → `merchant:14` + 375 → `platform:revenue` = 에스크로 7,500 전액 |
| 2026-10-14 | **S7 ②** — 중개 매장 5% | ✅ 원장 판정(주문 89·90) | 50/1,000 · 375/7,500. ① 직판 10% 는 대표가 운영하는 직판 매장이 없어 **2회차** |
| 2026-10-14 | **S9 ③④ · S14-3** — 전부 딜 구매 | ✅ 원장 판정(주문 91·92) | `donate` 1행씩 · `free_delta` = 금액(무상 먼저). 환불 쪽(⑤)은 1회차 ③ |
| 2026-10-14 | **S12 ①②** — 딜+카드 금액 | ✅ 원장 판정(주문 90) | `total_amount` 7,500 · `deal_used` 7,400. **③ 차감 1회는 판정 불가** — 아래 행 |
| 2026-10-14 | **S-EXBOOK3** — 주문 85 이중환불 구멍 | ✅ **닫힘**(원장 판정) | 10-06 엔 `total 1800 − booked 0` 이라 환불을 또 누르면 1,800 이 나갈 수 있었다. 지금 `refunded_amount=1800` = 총액 → 더 나갈 금액 0 · 환불 기록 1행(이중 0) |
| 2026-10-14 | **P16 ①** — 결제 주문 `payment_status` | ✅ 원장 판정(주문 89~92) | 넷 다 `approved` |
| 2026-10-14 | 🔴 **딜 사용 기록이 저장되지 않는다** | 🔴 **발견** | `point_transactions` 의 옛 `CHECK (type IN ('charge','donate','refund'))` 가 남아 있어(`point-ledger-unlock` 검사 `had_check:true` · 26행) 부분결제 딜 사용(`usage`)·어드민 선물(`admin_gift`)이 **거부되고 잔액만 움직인다.** 주문 89·90 의 딜 사용 기록 0행. 부분결제 주문 환불 시 무상분이 **유상으로** 복원된다(`computeFreeRestorePortion` 이 기록 없으면 0). 2026-08-31 에 만든 제거 도구가 아직 실행되지 않았다 ⇒ `VERIFICATION_DAY.md` **0단계** |
| 2026-10-14 | ⚠️ 매장 14 단일 레일 전 주문의 이중 적립 | ⚠️ 기록 | 주문 89 가 구매 때 `seller:14` 950 + 사용 때 `merchant:14` 950 으로 두 번 잡혔다(전환 경계에 걸친 1건). 매장 14 받을 돈 9,025(정답 8,075). 가상 매장이라 실돈 영향 0 — 지급 건이 생기면 승인하지 말 것 |
| 2026-10-02 | **S-EVR1** — 만료 이용권 자동환불 cron (라이브, 게이트 없음) | ✅ **E4 통과** | 아래 §S-EVR1. 같은 판정에서 **새 결함 1건** 발견 → 결재 `2026-10-02-expired-refund-not-booked.md` |
| 2026-10-06 | **S-EXBOOK1·2·4** — 만료 환불이 장부에 적힌다 | ⏸️ **판정 불가(재료 0)** | 만료 대기 이용권 **0건**(실측) — 다음 실물 만료 때 판정. 두 장 한 주문(4) 건도 없다 |
| 2026-10-06 | **S-EXBOOK3** — 이중환불이 막히는가 | 🔴 **오늘 실패(구멍 열림)** | 주문 85 에 환불을 누르면 **1,800 이 또 나간다**(실측 `total 1800 − booked 0`). #1625 는 *앞으로*만 막는다 ⇒ 소급 기록 PR #1630 이 이걸 0 으로 닫는다 |
| 2026-10-06 | **S-EXBOOK5** — 기록 실패가 크게 남는가 | ✅ **코드 확인** | `bookRefundOnOrder` 가 `changes=0`·예외 둘 다 `logError` 로 올린다(`.catch(()=>{})` 없음) |
| 2026-10-01 | **판정 도구 자체의 결함** (`GET /api/admin/promo-ledger/order/:no`) | 🔴 발견·수정 | 아래 §2026-10-01 |
| 2026-10-01 | S5 (`pickup_unclaimed_policy_enabled`) — 라이브 주문 1건 조회 | ⬜ 대상 없음 | 그 주문의 교환권 1장이 `expires_at=NULL`(무기한) — 미수령 몰수의 **대상 자체가 아니다**. 게이트 OFF·`forfeits 0` 은 "통과"가 아니라 "안 재어졌다" |
| 2026-10-01 | S4 (`FEE_RESOLVER_ENABLED`) | ⬜ 판정 불가 | `order_fee_breakdown` **테이블이 라이브에 없다**(게이트를 한 번도 안 켜 생성 자체가 안 됨). 스키마 사고가 아니다 |

### ✅ S-EVR1 — 만료 이용권 자동환불 (2026-10-02 03:20 KST 판정)

게이트 없는 항목이다(배포되면 바로 돈다). 결재 `docs/decisions/archive/2026-09-30-expired-voucher-refund-stolen.md`
가 요구한 세 줄을 **값으로** 확인했다 — 자세한 표는 그 문서의 `### ✅ E4 판정 통과` 절.

| 무엇 | 값 |
|---|---|
| `cron_hb:expired-voucher-refund` | `18:00:34Z`(10-02 03:00:34 KST) · `ok:true` · `rw 10` |
| 이용권 1 `UR-UR66-YDAZ` | `refund_status='refunded'` |
| 딜 입금 | `point_transactions` id=33 · user 3 · **+1,800** |
| 알림 | `notifications` id=1 · `type='refund'` |
| 이중환불 | 전수 **1건**(=0건 중복) |

⚠️ **하트비트 `ok:true` 는 판정이 아니다** — 이 사고가 정확히 "초록 하트비트 + 환불 0" 이었다.

🔴 **같은 판정에서 나온 새 결함**: `orders.refunded_amount` 가 여전히 **0** 이라 그 주문을 또 환불할 수
있다(1,800 → 3,600). 어드민·셀러·주문 세 자리에서 누를 수 있다. 등급 C · 코드 미변경 ·
결재 `docs/decisions/archive/2026-10-02-expired-refund-not-booked.md`.

### 🔴 2026-10-01 — **판정 도구가 수수료를 0원으로 읽고 있었다** (대표 *"모두 진행해줘"*)

2026-09-15 에 *"게이트 판정은 주문번호 하나로 한다"* 며 만든 판정 패널에 **라이브 유일 주문**
(`GB-3-1789611467065`)을 넣어 봤다. 응답이 `budget.platform_fee_krw: 0` 이었다.
그런데 원장에는 분명히 있었다 — `ledger_entries` id=3 · `fee_amount=50` · `fee_account='platform:commission'`.

**두 군데가 어긋나 있었고, 각각만으로도 늘 0 이 된다.**

| | 틀린 것 | 실제 |
|---|---|---|
| ① | `credit_account = 'platform:revenue'` 로 걸렀다 | 수수료는 `fee_amount` 에 붙고 목적지는 `fee_account` 가 말한다. 매장이 있는 주문의 크레딧은 **`seller:N`** 이다 |
| ② | 참조 키를 `order:N` 만 물었다 | 쇼핑은 `order:N`, **공구·이용권은 주문번호 그대로** ⇒ 지금 라이브 트래픽 **전부**를 놓쳤다 |

**왜 치명적인가** — 수수료가 0 이면 예산도 0 이고, S1 의 합격선(`Σ적립 ≤ 예산`)이
**양쪽으로 다 틀린다**: 적립이 0 이면 `0 ≤ 0` 으로 늘 통과, 적립이 1원만 있어도 늘 초과.
즉 아비터가 멀쩡히 일해도 *"게이트가 작동하지 않는다"* 고 읽게 된다.
**S1 을 켜기 전에 이게 먼저 고쳐져야 했다**(2026-09-07 결재 Q4-2 가 "켠다"로 확정한 그 게이트).

**라이브 D1 대조(읽기 전용)**: 종전 쿼리 `fee=0` · 수정 쿼리 `fee=50` ⇒ 예산 `50 − round(1000×2.75%) = 22원`.

🩸 **그 쿼리를 보던 시험은 통과하고 있었다.** `SUM(fee_amount)` 가 **있는지**만 봤고
*어떤 행에* 더하는지는 안 봤다. ⇒ `promo-ledger-fee-real-rows-2026-10-01.test.ts` 가
**라이브와 같은 스키마·같은 행 모양**을 실제 sqlite 에 넣고 **라우트가 쓰는 그 SQL 문자열**
(`order-platform-fee.ts` SSOT)을 돌려 금액을 센다. 주입 5건 전부 빨간불 확인.
🧭 **교훈: "쿼리가 있는가" 는 "쿼리가 맞는가" 를 전혀 말해 주지 않는다.**

⚠️ **같은 클래스를 다른 게이트에서도 찾아봤고 없었다**: S2 `order:{id}:promo`(✅ `owner-promo.ts` 와 일치) ·
S3 `order:N`(✅ `order-ledger-credit.ts` 와 일치) · S5 `voucher:{id}` · S6·S8 은 `order_id` 컬럼.

## S-QTYCAP · 1인당 구매 상한 (2026-09-14)

- [ ] 한도 미설정 상품에서 `POST /api/group-buy/:id/join` 에 `quantity: 50` → **400 `PER_PERSON_LIMIT`**
      (종전엔 100까지 통과했다. 화면은 원래 10에서 막혀 이 경로로만 재현된다)
- [ ] 상세 응답에 `qty_cap` 이 실리는지 — `curl .../api/group-buy/products/2888 | grep qty_cap`
- [ ] 어드민에서 `platform_settings.voucher_max_per_person_default` 를 3 으로 두면 스테퍼가 3에서 멈추는지
      (캐시 TTL 120초 뒤 반영)
- [ ] 셀러가 상품별 값을 5 로 두면 플랫폼 기본보다 그것이 이기는지

## S-CART — 이용권 장바구니 결제 (2026-09-15)

🔑 **스위치가 둘이다. 켤 때 반드시 같이 켠다** (2026-09-15 라이브에서 어긋난 적 있음):

| | 스위치 | 무엇 | 켜는 법 |
|---|---|---|---|
| ① | `platform_settings.voucher_cart_enabled = 'true'` | **서버 게이트 = 보안 경계** | 어드민(배포 불필요) |
| ② | `src/shared/feature-flags.ts` `VOUCHER_CART_UI_ENABLED = true` | 화면의 '담기' 진입점 | 코드 + 배포 |

🟢 **현재 상태(2026-09-15 19:0x KST)**: ① **ON** · ② **OFF**. 즉 API 는 열렸고 화면 진입점은 없다 —
이 조합이라야 위 15항목을 실제로 돌려 볼 수 있으면서 일반 사용자에겐 아무 변화가 없다.

⚠️ **①만 켜면** 아무도 담을 수 없다(버튼이 없다). **②만 켜면** 담기는 되는데 결제가 403 이라
**막다른 길**이 된다 — 담은 것이 `cart_items` 에 남고 "장바구니 결제는 아직 준비 중입니다" 만 본다.
실제로 그 상태로 배포된 적이 있고(2026-09-15), 그래서 ②를 신설해 기본 OFF 로 막았다.
**아래를 통과하기 전에는 둘 다 켜지 않는다.**

설계: `docs/design/voucher-cart-2026-09.md` · 가드: `src/tests/unit/voucher-cart-checkout-2026-09-15.test.ts`
· 짝 가드: `src/tests/unit/voucher-cart-gate-pairing-2026-09-15.test.ts`

레포가 못 재는 것만 적는다(D1·Toss 가 필요하다).

| # | 확인 | 통과 기준 |
|---|---|---|
| S-CART-1 | 게이트 OFF 상태로 `/api/group-buy/cart/init` 호출 | 403 `CART_CHECKOUT_DISABLED` — 단일 구매는 종전대로 동작 |
| S-CART-2 | 게이트 ON → **서로 다른 매장** 이용권 2종 담아 카드 결제 1회 | 이용권이 **전부** 발급 · `orders` 1행 (`seller_id` null) · `order_items` 2행 |
| S-CART-3 | 같은 결제의 정산 기록 | `donations` 가 **셀러별 2행** · `ledger_entries(group_buy_join)` 도 셀러별 2건 · 수수료 합이 총액×요율 |
| S-CART-4 | 그 주문 전액 환불 | 이용권 전부 `refunded` · 두 매장 정산이 **각각** 회수(`voucher-settlement-clawback`) · `refunded_amount` 일치 |
| S-CART-5 | 복귀 URL 의 `orderId` 를 **다른 사람 주문번호**로 바꿔 확정 시도 | 400 `INTENT_NOT_FOUND` (주인만 읽는다) |
| S-CART-6 | 1인당 한도가 걸린 상품을 한도 초과 수량으로 담아 결제 시작 | init 이 400 `PER_PERSON_LIMIT` — **결제창이 안 열린다** |
| S-CART-7 | init 후 다른 탭에서 한도를 채우고 확정 | 승인 전 400 — 카드 청구 0(토스 자동 만료) |
| S-CART-8 | 재고 1개인 상품 2장 담아 결제 | `OUT_OF_STOCK` 409 + **자동 환불** · 다른 줄 재고 원복 확인 |
| S-CART-9 | 부분결제(딜) 켜고 딜+카드로 장바구니 결제 | `orders.deal_used` 기록 · 환불 시 딜 복원 |
| S-CART-10 | 같은 `paymentKey` 로 확정 재시도(새로고침) | `idempotent: true` · 이용권 **재발급 0** |
| S-CART-11 | 가상계좌로 시도 | 발급 0 + 자동 취소(웹훅에 공구 발급이 없다) |
| S-CART-12 | 한 매장 1종만 담아 결제 | 완료 화면이 **기존 티켓**(`PaymentCompleteTicket`) — 묶음 화면이 아니다 |
| S-CART-13 | 🏷️ **교환권(`deal_only=1`) 을 카드 레일에 직접 밀어 넣기** — 화면을 거치지 않고 `POST /api/group-buy/cart/init` 에 그 상품 id 를 보낸다 | 400 `DEAL_ONLY_NOT_SUPPORTED` — **원화로 청구되지 않는다** |
| S-CART-14 | 교환권 + 이용권을 함께 골라 `/cart` 에서 주문 시도 | 주문 버튼이 **비활성**이고 이유가 화면에 있다 · 총액이 두 줄(`N원` / `N딜`)로 갈려 있다 |
| S-CART-15 | 교환권만 골라 주문 | 종전 `/checkout` **딜 모드** 로 간다(토스 옵션 없음) · 결제예정금액이 `N딜` |
| S-CART-16 | (2026-11-11) 홈 `/?ref=<유저id>` 로 들어와 장바구니 카드 결제 | 그 주문에 소개자가 붙는다(확정이 헤더·쿠키도 읽음) · `order_touch.bucket='influencer'` |

## 💸 S-BROKER — 중개사 몫 유어딜 직접 송금 (2026-09-19)

**S-BROKER** — 결재 `docs/decisions/archive/2026-09-16-broker-payout-model.md` 안 1(대표 *"일단 알겠어. 그렇게 하자."*).
게이트 `platform_settings.broker_share_enabled`(기본 `false`) · 적립 SSOT `src/worker/utils/broker-share.ts` ·
호출 2곳(`group-buy.routes` `/join`·`confirm-toss`) · 화면 `/admin/platform-settings` ⑩. **켜는 것은 대표 판단.**

| ID | 시나리오 | 통과 기준 |
|---|---|---|
| S-BROKER-1 | 중개 매장(등록 시 중개사 몫 10%) 이용권 **카드** 결제 1건(10,000원) | `influencer_attributions` 에 `source='broker_share'` **1행**(1,000원, influencer_id=중개사 user id) · `influencer_balances.pending_amount` +1,000 · 원장 `broker_share` debit=`seller:{id}` credit=`influencer:{uid}` |
| S-BROKER-2 | 같은 매장 이용권 **딜** 결제 1건 | 위와 동일하게 1행 — 결제수단에 따라 몫이 갈리지 않는다 |
| S-BROKER-3 | S-BROKER-1 주문 환불 | 그 행 `clawed_back`, 잔액 원복(`voucher-clawback` 이 order_id 로 전 행을 되돌린다) |
| S-BROKER-4 | 같은 매장에 인플루언서 딜(코드 5%)로 팔린 주문 1건 | 인플루언서 5% 행 + 중개사 10% 행 **둘 다**, 매장 정산액 = 총액 − 유어딜 5% − 5% − 10% |
| S-BROKER-5 | 게이트 OFF 복귀 후 결제 1건 | `broker_share` 행 0 — 종전과 동일 |

상태: ⬜ 미검증 (2026-09-19 배선). 통과 전 프로덕션 ON 금지.

## 🤝 S-AGENCYSHARE — 에이전시 몫 유어딜 지급 (2026-11-01)

**S-AGENCYSHARE** — 결재 `docs/decisions/2026-10-11-agency-model-email-only.md` 3단계(대표 *"4번 승인도 해줄게"* +
2026-11-01 "지금 만들고 꺼 두기"). 게이트 `platform_settings.agency_share_payout_enabled`(기본 `false`) ·
SSOT `src/worker/utils/agency-share-payout.ts` · 적립은 `creditBrokerShare` 안에서 먼저(호출 2곳 무수정) ·
회수 `voucher-clawback.ts` · 화면 API `/api/agency-console/payouts` · 어드민 `/api/admin/agency-payouts`. **켜는 것은 대표 판단.**

| ID | 시나리오 | 통과 기준 |
|---|---|---|
| S-AGENCYSHARE-1 | 에이전시가 맡은 이용권(몫 10%) **카드** 결제 1건(10,000원) | `agency_share_credits` **1행**(1,000원) · 원장 `agency_share` debit=`seller:{id}` credit=`agency:{id}` |
| S-AGENCYSHARE-2 | 옛 중개 매장을 이전한 뒤 결제 1건(broker_share_enabled 도 ON) | 에이전시 행 1개 · `broker_share` 행 **0**(매장 몫을 두 번 떼지 않는다) |
| S-AGENCYSHARE-3 | S-AGENCYSHARE-1 주문 환불 | 그 행 `clawed_back`·amount 0 · 원장 `agency_share_reversal` 1건(같은 금액, 반대 방향) |
| ~~S-AGENCYSHARE-4~~ | ~~그 에이전시 직원의 소개 링크로 결제 → 소개비 0 (규칙 1)~~ | **2026-11-11 폐기** — 규칙 1 삭제(대표 확정). 수수료·소개비 따로, 합계 상한은 S-AGENCYDEAL |
| S-AGENCYSHARE-5 | 성숙 뒤 지급 신청 → 어드민 지급 처리 (사업자 1 · 개인 1) | 사업자 = 공제 0(`tax_invoice`) · 개인 = 3.3% 공제(`withholding_3_3`) · 행 `paid` |
| S-AGENCYSHARE-6 | 게이트 OFF 복귀 후 결제 1건 | `agency_share_credits` 행 0 — 종전과 동일 |

상태: ⬜ 미검증 (2026-11-01 배선). 통과 전 프로덕션 ON 금지.

## 🤝💰 S-AGENCYDEAL — 에이전시 인플루언서 소개비(총 마케팅 비용 상한 안) (2026-11-11)

**S-AGENCYDEAL** — 결재 `docs/decisions/archive/2026-11-11-agency-share-auto-split.md` ⑤(대표 *"응 그걸로 확정하고 진행해줘"* → *"계속 진행해"*).
게이트 `platform_settings.agency_influencer_deals_enabled`(기본 없음=꺼짐) · SSOT `src/features/agency-console/api/agency-influencer-deals.ts`
(`agencyDealPctForSale` — 두 결제 경로 `group-buy.routes.ts`·`helpers.ts` 가 가게 단위 계약보다 먼저 본다) ·
에이전시 API `/api/agency-console/stores/:id/influencer-deals` · 사장님 API `/api/seller/agency-link/deals`. **켜는 것은 대표 판단.**

| ID | 시나리오 | 통과 기준 |
|---|---|---|
| S-AGENCYDEAL-1 | 수수료 3% · 상한 15% 매장에서 에이전시가 인플루언서 A 에게 12% → A 링크로 **에이전시 이용권** 10,000원 카드 결제 | 바로 `active` · `influencer_attributions` 1행 1,200원 |
| S-AGENCYDEAL-2 | 같은 A 링크로 **사장님 이용권** 결제 | 에이전시 계약 미적용(가게 단위 계약이 없으면 소개비 0) |
| S-AGENCYDEAL-3 | 에이전시가 B 에게 13%(상한 초과) | `pending_owner` · 사장님 앱 알림 · B 링크 결제 소개비 0 → 사장님 승인 후 결제 1,300원 |
| S-AGENCYDEAL-4 | 사장님이 상한 10% 로 낮춘 뒤 A 링크 결제 | 700원(상한 − 수수료 = 7%) |
| S-AGENCYDEAL-5 | 에이전시 직원 본인 유어샵 링크로 결제(수수료 게이트 ON 이면) | 에이전시 수수료 + 소개비 **둘 다**(옛 규칙 1 폐기) |
| S-AGENCYDEAL-6 | S-AGENCYDEAL-1 주문 환불 | 그 소개비 회수(종전 인플 회수 경로) |
| S-AGENCYDEAL-7 | 게이트 OFF 복귀 후 A 링크 결제 | 종전 동작(가게 단위 계약만) |

상태: ⬜ 미검증 (2026-11-11 배선). 통과 전 프로덕션 ON 금지.

## 💸 S-TOSSPAYOUT — 토스 지급대행으로 매장 정산 송금 (2026-11-03)

**S-TOSSPAYOUT** — 결재 `docs/decisions/2026-11-03-settlement-structure.md`(대표 *"1번 일단 해주고"* — 12-17 개정 전금법 대응).
게이트 `platform_settings.toss_payouts_enabled`(기본 없음=꺼짐) + 시크릿 `TOSS_PAYOUT_SECRET_KEY`·`TOSS_PAYOUT_SECURITY_KEY`(결제 키와 별개) ·
SSOT `src/worker/utils/toss-payouts.ts` · 어드민 `POST /api/admin/payouts/:id/toss` · 웹훅 `POST /api/webhooks/toss-payouts`(토스 개발자센터에 등록).
**선행**: 대표가 토스 지급대행 계약(상점관리자 > 서비스 추가 신청). **켜는 것은 대표 판단.** ⚠️ 2026-11-25 대표 확인 — 지급대행은 **의무가 아니다**. 지금은 은행 이체로 운영하고, 나중에 도입할 때 이 체크리스트를 쓴다.

| ID | 시나리오 | 통과 기준 |
|---|---|---|
| S-TOSSPAYOUT-1 | 테스트 키로 법인 매장 1곳 셀러 등록(테스트 환경은 법인만 가능) | `seller_meta.toss_payout_seller_id` 저장 · 토스 응답 복호화 성공(JWE) |
| S-TOSSPAYOUT-2 | 승인된 매장 정산 1건 → [토스로 보내기] | `toss_payout_requests` 1행(REQUESTED) · `payouts.status` 는 **아직 approved** |
| S-TOSSPAYOUT-3 | 같은 건을 두 번 누름(동시 2탭) | 두 번째는 "이미 토스에 요청한 건" · 토스 요청 1건 |
| S-TOSSPAYOUT-4 | 토스 `payout.changed`(COMPLETED) 웹훅 수신 | 토스에 다시 물어 확인 → `payouts.status='sent'` · `transaction_id='toss:{id}'` |
| S-TOSSPAYOUT-5 | 가짜 웹훅(우리가 요청 안 한 id) | 무시 · 장부 변화 0 |
| S-TOSSPAYOUT-6 | 잔액 부족으로 실패 | 요청 행 FAILED · `payouts` approved 그대로 · 다시 보내기 = attempt 2 |
| S-TOSSPAYOUT-7 | 인플루언서·에이전시 정산 건으로 시도 | 거부(매장 정산만 — 커미션은 은행 이체) |
| S-TOSSPAYOUT-8 | 게이트 OFF 복귀 | 세 경로 모두 "꺼져 있다" · 은행 이체 파일 흐름 종전과 동일 |

상태: ⬜ 미검증 (2026-11-03 배선). 통과 전 프로덕션 ON 금지. ⚠️ 라이브에서 지급 요청을 테스트하면 수수료가 붙는다(토스 문서).

## 🏷️ S-BRANDX — 가맹점 간 이용권 사용 + 쓴 지점 정산 (2026-10-18)

**S-BRANDX** — 결재 `docs/decisions/2026-10-18-franchise-cross-owner-redeem.md`(대표 "결재해줄게" + ①②③ 권장안).
게이트 `platform_settings.brand_cross_owner_redeem_enabled`(기본 `false`) · 판정·기록 SSOT `src/worker/utils/brand-cross-owner.ts` ·
사용 경로 3곳(카운터 `group-buy-voucher.routes /:code/use` · 사장님 스캔 `voucher-seller-redeem.ts` · 손님 셀프 `group-buy-public.routes /vouchers/:code/self-redeem`) · 정산 2레일(원장 `settlementMerchantFor` · 주간 `auto-settlement.ts`).
✅ **손님 셀프 사용도 같은 규칙으로 받는다**(2026-10-18 후속 — 잠금 파일 `group-buy-public.routes` 가 이용권 id 를 넘기고, 사용 확정 직후 받은 지점을 기록한다).
**켜는 것은 대표 판단.** 준비: 주인이 다른 두 지점 A(판 지점)·B(받는 지점)를 한 브랜드로 묶고, B 주인이 "다른 점주 이용권 받기"를 켠다.

| ID | 시나리오 | 통과 기준 |
|---|---|---|
| S-BRANDX-1 | A 이용권(브랜드 전 지점 켬) 카드 결제 1건 → B 카운터에서 B 확인코드로 사용 | 사용 성공 · `voucher_redeem_stores` 1행(store=B, sold=A, cross_owner=1) |
| S-BRANDX-2 | 위 사용 직후 원장 | `voucher_used` 의 `merchant:{B}` credit 1회 · `merchant:{A}` 0 · 수수료율 = B 채널(직접 10% / 중개 5%) |
| S-BRANDX-3 | 소개 링크(소개비 약정)로 산 A 이용권을 B 에서 사용 | **거절**(403/400) — 같은 주인 지점에서만 쓸 수 있다 |
| S-BRANDX-4 | B 주인이 받기를 끈 뒤 같은 시도 | 거절 |
| S-BRANDX-5 | 게이트 OFF 복귀 후 B 에서 시도 | 거절 — 1·2단계와 동일(같은 주인 지점만). 이미 쓴 S-BRANDX-1 의 정산은 B 그대로 |
| S-BRANDX-6 | A 이용권을 손님이 **셀프 사용**(B 매장에서 B 확인코드 입력) | 사용 성공 · `voucher_redeem_stores` 1행(store=B, cross_owner=1) · 다음 주간 정산이 B 로 묶는다 |
| S-BRANDX-7 | 소개비 붙은 A 이용권을 셀프로 B 코드 입력 | **거절**(403 `STORE_CODE_REQUIRED`) |

상태: ⬜ 미검증 (2026-10-18 배선). 통과 전 프로덕션 ON 금지.

## 🔒 S-USEGATE — 소개 커미션 사용 확인 게이트 (2026-09-16)

**S-USEGATE** — 대표 확정 *"모든게 다 이용권을 쓰고 나서 정산 할 때 정산되는거고"* (2026-09-16).

게이트: `platform_settings.payout_requires_voucher_use` (기본 OFF) · 천장: `payout_unused_max_wait_days`(기본 180).
**OFF 인 동안은 종전과 byte-동일**이라 배포만으로는 아무것도 안 바뀐다 — 켜는 것이 등급 C 다.

| # | 확인 | 통과 기준 |
|---|---|---|
| S-USEGATE-1 | 게이트 OFF 로 `influencer-payout` cron 실행 | 종전대로 환불창(T+7)만 보고 성숙 — 회귀 0 |
| S-USEGATE-2 | 게이트 ON + 이용권 **미사용** 상태로 T+7 경과 후 cron | `influencer_attributions` 가 `pending` 유지 · 송금 대기에 **안 뜬다** |
| S-USEGATE-3 | 같은 건을 매장에서 **1장 사용** 처리 후 cron | 즉시 `available` 로 성숙 · 금액이 종전과 동일 |
| S-USEGATE-4 | qty 3 중 1장만 사용한 주문 | 성숙된다 — 전량 소진을 기다리지 않는다(정상 소비자를 막지 않는지) |
| S-USEGATE-5 | 이용권이 아닌 주문(쇼핑·교환권)의 소개 적립 | 게이트와 무관하게 성숙 — 영영 갇히지 않는지 |
| S-USEGATE-6 | 만료일이 지났지만 `auto-settlement` 가 아직 안 돈 건 | `pending` 유지 → cron 이 돌면 고객 100% 환불 + `clawback` 으로 **회수**(성숙 후 회수가 아니라) |
| S-USEGATE-7 | `voucher_expiry` 미설정(무기한) 이용권, 발급 후 천장일 경과 | 성숙 — 무기한 이용권의 소개비가 영구히 갇히지 않는지 |
| S-USEGATE-8 | `/influencer/settlement` 화면 | 게이트 ON 이면 보류 라벨이 **"사용 확인 대기"** · OFF 면 "환불기간 (대기)" |

## **S-OCR** — 서류 OCR 자동 승인 (2026-09-16)

게이트 `platform_settings.ocr_auto_verify_enabled`(기본 `false`). 결재
`docs/decisions/archive/2026-09-16-ocr-license-automation.md`.

⚠️ **게이트를 켜기 전에 S-OCR-1~3 을 먼저 통과해야 한다.** 이 축의 오판은
정상 사장님을 쫓아내거나(반려) 위조를 통과시키는(승인) 양방향 피해를 낸다.
⚠️ **Pages 바인딩은 배포 후에야 붙는다** — 배포 전 호출의 `AI_UNAVAILABLE` 은 정상이다.
🩸 **2026-09-20 실측 — 첫 라이브 호출이 Workers AI `5016` 으로 죽었다**: *"Prior to using this model, you must submit
the prompt 'agree'"*. Llama 3.2 비전은 계정 단위 **1회 라이선스 동의**가 선행이다. 09-16 부터 아무도 실제로 부르지 않아
`AI_UNAVAILABLE` 이 아닌 이 실패를 아무도 못 봤다(응답에 message 가 없어 `unreadable` 로만 보였다 — #1506 이 동봉).
동의는 대표가 `POST /api/admin/ai/agree-ocr-model` 로 1회. 그 전까지 S-OCR-1~3 은 전부 `unreadable`(모델 미가동)이다.
✅ **2026-09-21 동의 완료**(대표 "동의해" → 세션이 호출). 응답이 `5016: Thank you for agreeing to this model's terms.` 로
**에러 형태**로 온다 — 실패가 아니다(그 직후 OCR 이 실제로 읽었다). 같은 날 합성 등록증 3종으로 아래 표를 실측했다.
🩸 **완전 일치 서류 5회 호출에 `match` 0회** — 원인 셋, 둘은 우리 결함이라 고쳤다: ① 빈 응답 2/5(예외도 산문도 아닌
빈 문자열) → `ocr-license.ts` 빈 응답 1회 재시도 ② 모델이 `가리내10길` 을 `가리내 10길` 로 띄어 써서 파서가 도로명을
`10길` 로 잘라 `near` → `korean-address.ts` 한글 조각 뒤 `N길|N로` 붙이기 ③ 모델이 `클로드` 를 `글로드` 로 한 글자
틀리게 읽음(1/5) → `compareBizName` 은 의도적으로 오타를 안 봐주므로 `review`(사람 확인). ③은 결함이 아니라 설계이고,
편집거리 1 허용은 **자동 승인 문턱을 낮추는 결정**이라 대표 판단(안 하면 그 서류는 사람 큐에 남을 뿐 — 해는 없다).
④ 모델이 등록번호 칸에 개업일을 넣은 적 2/5(fill 0.75 로만 떨어짐, 판정 무영향).
✅ **①② 배포(#1508) 뒤 재호출 4회(64KB 사진)**: `match`·JSON없음(산문 "정보 없음")·`match`·빈응답(2회 시도) — **`match` 2/4**
(수리 전 0/5). 남은 실패 둘은 모델 쪽(산문 거절·빈 응답)이고 #1509 가 산문도 재시도 대상에 넣는다. 사진 크기 신호:
114KB(2.5×) 7회 중 읽음 3 · 64KB 7회 중 읽음 5 — **큰 사진이 더 자주 빈다**(표본 작음, 실사진에서 재확인).


| # | 무엇 | 통과 기준 |
|---|---|---|
| S-OCR-1 | 실제 사업자등록증 사진 5장으로 `POST /api/admin/sellers/:id/business-registration/ocr` | `extracted.fill` 평균 0.75 이상 · 상호·주소가 사람 눈과 일치 — ⏳ **대표 실사진 필요**. 절차: 사장님 계정으로 `/seller/business-info` 서류 탭에 등록증 사진 업로드(폰 사진 그대로 — 2400px·2MB 로 자동 압축) → `/admin/business-verification` 에서 그 매장의 **[사업자등록증] 버튼** → 배지(일치/확인 필요/불일치/못 읽음)·읽힘 %·상호/소재지 줄·**모델 이유**(못 읽었을 때)·`모델 원문 보기`. 한 장당 2회까지 눌러 본다(빈 응답은 서버가 이미 1회 재시도). 5장 중 `읽힘 75%+` 가 4장 이상이고 상호·소재지가 눈과 같으면 통과 |
| S-OCR-2 | 서류 소재지 ≠ 등록 매장(다른 구)인 건 | `verdict='mismatch'` · 화면이 어느 지역끼리 다른지 말한다 — ✅ 2026-09-21 매장 16(부산 해운대구 서류 ↔ 전주 덕진구 매장): `mismatch` · "다른 지역입니다 (해운대구 ↔ 덕진구)" |
| S-OCR-3 | 흐린 사진 / 잘린 사진 | `verdict='unreadable'` — **절대 `mismatch` 아님**(자동 반려의 씨앗) — ✅ 2026-09-21 매장 17(blur 5px): `unreadable` · nameCheck/addressCheck `unknown` |
| S-OCR-4 | 게이트 OFF 상태에서 완전 일치 건 | `sellers.business_registration_status` **불변** · 응답 `autoVerified=false` — ✅ 2026-09-21 매장 15 OCR 5회 뒤 `business_registration_status='pending'` 그대로(어드민 라우트는 상태를 쓰지 않는다 — `note: 자동 승인·반려는 하지 않습니다`). ✅ 배포 뒤 `match` 2/4 확인(상태는 계속 `pending`) |
| S-OCR-5 | 게이트 ON 후 완전 일치 건 | `verified` 로 1회 전이 · 어드민 audit 에 남는다 |
| S-OCR-6 | 인허가 원장에 없는 정상 매장 | `ledgerNote` 가 "이상 신호가 아닙니다" 라고 분명히 말한다(원장 커버리지 1% 미만) |
| S-OCR-7 | 🍽️ 셀러 대시보드 → 서류 탭에서 **영업신고증** 사진 업로드 | `seller_meta.food_permit_url` 에 `/api/media/...` 저장 · 새로고침해도 남아 있다 |
| S-OCR-8 | 🍽️ `?kind=business_license` 로 OCR 호출 | 응답 `kind='business_license'` · **영업신고증** 이미지를 읽는다(등록증이 아니라) |
| S-OCR-9 | 📄 **8MB 폰 사진**을 등록증·영업신고증 양쪽에 업로드 | 둘 다 성공(압축 후 ≤2MB) — 거절 문구가 뜨지 않는다 |
| S-OCR-10 | 🔒 운영자(중개사) 토큰으로 `GET /api/seller/business-info` | `food_permit_url` 이 `null` · `POST /api/seller/food-permit` 는 403 |

---

## S13 — 결제 화면에서 딜 사용액 조절 (2026-09-19, 대표 확정 "C안")

`TossWidgetPayPage.tsx` 는 **Toss V2 감사 잠금 파일**이고, 이 변경으로 `setAmount` 호출이
1 → 2 가 됐다(초기화 + 딜 조절). **SDK 의 실제 재호출 동작은 유닛으로 못 잰다** — 여기서만 판정된다.

전제: `platform_settings.voucher_partial_deal_enabled = true`, 딜 잔액이 있는 계정.
⚠️ 그 게이트를 켜기 전에 **S12**(`influencer_deal_bonus_pct = 0`)가 선행이다.

| # | 무엇 | 통과 기준 |
|---|---|---|
| S13-1 | 이용권 결제 진입 → 딜 카드에서 **전액 사용** | 카드 청구액이 즉시 줄고, 큰 숫자·CTA·토스 위젯이 **같은 금액**을 말한다 |
| S13-2 | 딜을 **0 으로** 되돌리기 | 청구액이 상품 총액으로 복귀 · '딜 사용' 줄이 사라진다 |
| S13-3 | 딜을 조절한 채 **실제 카드 승인**까지 | 승인 금액 = 화면의 카드 결제액 · 주문 생성 · 이용권 발급 |
| S13-4 | 승인 후 원장 | `orders.total_amount` = **상품 총액**(딜 차감 전) · `orders.deal_used` = 쓴 딜 · 잔액이 그만큼 줄었다 |
| S13-5 | 딜을 **상한까지** 올리기 | 카드 청구액이 **100원 밑으로 안 내려간다**(전부-딜은 상세의 딜 결제 버튼이 담당) |
| S13-6 | 🔒 URL `dealMax` 를 크게 위조한 뒤 승인 시도 | 잔액을 넘으면 **서버가 거절**(`INSUFFICIENT_DEAL`) — 카드만 긁히고 이용권이 나가는 일이 없다 |
| S13-7 | 게이트 **OFF** 상태로 진입 | 딜 카드가 **아예 안 뜬다** · 결제가 종전과 동일하게 진행된다 |
| S13-8 | 환불 | `orders.deal_used` 만큼 딜이 **되돌아온다**(`refundOrderFully` 대칭) |

⚠️ **S13-3 이 이 변경의 핵심 판정이다** — 화면이 말한 금액과 토스가 승인한 금액이 갈리면
사용자는 결제가 끝난 뒤에야 안다. 유닛은 "호출이 두 곳이고 가드가 있다"까지만 본다.

## 📮 S-OWNERNOTICE — 사장님 "매장이 등록되었습니다" 알림톡 (2026-09-21)

**S-OWNERNOTICE** — 대표 확정 *"매장 사장님의 전화번호. 010으로 말이야. 되면 보내주는걸로"* ·
*"알림톡은 셀러대시보드 링크를 주는게 맞지 않을까?"* (2026-09-21).

발송 조건이 **둘 다** 필요하다 — `ALIGO_TPL_STORE_NOTICE`(카카오 검수 통과한 템플릿 코드)와
게이트 `platform_settings.store_owner_notice_enabled`(기본 `false`). 하나만 있으면 어드민 버튼이
비활성이고 이유가 화면에 뜬다. **자동 발송은 없다 — 어드민이 누를 때만 나간다.**
큐 SSOT `src/worker/utils/store-owner-notice.ts` · 화면 `/admin/store-owner` ·
설정 `/admin/platform-settings`.

| # | 무엇 | 통과 기준 |
|---|---|---|
| S-OWNERNOTICE-1 | 매장 승인 1건(사장님 번호가 **010**) | `store_owner_notices` 에 `queued` **1행** — 승인 순간엔 아무것도 안 나간다 |
| S-OWNERNOTICE-2 | 같은 매장을 다시 승인 | 행이 **안 늘어난다**(부분 UNIQUE 인덱스가 1회로 고정) |
| S-OWNERNOTICE-3 | 번호가 02·070·빈값인 매장 승인 | 행 **0** · 어드민 큐에 "직접 통화" 로 뜬다 — 알림톡은 010 에만 간다 |
| S-OWNERNOTICE-4 | 게이트 OFF 또는 템플릿 코드 없음에서 발송 시도 | 버튼 **비활성** · API 도 거절 — 아무것도 안 나간다 |
| S-OWNERNOTICE-5 | 둘 다 갖춘 뒤 **1건만** 발송 | 사장님 폰에 실제 수신 · 행이 `sent` · 버튼 2개(**내 매장 관리하기** / **내가 등록한 게 아니에요**)가 보인다 |
| S-OWNERNOTICE-6 | 🔗 사장님 폰에서 **내 매장 관리하기** 탭 | `/seller/waiting` 이 그 세션에서 셀러 토큰을 받아 `/seller` 로 들어간다(이메일·비번 안 묻는다) |
| S-OWNERNOTICE-7 | 로그인 안 된 폰에서 같은 버튼 | `/seller/login` 으로 간다 — 막히지만 **왜 왔는지 알 수 없다**(알려진 갭, 여기서 실제 체감을 판정) |
| S-OWNERNOTICE-8 | 🔒 발송 도중 같은 행을 두 번 긁기 | 실제 전송은 **1회**(CAS 선점) · 실패해도 `queued` 로 안 돌아간다(무한 재발송 없음) |

⚠️ **S-OWNERNOTICE-5 가 핵심이다** — 문구·버튼은 카카오 검수를 통과한 템플릿이 정하므로
코드가 무엇을 보내든 실제로 도착한 화면이 진실이다. 유닛은 "버튼 2개를 이 순서로 넘긴다"까지만 본다.

상태: ⬜ 미검증 (2026-09-21 배선, 템플릿 검수 대기). 통과 전 프로덕션 ON 금지.

## 💸 S-MYSELL — 마이 안 판매 도구 (환불 · 출금) (2026-09-25)

대표 확정 *"등록, 환불, 분석, 출금도 마이에서 돼야해"*(설계 §19). 사장님이 **셀러 대시보드에
안 들어가고** 마이에서 환불·출금을 한다. 둘 다 **머니 경로**라 유닛으로는 끝이 안 난다 —
유닛은 "가드가 있고 이 API 를 부른다"까지만 본다.

⚠️ **이 표의 핵심은 S-MYSELL-3·7 이다** — 화면이 말한 가게·계좌와 실제로 움직인 돈이
갈리면 사장님은 **송금이 안 된 뒤에야** 안다(어드민 지급 행이 조용히 비어 있다).

| # | 무엇 | 통과 기준 |
|---|---|---|
| S-MYSELL-1 | 가게 **둘 이상**인 계정으로 마이 진입 → A 선택 | 오늘 카드·주문 목록이 **A 것**만 · 도구 넷이 보인다 |
| S-MYSELL-2 | 🔴 A 를 띄워 둔 채 **다른 탭에서** B 로 전환 → 마이에서 [환불] 탭 | 좌석 불일치를 잡고 **요청을 안 보낸다** · 다시 맞춘 뒤 열린다(남의 주문이 뜨지 않는다) |
| S-MYSELL-3 | 환불 1건 **실제 실행**(소액 주문) | 결제가 **실제로 취소**되고 손님에게 환불 · 주문 상태·커미션 역전이 대시보드 환불과 **같다** |
| S-MYSELL-4 | 환불 후보 목록 | 결제가 캡처된 주문(`PAID/DONE/PREPARING/SHIPPING/DELIVERED`)만 · 이미 취소·환불된 건 **안 뜬다** |
| S-MYSELL-5 | 🔒 환불 시트에서 같은 주문 두 번 탭 | 실제 환불은 **1회**(서버 멱등) · 두 번째는 사람 말로 거절된다 |
| S-MYSELL-6 | 출금 시트 열기(사업자 미검증 매장) | 금액 입력이 **안 뜨고** "사업자등록증 확인 후" 안내 — 400/412 를 본 뒤 알게 되지 않는다 |
| S-MYSELL-7 | 🏦 **계좌 표시** — 출금 시트를 연다 | 매장에 등록된 **그 계좌**의 은행·뒤 4자리·예금주가 뜬다(직전에 보던 다른 가게 계좌가 아니다) |
| S-MYSELL-8 | 🏦 계좌 **미등록** 매장에서 출금 시도 | 신청 버튼이 **안 눌린다** · 어디서 등록하는지 알려준다(빈 지급 행이 안 생긴다) |
| S-MYSELL-9 | 🔴 출금 **1건 실제 신청**(최소 10,000딜) | 잔액이 그만큼 줄고 · `settlements` 새 행의 **bank_name/account_number/account_holder 가 채워져 있다** · 어드민 지급 센터에 그대로 보인다 |
| S-MYSELL-10 | S-MYSELL-9 직후 어드민에서 **실제 송금 처리** | 그 계좌로 입금된다 — 원천징수 차감 후 `net_amount` 와 일치 |
| S-MYSELL-11 | 🔒 잔액보다 큰 금액 · 10,000 미만 | 각각 이유가 다른 문장으로 뜬다("출금 실패" 한 마디 금지) |
| S-MYSELL-12 | 🔒 출금 버튼 연타 | 차감은 **1회**(CAS) · 두 번째는 409 를 사람 말로 |
| S-MYSELL-13 | PIN 미설정 계정에서 출금 | PIN 을 **어디서** 거는지 알려준다 · 건 뒤 성공한다 |
| S-MYSELL-14 | 이용권 **등록** 탭 → 폼 → 저장 | 좌석 가게로 등록된다(직전 가게 아님) · 마이 판매 목록에 바로 보인다 |
| S-MYSELL-15 | 📷 계산대(사용처리) — 가게 **둘**인 계정 | 화면이 **어느 가게** 것을 처리하는지 말하고, 실제로 그 가게 이용권만 소각된다 |

상태: ⬜ 미검증 (2026-09-25 배선). **S-MYSELL-3·9·10 통과 전 대표에게 "출금 된다"고 말하지 않는다.**

### S-MYSELL 보강 — 온보딩 셋 (2026-09-26, 설계 §20-5)

| # | 무엇 | 통과 기준 |
|---|---|---|
| S-MYSELL-16 | 🔑 PIN 미설정 계정으로 출금 시도 | 대시보드로 **안 보내고** 그 자리에서 PIN 시트가 열린다 · 걸고 나면 **출금 시트로 되돌아온다** |
| S-MYSELL-17 | 🔑 `/store/new` 로 만든 매장(소비자 계정과 안 묶임)에서 PIN 설정 | 비밀번호 칸이 **서버가 요구한 뒤에** 열린다 · 넣으면 설정된다 |
| S-MYSELL-18 | 🔑 PIN 을 건 직후 바로 출금 | **또 412 를 받지 않는다**(set 뒤 verify 까지 갔다는 뜻) |
| S-MYSELL-19 | 🏦 계좌 미등록 매장에서 출금 → [계좌 등록하기] | 그 자리에서 시트 · 저장 후 출금 시트로 복귀 · 뒤 4자리가 방금 넣은 계좌다 |
| S-MYSELL-20 | 🏦 가게를 **옮긴 뒤** 출금 시트 열기 | 계좌가 **새 가게 것**이다(직전 가게 계좌가 남지 않는다) |
| S-MYSELL-21 | 🧰 전체 도구에서 아무 화면이나 진입 | 그 화면 맨 위에 **마이로 돌아가기** 띠 · 누르면 마이로 · 그 뒤 대시보드를 직접 열면 띠가 **없다** |
| S-MYSELL-22 | 🪑 종류가 다른 가게 둘을 번갈아 전환 | 전체 도구 목록이 **그 가게의 것**으로 바뀐다(A 의 메뉴가 B 에 안 남는다) |
| S-MYSELL-23 | 📱 안드로이드에서 시트 열고 **시스템 뒤로가기** | 시트만 닫힌다(마이가 통째로 닫히지 않는다) · X 로 닫은 뒤 뒤로가기도 한 번 먹히지 않는다 |
| S-MYSELL-24 | 🏠 알림톡 **내 매장 관리하기** 를 폰에서 탭 | **마이**로 착륙하고 맨 위에 내 가게가 보인다(대시보드가 아니다) |
| S-MYSELL-25 | 🏠 지도에서 매장 클레임 완료 | 방금 얻은 가게가 **마이**에 보인다 |
| S-MYSELL-26 | 🏠 공구 상세 "공구 관리 →" · 유어샵 "전체 관리 →" | 그 화면 위에 **마이로 돌아가기** 띠가 있다 |
| S-MYSELL-27 | 🧾 **주문 묶음** — 마이 → 주문 → 기간 칩(전체/확인 대기/준비 중/취소·환불) | 목록이 바뀐다 · 총 건수가 맞다 · **더 보기**로 옛 주문까지 내려간다 |
| S-MYSELL-28 | 🧾 주문 한 줄 펼치기 → 주문번호·연락처·품목 | 값이 실제 주문과 같다 · 확인 대기면 **주문 확인** 버튼이 있고 누르면 준비 중으로 바뀐다 |
| S-MYSELL-29 | 🪑 주문 시트를 열어 둔 채 **다른 가게로 전환** | 목록이 새 가게 것으로 바뀌거나 안내가 뜬다(A 의 주문이 B 좌석에 남지 않는다) |
| S-MYSELL-30 | 🎟️ **이용권 묶음** — 목록·스위치로 중지/재개 | 카드의 "판매 중 N개" 와 숫자가 같다 · 끈 것은 손님 화면에서 사라진다(삭제가 아니다) |
| S-MYSELL-31 | 💵 이용권 이름 탭 → 가격 바꾸고 저장 | **"얼마 → 얼마" 확인 문장이 한 번 뜬다** · 다시 눌러야 저장된다 · 손님 화면 가격이 바뀐다 |
| S-MYSELL-32 | 💵 가격은 그대로 두고 **안내 문구만** 고쳐 저장 | 확인 문장이 **안 뜬다**(바로 저장) · 상세의 이용 안내가 바뀐다 |
| S-MYSELL-33 | 💵 가격을 바꿨다가 **원래 값으로 되돌린** 뒤 저장 | 확인 단계가 사라진다(옛 금액이 저장되지 않는다) |
| S-MYSELL-34 | 🏪 **가게 묶음** — 이름·연락처·주소·소개 저장 | 저장된다 · **PIN 을 묻지 않는다**(계좌 필드를 안 보내므로) · 손님 화면 가게 정보가 바뀐다 |
| S-MYSELL-35 | 🏪 승인 대기·반려 매장에서 가게 묶음 열기 | 마이 카드와 **같은 문장**의 상태 안내가 보인다 |
| S-MYSELL-36 | 🔑 정산 계좌를 **PIN 없이** 바꿔 보기(15분 지난 상태) | 막다른 길이 아니다 — PIN 시트가 열리고, 확인하면 **계좌 시트로 돌아온다**(출금이 아니다) |
| S-MYSELL-37 | 🔑 위임 운영자 계정으로 계좌 변경 시도 | 403 — "정산 계좌는 소유자만" 문장이 그대로 보인다(PIN 으로 못 푸는 벽이다) |
| S-MYSELL-38 | 🎟️ **등록** — 마이 → 이용권 → [새 이용권 등록] | 시트가 열리고 **3단계 위저드가 그대로** 나온다(대시보드와 같은 화면) · 마이를 안 벗어난다 |
| S-MYSELL-39 | 🎟️ 그 시트에서 1~3단계를 끝까지 채워 등록 | 상품이 실제로 만들어진다 · 닫으면 **이용권 목록에 바로 보인다** · 손님 화면에도 뜬다 |
| S-MYSELL-40 | 🎟️ 등록 시트에서 **카카오맵 검색 · 사진 업로드** | 둘 다 동작한다(지도 선택창이 시트 뒤로 숨지 않는다 · 사진 고르는 동안 시트가 안 닫힌다) |
| S-MYSELL-41 | 💾 시트에서 1단계만 쓰고 닫았다가 다시 열기 | **임시저장 복원 배너**가 뜬다(대시보드에서 쓰던 드래프트와 같은 것) |
| S-MYSELL-42 | 🌙 **다크 모드**로 등록 시트 열기 | 폼 글자가 보인다(흰 배경 위 흰 글자 0) · 입력 칸 글자·placeholder 정상 |
| S-MYSELL-43 | 🎟️ 등록 시트에서 [취소] | 시트만 닫히고 **마이가 그대로 있다**(대시보드로 안 나간다) |
| S-MYSELL-44 | 🏨 **숙소** — 이용권 시트 → 숙소 | 목록(없으면 안내 문구) · [숙소 등록]·목록 항목은 전체화면으로 나가고 맨 위에 **마이로 돌아가기** 띠 |
| S-MYSELL-45 | 🏭 **도매 겸업 계정**으로 등록 시트 열기 | `/wholesale` 로 안 튕긴다(마이가 사라지지 않는다) |
| S-MYSELL-46 | 🎫 셀러 대시보드 사이드바·⌘K 확인 | **쿠폰·할인 코드 메뉴가 없다** · 옛 주소 `/seller/coupons`·`/seller/promo-codes` 는 이용권 화면으로 간다(2026-12-23 철거) |
| S-MYSELL-47 | 🤝 마이 → **소개 파트너** | 받은 제안 목록 · 상태 배지 · 좌석이 맞는 가게의 제안만 뜬다 |
| S-MYSELL-48 | 🤝 **상대가 보낸** 대기 제안에서 [수락] | 성공 토스트 · 목록이 '진행 중' 으로 바뀐다 · 404 안 남 |
| S-MYSELL-49 | 🤝 **내가 보낸** 제안 · **콘텐츠 인증** 제안 | 수락 버튼이 **없고** 왜 없는지 문장이 뜬다(빈 카드 금지) |
| S-MYSELL-50 | 🤝 제안 수락 중 **다른 가게로 전환** | "가게가 바뀌었어요" 안내 후 시트가 닫힌다(남의 가게에 계약 0) |
| S-MYSELL-51 | 💬 마이 → **브랜드메시지** (미연결 가게) | "아직 보낸 메시지가 없어요" 안내 한 장 + [브랜드메시지 시작하기] · **발송 버튼 없음** |
| S-MYSELL-52 | 💬 **충전된** 가게로 열기 | 남은 건수 + 최근 발송 목록 · 버튼 라벨이 [충전 · 보내기] 로 바뀐다 |
| S-MYSELL-53 | 💬 네트워크를 끊고 열기 | "잔액을 불러오지 못했어요" — **"0건" 으로 안 뜬다** |
| S-MYSELL-54 | 🧾 마이 → 정산 → **[지난 정산 보기]** | 빈 계정은 "아직 정산 내역이 없어요 / 신청하면 쌓입니다" · 닫으면 **출금 시트로 복귀** |
| S-MYSELL-55 | 🧾 출금 신청 후 다시 [지난 정산 보기] | 방금 신청한 행이 보이고 금액이 신청액과 **같다**(화면이 다시 계산하지 않는다) |
| S-MYSELL-56 | 🛏️ 셀러 사이드바·⌘K·마이 이용권 시트 | **숙소가 세 곳 모두에서 안 보인다** · 직링크 `/seller/stays` 는 여전히 열린다 |
| S-MYSELL-57 | 🛏️ 직링크 `/seller/review-verifications` 로 진입 | 하단 탭 **이용권**이 켜진다(위치를 잃지 않는다) |
| S-MYSELL-58 | 🧹 셀러 사이드바 전체 훑기 | 체험 캠페인·후기 인증이 없다 · **리뷰는 그대로 있다**(내리지 않았다) |
| S-MYSELL-59 | 📖 `/seller/guide` 운영백서 숫자표 | 꺼진 기능 **14** 로 갱신돼 있다(시드 v37 반영) |

### S-MYSELL-60~64 — 마이에서 전부 (2026-09-26, PR 대기)

셀러 계정 로그인이 필요해 세션이 못 한 것. 시안 `my-seller-all-in-my-2026-09-26.md`.

- **S-MYSELL-60** 비셀러 계정으로 `/user/profile` 하드로드 → 네트워크에 `app-seller-components-*.js`
  와 `SellerSection-*.js` 가 **없다**. (있으면 게이트가 새는 것 — 다이어트가 통째로 무효다.)
- **S-MYSELL-61** 셀러로 마이 → 전체 도구 → 아무 도구 → **시트 안에서** 열린다(전체화면 이동 아님).
- **S-MYSELL-62** `ExternalLink` 표시가 붙은 다섯(사용처리·이용권 등록·광고 슬롯·유망 매장·대행 승인)만
  전체화면으로 나가고, 그 화면 맨 위에 "마이로 돌아가기" 띠가 뜬다.
- **S-MYSELL-63** 시트 안 화면이 **다크 모드에서** 읽힌다(흰 폼 위 흰 글자 0 — `light-island`).
- **S-MYSELL-64** 시트 안에서 버튼이 실제로 눌린다(예: 단골 분석 조회 · 매장 목록). 좌석은
  마이가 맞춰 열었으므로 403 이 나오면 안 된다.

## 💰 S-VC1~6 — 이용권 매출 단일 레일 (2026-10-01, PR #1591 `aed1694ca` 머지됨)

**무엇을 고쳤나**: 같은 이용권 **한 장**에 매장 적립이 **두 번** 일어났다 — 구매 시 `seller:N`,
사용 시 `merchant:N`. `payouts-generate` 가 계정 **문자열**로 GROUP BY 하므로 둘이 상쇄되지 않고
둘 다 더해졌다(실측: **1,000원 판매가 1,850원 = 185%**).

**처방(main 구현 — `src/worker/utils/payout-account.ts`)**:
구매 적립을 `platform:escrow` 로 보내고(손님이 쓸 때 꺼낸다), **계정 이름은 리네임하지 않고**
`canonicalPayee()` 가 **지급 집계에서만** `merchant:N` 과 `seller:N` 을 한 payee 로 접는다.

> 🔴 **`merchant:N` → `seller:N` 리네임을 하지 말 것.** #1591 이 실측으로 **기각한** 안이다 —
> 그 이름을 읽는 곳이 세었던 것보다 많고, 넷 다 **에러 없이** 틀린 값을 내기 시작한다
> (셀러 '매출' 카드 · 주간 이중레일 경보 `payee_type='store_owner'` · owner-promo 재원 계정 ·
> `payout-use-gate` 의 의미). 근거는 `payout-account.ts` 머리말에 박혀 있다.
> ⚠️ 그 목록은 **다섯 번째를 놓쳤다** — 아래 **S-VC6** 이 그것이다.

**라이브 영향 0 인 창에서 머지됐다**(실측 2026-10-01): payouts **0건** · `restaurant_settlements` **0건** ·
사용된 이용권 **0장** · `merchant:%` 원장 행 **0건** · 계좌 등록 매장 **0곳**.
⇒ 마이그레이션이 필요 없다. **첫 실사용이 곧 이 검증이다.**

| ID | 시나리오 | 통과 기준 | 상태 |
|---|---|---|---|
| **S-VC1** | 매장 이용권 1장 **구매**(딜) 후 `ledger_entries` | `group_buy_join` 의 `credit_account` 가 **`platform:escrow`** · `fee_amount` **0**(수수료는 사용 시점 3번째 분개가 인식한다 — 두 번 떼면 매장 몫이 준다) | ⬜ |
| **S-VC2** | 같은 이용권을 매장에서 **사용 처리** | `voucher_used` **3분개** · 매장 credit 이 **`merchant:N`**(⚠️ `seller:N` 이 아니다 — 리네임은 기각됐다) · escrow 에서 같은 금액이 빠진다 | ⬜ |
| **S-VC3** | payouts 집계(cron `payouts-generate` 또는 어드민 '정산 생성') | 그 가게 합계가 **판매액을 넘지 않는다**(185% 가 안 나온다) · `merchant:N` 과 `seller:N` 이 **한 payee 로 접힌다**(`canonicalPayee`) · `payee_type` 이 접두어가 아니라 `sellers.seller_type` 에서 나온다 | ⬜ |
| **S-VC4** | **카드** 결제와 **장바구니** 결제로도 각 1건 | S-VC1 과 같은 결과 — **결제수단에 따라 갈리지 않는다**(`group-buy.routes` 딜·카드 2곳 + `cart-checkout.routes`) | ⬜ |
| **S-VC5** | **교환권**(KT·플랫폼 상품, `seller_id` 없음) 1건 구매 | 종전 그대로 **`platform:revenue`** + 수수료 인식 — **escrow 에 안 담긴다.** 플랫폼 상품은 사용 시점 분개가 아예 없어서, 담기면 **영원히 안 빠진다** | ⬜ |
| **S-VC6** | 🔴 이용권을 **쓴 적 있는 매장**에서 ⓐ 소유자 변경 ⓑ 매장 탈퇴 ⓒ 셀러 출금/정산 화면 ⓓ 어드민 승인 | 넷 **모두** 그 매장의 받을 돈을 **본다**: ⓐⓑ 잔액이 남아 있으면 **막힌다** · ⓒ 사장님 화면에 금액이 뜬다(₩0 아님) · ⓓ 승인 상한이 그 금액 | ✅ **수정됨**(2026-10-01, 아래) — **실결제 재확인 필요** |

### ✅ S-VC6 — 집계 접기가 안 닿던 자리들 (2026-10-01 발견 → 같은 날 수정)

접기(`canonicalPayeeSql`)는 **집계 SQL 셋**에만 들어갔고, **계정 하나를 묻는 헬퍼** 셋
(`getLedgerReceivable` · `getUnsettledBalance` · `getPayablePending`)은 못 배웠다 —
그 헬퍼들은 `WHERE credit_account = ?` 로 **정확히 일치**를 본다.

구매 적립이 escrow 로 간 뒤로 **매장 돈은 전부 `merchant:N` 에만 쌓인다.** 그래서
`seller:N` 만 묻는 **여섯 자리가 0 을 읽고 있었다**:

| 자리 | 샌 것 | 방향 |
|---|---|---|
| `store-handover-guard.ts:117` | 못 받은 돈을 남긴 채 **매장이 넘어간다** | 🔴 fail-**open** |
| `seller-withdraw.routes.ts:54` | 못 받은 돈을 남긴 채 **매장이 탈퇴한다** | 🔴 fail-**open** |
| `admin-payouts.routes.ts:143,175` | 승인 상한이 0 | 🟡 과소 |
| `seller-settlements/payouts.ts:34` · 셀러 출금 화면 | 사장님에게 **₩0** | 🟡 과소 |
| `admin-payouts/handover-closeout.ts:55` | 마감할 금액이 0 | 🟡 과소 |

fail-closed 로 **설계된** 가드가 fail-open 이 된다 — 돈이 *안 보여서* 0 이기 때문이다. 에러도 로그도 없다.

**🩸 같은 함수 안에 두 번째 결함이 있었고, 방향이 반대라 서로 가리고 있었다.**
`getUnsettledBalance` 의 배정분 뺄셈이 `(payee_type || ':' || payee_id) = 'seller:N'` 인데
`payoutPayeeType` 은 매장 사장님 payout 에 **`store_owner`** 를 박는다 ⇒ 그 행이 **안 빠져**
미배정 잔액이 **과대**로 읽힌다(2026-09-08 이 고치려던 "마감해도 계속 막히는 막다른 길"이 되살아난다).

**수정**: SSOT `payout-account.ts` 에 접기의 **역방향**을 둔다 —
`ledgerAccountAliases('seller:N') → ['seller:N','merchant:N']` ·
`paidPayeeAliases('seller:N') → ['seller:N','store_owner:N']`.
세 헬퍼가 그걸 `IN (...)` 으로 쓴다. **이름은 그대로**(리네임은 #1591 이 기각했다) —
읽는 쪽만 두 이름을 같은 payee 로 본다.
`agency:`·`user:`·`platform:*` 은 접을 짝이 없어 **종전과 byte-동일**이다.

**가드**: `payee-balance-folding-2026-10-01.test.ts` 17건 — D1 모양만 얇게 흉내 내고
**`ledger.ts` 의 그 함수를 실제 sqlite 에 돌려** 금액을 센다(SQL 을 베끼면 두 벌이 갈린다).
주입 6건 **되돌려-검증 전부 빨간불 확인**.
🩸 그중 하나가 처음엔 통과했다 — "라벨을 덮는가" 단언이 `payoutPayeeType` 이 *지금 내는* 라벨
하나만 봐서, 라벨 규칙을 바꾸는 주입에 늘 참이었다. 그런데 재 보니 **그 주입은 이 시험의 책임이
아니었다**(라벨 회귀는 `voucher-credit-single-rail:74` 가 소유하고, 접기 자체는 안 깨진다).
⇒ 단언을 *모든* 라벨을 덮는지로 강화하고, 주입은 이 파일이 소유한 결함(별칭 철자 오타)으로 재조준했다.
🧭 **주입이 통과하면 ① 가드가 헛돈다 ② 주입이 사실 결함이 아니다 ③ 결함이지만 다른 가드의 몫이다 —
셋을 다 의심할 것.**

⚠️ **실결제 재확인**: S-VC1~5 를 돌릴 때 ⓒ 셀러 정산 화면에 금액이 **뜨는지**와
ⓐ 잔액이 남은 매장의 손바뀜이 **막히는지**를 함께 본다. 라이브 영향은 지금 0 이다
(사용된 이용권 0장 · payouts 0건).

---

## S14 — 이용권을 딜 100% 로 산다 (2026-10-07, 대표 *"오롯이 100%로 딜로 이용권을 구매할 수 있어야"*)

**바뀐 것은 화면뿐이다.** 서버 경로(`/join` · `payment_method='deal'`)는 이미 라이브에 있었고 무수정이다.
종전엔 기본값이 부분결제(딜 상한 `총액 − 100`)라 딜이 충분해도 카드 100원이 붙었고, PC 에는 전부-딜 길이 없었다.

| # | 하는 일 | 맞으면 |
|---|---|---|
| S14-1 | 딜 잔액 ≥ 총액인 계정으로 이용권 상세 진입(폰) | 고르는 칸 기본값이 **[전부 딜로]** · 큰 버튼이 **"N딜로 결제하기"** |
| S14-2 | 그 버튼으로 결제 | 토스 창이 **안 뜬다** · 완료 화면이 카드 결제와 **같은 티켓**으로 뜬다(실패 화면 아님) |
| S14-3 | 원장 | 이용권 1장 발급 · 딜 잔액이 **정확히 총액만큼** 줄었다 · 카드 승인 0건 |
| S14-4 | PC 에서 같은 상품 | 구매 박스 버튼도 "N딜로 결제하기" 로 같은 흐름 |
| S14-5 | 딜을 **일부만** 고르기 | 종전대로 부분결제(토스 창 · 카드 최소 100원) |
| S14-6 | 딜 잔액 < 총액 | [전부 딜로] 가 **안 뜬다** · 기본값이 종전 최대치 |
| S14-7 | 게이트 `voucher_deal_payment_enabled` OFF | 전부-딜 길로 가지 않는다(서버 `DEAL_PAYMENT_NOT_ALLOWED` 안내) |
| S14-8 | 딜 결제 이용권 환불 | 딜이 그대로 **되돌아온다** |

## 💬 S-KAKAOBOT — 카카오톡 채널 챗봇으로 매장 관리 (2026-10-10)

**S-KAKAOBOT** — 대표 *"카카오톡으로 유어딜 세팅도 가능해? 이용권 관리같은거"* → *"이상적으로 진행해줘"*.
게이트 **둘**: 스킬 자체 `KAKAO_SKILL_SECRET`(없으면 404) + 매장 관리 `kakao_bot_store_ops_enabled`(어드민 설정)
또는 env `KAKAO_BOT_STORE_OPS_ENABLED`(둘 중 하나 `'true'`). 연결·명령 SSOT `src/worker/utils/kakao-bot-store.ts` ·
`kakao-bot-commands.ts` · 사용 처리는 계산대 스캔과 같은 `redeemVoucherForStore`. 알림톡·문자는 보내지 않는다.

| # | 무엇 | 통과 기준 |
|---|---|---|
| S-KAKAOBOT-1 | 게이트 OFF 에서 채널에 `연결 123456` | "준비 중" · FAQ 는 종전 그대로 |
| S-KAKAOBOT-2 | 게이트 ON · 셀러 대시보드 [바우처 스캔] → 연결 코드 받기 → 채널에 `연결 코드` | "[매장] 매장이 연결됐어요" · 대시보드 연결 목록에 1행 |
| S-KAKAOBOT-3 | 같은 코드를 다시 보냄 / 10분 뒤 보냄 | 거절(1회용·만료) · 6번째 실패부터 1시간 잠김 |
| S-KAKAOBOT-4 | `오늘` · `사용 대기` · `정산` | 대시보드 마이 판매 구역·정산 화면과 **같은 숫자** |
| S-KAKAOBOT-5 | 🔴 `사용 코드` → `네` (실결제로 산 이용권 1장) | 이용권 `used` 1회 · 원장 `voucher_used` 기록 · 두 번째 `네` 는 "확인할 작업이 없어요" |
| S-KAKAOBOT-6 | 다른 매장의 이용권 코드로 `사용 코드` | "우리 매장의 이용권이 아니에요" — 처리 안 됨 |
| S-KAKAOBOT-7 | `이용권` → `중지 1` → `네` → 메인 피드 | 그 상품이 피드에서 빠진다 · `재개 1` → `네` 로 돌아온다 |
| S-KAKAOBOT-8 | 운영자 좌석 회수(또는 매장 정지) 뒤 채팅에서 `오늘` | "권한이 없어져 채팅 연결을 끊었어요" · 연결 행 삭제 |

⚠️ **S-KAKAOBOT-5 가 머니 경로다** — 사용 처리가 원장(정산)을 쓴다. 유닛은 node:sqlite 로 CAS·소유 검사·확인 1회를
보지만, 원장 3종(`voucher_used`·소개·promo)이 라이브 D1 에서 계산대 스캔과 같은 행을 남기는지는 여기서 판정한다.

상태: ⬜ 미검증 (2026-10-10 배선). 통과 전 프로덕션 ON 금지.

## 🎁 S-GIFT — 이용권 선물(넘기기) · 받은 뒤 셀프 환불 차단 (2026-10-11 대표 결정)

| # | 할 일 | 기대 |
|---|---|---|
| S-GIFT-1 | 계정 A 로 카드 결제한 이용권 → 지갑 QR 화면 [선물하기] → [선물 링크 만들기] → [카카오톡으로 보내기] | 카카오 공유창(친구 고르기)이 뜬다 |
| S-GIFT-2 | 계정 B 로 그 링크 → [선물 받기] | B 지갑에 들어오고 A 지갑에서 빠진다 · A 알림함에 "선물이 전달됐어요" |
| S-GIFT-3 | 🔴 A 가 그 주문을 내 주문에서 취소 / 환불 요청 | 둘 다 "선물로 주고받은 이용권은…" 으로 거절 · Toss 취소 호출 0 |
| S-GIFT-4 | 🔴 B 의 QR 화면 | 취소·환불 버튼 없음 · "선물 받은 이용권이에요" 한 줄 |
| S-GIFT-5 | 새 선물 링크 만든 뒤 A 가 그 이용권을 매장에서 사용 시도(셀프·계산대 PIN·사장님 스캔) | 🔒 2026-10-12: 전부 "친구에게 선물 중인 이용권이에요…" 로 거절 · A 지갑 QR 이 흐리게 '선물 중' · [회수] 하면 다시 쓸 수 있다 |
| S-GIFT-7 | B 가 받은 뒤 A 가 **옛 QR 코드**로 계산대 사용 시도 | 코드를 찾을 수 없다(받을 때 코드가 바뀐다) · B 의 새 코드로는 정상 사용 |
| S-GIFT-9 | 선물 링크를 만든 채 A 가 이용권 취소 / 주문 취소 / 환불 요청 | 셋 다 "선물을 회수한 뒤에 환불할 수 있어요" (409) · 회수 후엔 종전대로 환불 · Toss 취소 호출 0 |
| S-GIFT-8 | B 가 받은 뒤 A 지갑 '지난 이용권' | "B님에게 선물했어요" 기록(코드·QR 없음) |
| S-GIFT-6 | 어드민 강제 환불(고객센터) | 막히지 않는다 |

⚠️ **S-GIFT-3 이 머니 경로다** — 환불을 *막는* 쪽이라 돈이 새는 방향은 아니지만, 주문 취소(`/api/orders/:id/cancel`)와
환불 요청(`/api/returns/request`)의 분기 앞에 끼웠으므로 선물이 **없는** 주문의 취소가 종전대로 되는지도 1건 확인할 것.

상태: ⬜ 미검증 (2026-10-11 배선).


## 💸 S-REFUND — 충전 잔액 환급 · 옛 출금 문 닫기 (2026-10-12)

| # | 할 일 | 기대 |
|---|---|---|
| S-REFUND-1 | 충전한 딜이 남은 계정 → 마이 '내 딜' 아래 [환급 신청] | 시트에 "돌려받을 수 있는 금액" = 유상 잔액과 충전 누계 중 작은 값 · 무상 리워드 딜은 빠진다 |
| S-REFUND-2 | 계좌 입력 후 [N원 환급 신청] | 딜이 그 금액만큼 **즉시** 줄고 마이에 "환급 N원 입금을 준비하고 있어요" · 같은 계정으로 두 번째 신청은 409 |
| S-REFUND-3 | 어드민 `/admin/payout-center` '딜 환급' 탭 → [반려] | 딜이 **같은 금액 그대로** 되돌아온다(유상 버킷) · 유저 알림 · 두 번 눌러도 한 번만 복원 |
| S-REFUND-4 | 다시 신청 → [입금 완료](2FA) | 상태 '입금 완료' · 딜 변화 없음 · 유저 알림 |
| S-REFUND-5 | 옛 문 셋 직접 호출(`/api/points/withdraw` · `/api/seller/deal-withdraw` · `/api/referral-tree/withdrawals`) | 로그인 상태에서 410 · 비로그인 401 · 잔액 변화 0 |
| S-REFUND-6 | 무상 딜로 산 이용권이 만료(자동 환불) / 반품 환불 | 딜이 **무상 버킷으로** 돌아온다(환급 가능 금액이 늘지 않는다) |

⚠️ 머니 경로다 — S-REFUND-2·3·6 은 원장(`point_transactions`)과 `user_points` 를 함께 볼 것.
상태: ⬜ 미검증 (2026-10-12 배선).

## 📮 S-NUDGES — 자동 안내 셋(일일 리포트 · 후기 요청 · 서류 보완) (2026-10-18)

**S-NUDGES** — 대표 *"일단 4,5,6번 하자"*. 셋 다 **밖으로 나가는 메시지**라 게이트 기본 `false` — 대표가 어드민
`/admin/platform-settings` 에서 하나씩 켠다. 머니 경로 무접촉. 매일 한국시간 새벽 3시 40분 배치에서 돈다.

| # | 무엇을 | 기대 |
|---|---|---|
| S-NUDGES-1 | `seller_daily_report_enabled` 켜고 다음 날 아침 | 승인 매장 중 **어제 활동이 있는 곳만** 메일 1통 · 숫자가 실제 판매·사용·후기와 같다 · 날짜가 어제(한국시간) |
| S-NUDGES-2 | `seller_meta.daily_report_opt_out='1'` 매장 | 메일 **안 감** |
| S-NUDGES-3 | `review_request_enabled` 켜고 이용권 1장 사용 처리 → 다음 날 | 손님 알림함에 후기 요청 **1건** · 누르면 그 상품 페이지 · 다음 날 또 안 옴 · 이미 후기를 썼으면 안 옴 |
| S-NUDGES-4 | `seller_docs_nudge_enabled` 켜고 서류 빠진 대기 매장 | 가입 3일 넘은 곳에 대시보드 알림 + 메일 **1회** · 빠진 항목이 정확히 적힘 · 4일 지나 7일째 2회차 · 그 뒤 없음 |

## 🤖 S-AGENT — AI 비서 검색 창구 (2026-10-19)

**S-AGENT** — 대표 *"남은 3가지도 다 해줘"* ②. 찾기 전용(결제·원장 무접촉). 게이트 `agent_search_enabled` 기본 `false` —
결재 `docs/decisions/archive/2026-10-19-ai-agent-channel.md` 승인 뒤 대표가 켠다.

| # | 무엇을 | 기대 |
|---|---|---|
| S-AGENT-1 | 게이트 꺼진 채 `GET /api/agent/search?q=돈가스` | **404** |
| S-AGENT-2 | 켜고 `?region=서초구` | 실제 매장 이용권만(데모 0건) · 최대 10건 · `url` 이 `/pass/`·`/stays/` 우리 상세 |
| S-AGENT-3 | 켜고 검색어·지역 없이 호출 | **400**(전체 목록을 내주지 않는다) |
| S-AGENT-4 | `url` 을 열어 결제 | 평소와 같은 결제 흐름(이 창구는 결제를 안 건드린다) |
| S-AGENT-5 | 🛒 결제 링크 게이트 `agent_checkout_enabled` 꺼진 채 `GET /api/agent/checkout?id=2919&qty=2` | **404** · llms.txt 에 결제 링크 안내 없음 |
| S-AGENT-6 | 켜고 같은 호출 | `total = unit_price × quantity` · `checkout_url` 이 `/pass/2919?qty=2&via=agent` · `qty=99` 면 1인당 한도로 줄어 있음 · 데모·교환권 id 는 **404** |
| S-AGENT-7 | 🔴 폰으로 `checkout_url` 열기 → 구매 창이 그 수량으로 열려 있는지 → 결제 1건 | 창 위 *"AI 비서가 고른 수량이에요"* · 결제는 평소 토스 흐름 · 주소에서 `qty`·`via` 가 지워져 뒤로 왔다 가도 창이 다시 저절로 안 열림 |

## 📌 S-PINNAV — 유어샵 진열 카드 앱 안 이동 (2026-10-18 결재 `2026-10-15-ushop-pin-spa-nav` 안 1)

머니 접촉: **소개 귀속 경로를 옮겼다**(서버 리다이렉트 → 누르는 순간 `storeAffiliateRef`). 계산·원장은 무변경.

| # | 할 일 | 기대 |
|---|---|---|
| S-PINNAV-1 | 🔴 다른 계정으로 남의 유어샵(`/u/{handle}`) → 이용권 카드 탭 → 카드 결제 | 상세가 로딩 화면 없이 뜬다 · 결제 뒤 그 주인에게 소개비 적립 1건(기존 서버 경유와 같은 금액) |
| S-PINNAV-2 | 숙소 카드 탭 | `/stays/:id` 로 간다(종전 `/pass`) · 소개 값(`affiliate_ref`)이 주인 id |
| S-PINNAV-3 | 카톡에 공유된 `/u/{handle}/p/{id}` 링크 열기 | 종전대로 서버 경유 → 상세 · 귀속 동일 |
| S-PINNAV-4 | 카드 탭 뒤 주인 마이 '내 유어샵' 클릭 수 | 1 늘어난다(비콘) |

## 🔁 S-ZOD4 — 검증 라이브러리 zod 3 → 4 (2026-10-24 대표 "가장 이상적이라면 진행해줘")
결제 확인(`payment.routes.ts`, 잠금 파일)은 **코드 무변경**이지만 그 아래 검증 라이브러리가 바뀌었다. 머지 전 1회.

| # | 할 것 | 기대 |
|---|---|---|
| S-ZOD4-1 | 🔴 카드로 이용권 1건 결제 → 승인 | `/api/payments/confirm` 200 · 주문 DONE · 금액 그대로 |
| S-ZOD4-2 | 결제 확인 요청에 `amount: 0` 을 보낸다(개발자도구) | 400 `Invalid request` (종전과 같은 판정) |
| S-ZOD4-3 | 이메일 로그인(셀러/어드민 아닌 `auth.routes`) 틀린 형식 | 400 · 서버 500 아님 |

## 🏠 **S-HOME** — 생활 견적 참여권 (2026-10-24 결재 `2026-10-24-home-service-quotes`)

게이트 `home_service_charge_enabled`(기본 OFF). 꺼져 있어도 무료 참여권으로 견적은 돈다 — 이 표는 **충전을 여는** 조건이다.

| # | 하는 일 | 기대 |
|---|---|---|
| S-HOME-1 | 테스트 매장(승인)으로 `/life/pro` 첫 등록 | 무료 참여권 **3장** · 다시 저장해도 3장 그대로 |
| S-HOME-2 | 테스트 손님으로 그 지역 이사 요청 | 사장님 요청함에 뜸 · 템플릿 승인돼 있으면 알림톡 1통 |
| S-HOME-3 | 견적 보내기(금액 비움) | 잔액 2장 · 손님 화면 "방문 후 견적" · 같은 요청에 두 번 보내면 **409, 차감 없음** |
| S-HOME-4 | 손님이 요청 취소 | 사장님 잔액 3장으로 복귀 · 원장 `refund` 1줄 |
| S-HOME-5 | 🔴 게이트 켜고 5장 묶음 **실결제** | 잔액 +5 · 원장 `charge` 1줄 · 결제창 새로고침으로 승인 두 번 불러도 +5 한 번 |
| S-HOME-6 | 손님이 견적 고르기 | 사장님 화면에 손님 번호 · 손님 화면에 사장님 번호 · 다른 사장님 화면엔 번호 없음 |

## 🏡 S-STAYV — 숙소 = 이용권 통일 (2026-10-25)
⚠️ 2026-11-03 대표 *"합쳐줘"* — 게이트(`stay_voucher_unify_enabled`)를 **제거**했다(한 번도 켜진 적 없음). 이제 숙소 결제 확정 때 언제나 지갑 이용권이 생긴다. 아래 항목은 **배포 뒤 첫 숙소 결제**에서 확인한다.

**S-STAYV** — 결재 `docs/decisions/archive/2026-10-25-stay-qr-checkin.md`(대표 "1번" → "숙소를 이용권 방식으로 합치는 안으로 진행하자. 끝까지."). 게이트 `stay_voucher_unify_enabled`(기본 OFF). 코드 SSOT `src/features/group-buy/api/stay-voucher-unify.ts`.

| # | 절차 | 기대 |
|---|---|---|
| S-STAYV-1 | 게이트 ON · 날짜 예약 1건 카드 결제 | `vouchers` 1행(`stay_booking_id`=예약 · `applied_price`=결제액 · `expires_at`=체크아웃날 23:59 KST) · 지갑에 QR |
| S-STAYV-2 | 체크인 날 사장님 스캔 | 사용 성공 · 예약 `checked_in` · `ledger_entries` voucher_used **1회**(merchant=숙소) |
| S-STAYV-3 | 체크인 전날 스캔 / 손님 셀프 사용 / 매장 확인코드 | 409 "체크인 날짜…" / 403 `STAY_SCAN_ONLY` |
| S-STAYV-4 | 미사용 예약 취소(48시간 전) | 이용권 `refunded` → 예약 취소 → Toss 100% 환불 · 달력 1 복원 · 이후 스캔 거절 |
| S-STAYV-5 | 스캔 뒤 취소 시도 | 409 `STAY_VOUCHER_USED` · 환불 0 |
| S-STAYV-6 | 숙박권 1건 → 사장님 관리 화면 '사용' 버튼 | 예약 `checked_out` + 이용권 `used` + 원장 1회(스캔 경로와 같은 함수) · 지갑에서 '사용 완료' |
| (회귀) | 게이트 OFF 로 S-STAYV-1 | `vouchers` 0행 · 종전 수동 체크인 그대로 |

### 🧪 데모 상품 결제 차단 (2026-10-26 대표 "데모 숙소에도 실제로 결제가 되면 안돼")

공용 결제 검사(`fcfs-gate.ts` `checkFcfsPurchasable`)가 slug `demo-*` 를 먼저 막고, 숙소 예약 서버(`stays-public.routes.ts`)는 create · create-multi · confirm(Toss 승인 전) 세 곳에서 같은 판정을 부른다.

| ID | 시나리오 | 기대 |
|---|---|---|
| S-DEMO-1 | 데모 숙소(`demo-stay-*`)에 `POST /api/group-buy/stays/bookings/create` 직접 호출 | 403 `DEMO_NOT_PURCHASABLE` · 예약·주문 행 0 |
| S-DEMO-2 | 데모 이용권(`demo-deal-*`) `/join` 직접 호출(카드·딜 둘 다) | 403 `DEMO_NOT_PURCHASABLE` · 결제창 안 뜸 |
| S-DEMO-3 | 실매장 숙소·이용권 카드 결제 1건 | 종전과 동일하게 승인까지(반대 방향 — 이게 깨지면 실매출이 막힌다) |

## 🏨 **S-STAYREF** — 숙소 소개 적립 = 이용권 장부 (2026-11-03 결재 `2026-11-03-stay-referral-unify` 1안)
⚠️ 2026-11-03 대표 *"그냥 너가 해줘 내가 스위치 키는거 말고 … 허가해줄게"* — **스위치 없이 바로 적용**됐다(staging 선확인 생략, 대표 결정). 아래는 **배포 뒤 첫 숙소 소개 결제가 생기면 확인할** 항목이다(그때 라이브 숙소 예약 0건):
- [ ] 소개자 A 와 매장의 딜 N% 약정(`seller_influencer_deals` active) → A 의 `?aff=` 링크로 숙소 결제 → `influencer_attributions` 1행(order_id) · `influencer_balances.pending` +N% · 원장 `influencer_commission` 1건, `affiliate_earnings` 0건
- [ ] 같은 예약 손님 취소(전액 환불) → attribution `clawed_back` · pending 원복 · 원장 역분개 1건
- [ ] 체크인 날 취소(부분 환불) → 커미션이 환불 비율만큼만 줄고 나머지 유지
- [ ] 어드민 숙소 환불 → 위와 같은 회수
- [ ] 이 배포 전에 만든(옛 금액이 있는) 예약을 결제 확정 → 옛 장부(affiliate_earnings)만 1번(이중 적립 0)

## 🔐 **S-WHLOOKUP** — 결제 웹훅 Toss 재조회 (2026-11-09 보안 전수조사 7번 · `docs/locks/toss/2026-11-09-webhook-toss-lookup.md`)
- [ ] 카드 결제 1건 → `/confirm` 으로 확정된 뒤 도착한 Toss 웹훅이 `ORDER_ALREADY_CONFIRMED` 로 끝난다(이중 처리 0)
- [ ] 웹훅만으로 확정되는 경로(가상계좌 입금 등)가 쓰이면: 입금 후 Toss 조회 DONE 으로 정상 확정된다
- [ ] 위조 본문(가짜 paymentKey, 내 주문번호·금액) POST → 주문 상태 불변 · Sentry `WEBHOOK_TOSS_LOOKUP_MISMATCH`

## ✉️ **S-VMAIL** — 외국인 이용권 발급 이메일 (2026-11-17, 게이트 `voucher_email_enabled` 기본 꺼짐)

| # | 무엇을 | 기대 |
|---|---|---|
| S-VMAIL-1 | 해외 간편결제(페이팔) 테스트 결제 1건 직후 | 손님 이메일로 메일 1통(같은 주문 두 번 안 감) |
| S-VMAIL-2 | 결제 화면 언어 en·ja·zh 각 1건 | 제목·본문이 그 언어, 매장 이름·주소는 한국어 원문 |
| S-VMAIL-3 | Gmail(폰)·Outlook 에서 열기 | 표·버튼 모양 유지, "Open voucher" 가 `/v/:code` 를 로그인 없이 연다 |

## 💸 **S-CLAIMATOMIC** — /confirm 선점 원자화 (2026-11-17 · `docs/locks/toss/2026-11-17-confirm-claim-atomic.md`)
- [ ] 카드 결제 1건(대표 통제 매장) → 주문 `DONE` · `toss_payment_key`·`paid_at` 채워짐 · 재고 1 차감 · 이용권 발급 · 커미션 1회(종전과 같은 결과)
- [ ] 같은 결제 `/confirm` 재호출(새로고침) → 부수효과 재실행 0(멱등)
- [ ] 결제 후 환불 → 결제 키로 정상 취소된다

## 💸 **S-MONEYHOLES** — 돈이 새던 구멍 5건 (2026-11-18 대표 승인 "5건 모두 지금 수정" · 가드 `money-holes-2026-11-18.test.ts`)
코드 시험·주입까지만 됐다. 아래는 **실결제로만** 판정된다.
- [ ] 다객실 숙소(방 2개, 한 결제) 예약 → 방 1개만 취소(체크인 48시간 이상 전) → **그 방 값만** 카드 환불, 나머지 방 예약·이용권 유지
- [ ] 단독 숙소 예약 100% 취소 → 종전대로 전액 환불
- [ ] 카드로 이용권 구매(정상 경로) → 확정 성공(과금 전 문이 정상 구매를 안 막는지)
- [ ] 딜로 교환권 1개 구매 → 성공 · 수량 2 → 2장 발송
- [ ] 매장 쿠폰을 그 매장 상품에 사용 → 할인 적용 · 다른 매장 상품에 사용 → "이 주문에는 쓸 수 없는 쿠폰"

## 🔑 **S-PKCLAIM** — 결제 키 한 개 = 구매 한 곳 (2026-11-18 대표 "다 해결해줘" · 가드 `payment-key-claim-2026-11-18.test.ts`)
승인 **전** 거절이라 정상 결제 금액·순서는 안 바뀐다. 그래도 확정 7곳에 한 줄씩 들어갔으므로 정상 경로를 한 번씩 본다.
- [ ] 카드로 이용권 단건 구매 → 성공 · 결제 완료 화면 **새로고침** → 같은 주문(이중 발급 없음)
- [ ] 장바구니 카드 결제 → 성공
- [ ] 숙소 카드 결제 → 예약 확정
- [ ] 체험 신청권 · 생활견적 참여권 묶음 결제 → 충전
- [ ] (재사용 시도) 체험 신청권을 결제한 값(paymentKey·orderId·amount)을 `/api/group-buy/confirm-toss` 에 다시 → `PAYMENT_KEY_REUSED` 409
- [ ] 이용권 2장 주문에서 1장만 카드 취소 → 그 한 장만 환불, 주문은 PAID 유지, 남은 1장 사용 후 매장 정산에 잡힘
- [ ] 숙소 주문을 `/api/orders/refund` 로 환불 시도 → `STAY_CANCEL` 409


## 💸 **S-REFUNDCOL** — 전액 환불이 없는 칸(`orders.amount`)을 읽어 매번 실패하던 것 (2026-11-18 · 대표 승인 "고침")
- [ ] 카드 결제 1건 → 손님 `내 주문` 에서 전액 취소 → 토스 취소 완료 · 주문 `REFUNDED` · 이용권 회수 · 커미션 역전
- [ ] 같은 주문 취소 재요청 → `already` (이중 환불 0)
- [ ] 어드민 `/admin/orders` 환불 · 셀러 주문 환불도 같은 결과(세 길이 같은 `refundOrderFully` 를 쓴다)

## 💸 **S-MONEY1118** — 돈 코드 4건 (2026-11-18 대표 승인 · 가드 `money-fixes-2026-11-18.test.ts`)
- [ ] 이용권을 산 뒤 매장 요율을 바꾸고 사용 처리 → 장부 수수료가 **구매 때 요율**(주문 `commission_rate`)로 잡히는가
- [ ] 결제 승인된 주문이 미결제 자동취소 cron 에 **취소되지 않는가**
- [ ] 만료 자동 환불(딜·카드) 후 주문이 **전액일 때만** `REFUNDED`, 부분이면 그대로인가 + 커미션 회수
- [ ] 인플루언서 현금 지급 시 `influencer_withholding_log` 에 1행(3.3%) + 어드민 세금 월합계에 반영되는가

## 🧾 **S-LEDGERADJ** — 장부 조정 (2026-11-18 대표 "장부 조정 기능도 만들어줘" · 가드 `ledger-correction-2026-11-18.test.ts`)
- [ ] 지급 대기 행과 함께 조정 → 원장 순액과 지급 행 금액이 같아지고, 승인 버튼이 `PAYOUT_EXCEEDS_RECEIVABLE` 없이 통과하는가
- [ ] 같은 key 재전송 → 아무것도 안 바뀌는가 · 승인된 행에 조정 → 거부되는가
- [ ] 중개사 몫 취소 → 인플루언서 잔액 · 원장 양쪽이 0 이 되는가

## 💸 **S-MONEYB1118** — 이용권 돈 구멍 4건 (2026-11-18 대표 승인 · 가드 `voucher-money-holes-b-2026-11-18.test.ts`)
- [ ] `/api/group-buy/join/:id` 를 결제수단 없이 → 딜이 차감되는가(잔액 부족이면 거절)
- [ ] 사용한 이용권 주문을 마이 주문에서 전체 취소 → 거절 · 미사용·7일 안이면 환불 · `cancel_amount` 만 → 거절
- [ ] 딜 이용권 셀프 취소 후 같은 주문 전체 취소 → 남은 금액만(이중 환불 없음)
- [ ] 카드 이용권 매장 부분환불 → 토스에 차액 부분취소 · 혼합결제 셀프 취소 → 딜 몫은 딜, 카드 몫만 카드
- [ ] 날짜만 정한 기한 상품 → 발급 `expires_at` 이 `… 14:59:59` · 장바구니 딜 실패 시 재고가 원래대로

## 🏨 **S-STAYFIRST** — 숙박권 '먼저 판매' 기본 (2026-11-24 결재 `2026-11-24-stay-voucher-buy-first` · 가드 `stay-sale-mode-2026-11-24.test.ts`)
라이브 숙박 예약 0건 — 먼저 판매 흐름은 실결제로 돌아 본 적이 없다. 실제 숙소를 받기 전에 한 바퀴.
- [ ] 등록: 숙박 → 판매 방식 '먼저 판매'(기본) · 유효기간 미선택이면 [다음] 이 막히는가 · 6개월 선택 후 등록 → `product_stay_info.sale_mode='voucher'`, `voucher_validity_days=180`, `house_rules`=이용 안내
- [ ] 상세(`/stays/:id`): 평일권/주말권 선택 상자 + "이용 안내: …" 가 보이는가 · 카드 결제 → 예약 `confirmed`, `voucher_expires_at` = 결제일 + 180일
- [ ] 내 숙소 예약: 이용권 코드(크게) + [전화하기]·[문자 보내기](매장 번호가 있을 때) · 문자 앱에 코드가 채워지는가(아이폰·안드로이드)
- [ ] 사장님 [수정] → 숙소 예약에서 '사용' → 예약 `checked_out` · 이용권 `used` · 원장 1회
- [ ] 미사용 셀프 취소 → Toss 100% 환불 · 사용 뒤 취소 → 거절
- [ ] [수정] → 체크인·정책에서 '날짜 지정' 으로 바꾸면 상세가 달력 예약으로 바뀌는가 · '먼저 판매' 로 되돌릴 때 유효기간 없이는 저장이 막히는가
- [ ] (Q4 · 2026-11-25 대표 정정) 유효기간이 지난 미사용 숙박권 → **환불 없이 이용 처리**(`vouchers.status='used'` · 예약 `no_show` · 원장 기록 · Toss 취소 0건)
- [ ] (Q4) 그 뒤 손님이 내 숙소 예약에서 [취소] → 거절 · 연락 버튼이 안 보이는가
- [ ] (Q4) 구매 전 화면에 "유효기간이 지나면 이용한 것으로 처리돼요(환불 없음)" 이 보이는가

## 🏨 **S-STAYNOSHOW** — 날짜 지정 숙소 노쇼 = 이용한 것으로 (2026-11-25 대표 · 가드 `stay-no-show-2026-11-25.test.ts`)
라이브 숙박 예약 0건 — 이 경로는 실결제로 돈 적이 없다. 실제 숙소를 받기 전에 한 바퀴.
- [ ] 날짜 지정 숙소를 카드로 예약 → 체크인 누르지 않고 체크아웃 날을 넘긴다(시험은 `vouchers.expires_at` 을 과거로) → 03:00 회차 뒤 `vouchers.status='used'` · `stay_bookings.status='no_show'` · 손님 환불 **0원** · 정산 원장 1회(스캔과 같은 3줄)
- [ ] 같은 회차의 만료 환불(`expired-voucher-refund`)이 그 이용권을 건드리지 않았는가(`refund_status` 빈 값 그대로)
- [ ] 사장님이 [체크인] 을 누른 예약은 노쇼 마감이 건너뛰는가(이용권 이미 `used`)
- [ ] 먼저 산 숙박권 유효기간 경과 미사용 → 날짜 예약과 **같게** 이용 처리(환불 0원 · 2026-11-25 대표 정정)
- [ ] 손님 알림 "숙소 예약 기간이 지났어요" 1회 · 내 숙소 예약 상태 '이용 처리(미방문)' · 숙소 상세 취소 정책 아래 안내 한 줄 · 지갑 QR 주의사항 문구
- [ ] 노쇼 마감된 주문을 어드민·주문에서 환불 시도 → 사용된 이용권이라 거절되는가

## 🧪 **S-STAYLOCAL** — 숙박 전체 흐름 로컬 시험 (2026-11-25 대표 *"시험 환경에서 … 모두 돌려줘"* · `stay-full-flow-2026-11-25.test.ts`)
별도 시험 서버가 없어, **실제 라우트·cron + 라이브와 같은 구조의 DB + 가짜 카드사**로 돌린다(`src/tests/helpers/live-d1.ts`). CI 가 매번 돌린다.
위 S-STAYFIRST · S-STAYNOSHOW 의 **코드 판정은 여기서 끝났다**(86항목 통과 · 되돌려-검증 7건). 남은 것은 진짜 카드사·화면뿐이다:
- [ ] 실제 숙소 1곳이 먼저 판매로 등록되면 대표 카드로 1건 결제 → 사용 처리 → `ledger_entries` 3줄(또는 2줄) 실측
- [ ] 임박 취소(50%) 1건 — Toss 부분 취소가 실제로 그 금액만 나가는가 · `orders.refunded_amount` 기록
- [ ] 폰 화면: 등록 위저드 판매 방식 · 내 숙소 예약의 전화/문자 버튼 · 지갑 주의사항

## 🧪 **S-VOUCHERLOCAL** — 이용권·교환권 전체 흐름 로컬 시험 (2026-11-25 · `voucher-full-flow-2026-11-25.test.ts`)
실제 라우트·cron + 라이브 구조 DB + 가짜 카드사·가짜 KT 로 39항목(등록 · 소개 계약 · 카드 구매 · 스캔 사용 · 셀프 취소 · 만료 환불 · 소개비 성숙 · 지급 대상 · PIN·계좌 · 수수료 구분 · 교환권 발송 뒤 환불 차단). 남은 것은 진짜 외부 응답뿐이다:
- [ ] KT 충전 뒤 교환권 1건 딜 구매 → 문자 수신 → `voucher_orders.external_order_id` 가 `u{주문번호}-` 로 시작하는가 → '구매 취소' 가 400 `KT_DELIVERED` 인가
- [ ] 실제 매장 사장님 1명이 카카오로 들어와 첫 PIN → 계좌 등록까지 폰에서 되는가
- [ ] 직접 입점 매장의 다음 주문 `orders.commission_rate` 가 10 으로 찍히는가

## 🧪 **S-PAYOUTGUARD** — 지급·환불 장부 2차 수리 (2026-11-25 · `payout-receivable-guard` · `voucher-partial-refund-ledger` · `admin-role-gate-outside-prefix`)
코드 판정은 로컬 시험에서 끝났다(고치기 전 빨강 → 초록). 남은 것은 실물뿐이다:
- [ ] 다음 실제 지급 주기에 `/admin/payouts` 일괄 승인 1회 — 정상 건이 그대로 승인되는가(응답 `blocked` 0)
- [ ] 첫 실제 환불(셀프 취소 또는 만료) 뒤 `ledger_entries` 에 `voucher_refund` 가 `platform:escrow → user:N` 으로 적혔는가
- [ ] 제한 역할(cs·viewer) 계정을 처음 만들 때: viewer 로 분쟁 승인 403 · cs 로 통과


## 🧾 S-POPBILL — 매장 수수료 세금계산서 팝빌 즉시 발행 (2026-11-26)

**S-POPBILL** — 결재 `docs/decisions/archive/2026-11-25-fee-vat-exclusive.md`(대표 *"팝빌로 할 것 같아"*). 게이트 `fee_invoice_auto_send`(기본 false) · 서버 `popbill_is_test`(기본 true).
1. 팝빌 회원가입(유어딜 사업자) · 연동 신청(LinkID·SecretKey) · 공동인증서 등록 · 포인트 충전(대표) → 어드민 설정 연동 자격 칸에 LinkID·SecretKey 입력
2. `popbill_is_test = true` 인 채로 `/admin/payouts` 연말 리포트 → 수수료 세금계산서 카드 → [초안 다시 만들기] → [팝빌로 발행] — 실패 사유가 뜨면 `worker/utils/popbill-invoice.ts` `popbillTaxinvoice` 수정
3. 성공(테스트 서버 표시) → `popbill_is_test = false` → 1장 실제 발행 → 홈택스·매장 이메일에서 확인
4. 그 뒤 `fee_invoice_auto_send = true` — 다음 달 1일 요약 알림에 "팝빌 자동 발행 N장"

## 🏨 S-VPAID — 이용권 사용분 결제일 기준 유보 (2026-11-28 · 결재 `2026-11-28-stay-next-day-payout`)

| # | 시험 | 기대 |
|---|---|---|
| S-VPAID-1 | 숙소 이용권을 결제하고 8일 뒤 체크인(사용) → 다음 날 이후 첫 정산 생성(월요일) | 그 매장 지급 대기에 그 금액이 잡힌다(종전엔 14일 뒤) |
| S-VPAID-2 | 식당 이용권을 결제 당일 사용 | 결제 후 7일이 지나야 잡힌다(그 전엔 사장님 화면 '기다리는 돈') |
| S-VPAID-3 | 토스 정산 내역의 실제 입금일과 대조 | 지급 대기 생성일 ≥ 토스 입금일(먼저 주지 않는다) |
| S-VPAID-4 | 사용 후 환불(역전) | 차감은 즉시 — 종전과 같다 |

## 📦 **S-SHIPREF** — 배송 공구: 택배 소개비 · 인플루언서 전용 특가 (2026-12-13 · 결재 `2026-12-13-shipping-referral-exclusive-price` · 가드 `shipping-referral-2026-12-13` · `gb-influencer-sessions-2026-12-13`)

⚠️ **입구(`SHIPPING_DEALS_OPEN`)를 켜기 전에** 전부 확인. 🔌 **2026-12-13 추가 — 적립 자체가 스위치 `platform_settings.shipping_referral_enabled`(없으면 꺼짐) 뒤에 있다.** 라이브 실측에서 `SHOPPING_LEDGER_ENABLED` 가 꺼져 있었다 — 그 상태로 적립하면 유어딜이 소개비를 대신 낸다. 시험할 때 둘을 같이 켜고, 조건 ⓑ 대로 끝나면 같이 끈다. 그리고 **`SHOPPING_LEDGER_ENABLED` 가 켜져 있어야** 매장 정산에서 소개비가 빠진다(꺼져 있으면 매장이 소개비만큼 더 받는다).

| # | 시험 | 기대 |
|---|---|---|
| S-SHIPREF-1 | 매장–인플루언서 소개 딜 5% · 인플루언서 링크(`?ref=`)로 택배 상품 30,000원 + 배송비 3,000원 카드 결제 | `influencer_attributions` 1줄 1,500원(배송비 제외 기준) · 원장 `seller:N → influencer:X` 1,500 · `shipping_referral_claims` 1줄 |
| S-SHIPREF-2 | 같은 주문에 웹훅·정합 cron 이 또 돈다 | 적립 **그대로 1줄**(선점 줄 멱등) |
| S-SHIPREF-3 | 이용권 + 택배를 한 주문에(가능하면) | 택배 소개비 **안 붙는다**(이용권 경로만) |
| S-SHIPREF-4 | 결제 직후 cron · 배송 완료 후 7일 전 cron · 7일 뒤(또는 구매 확정) cron | 앞 둘은 `pending` 유지, 마지막에 `available` |
| S-SHIPREF-5 | 배송 전 전액 환불 · 부분 반품 환불 | 전액 → `clawed_back` + 원장 역전 · 부분 → 환불액 비율만 차감 |
| S-SHIPREF-6 | 매장이 그 인플루언서에게 전용 특가 25,000원 설정 → 그 링크로 상세·장바구니·결제 | 상세 "소개 링크 전용 특가" 25,000원 · 결제 금액 25,000 + 배송비 · 다른 인플루언서 링크·링크 없이 들어오면 상시가 |
| S-SHIPREF-7 | 인플루언서 본인이 자기 링크로 구매 | 전용 특가 **안 붙고** 소개비도 0 |
| S-SHIPREF-8 | 딜 안 맺은 사람에게 전용 특가 저장 시도 · 상시가보다 비싼 전용가 | 400 거절 |

## 💳 **S-XCARD** — 교환권 카드 구매 (2026-12-23 · 결정 `2026-12-23-exchange-voucher-card` · 가드 `exchange-voucher-card-2026-12-23`)

| # | 시험 | 기대 |
|---|---|---|
| S-XCARD-1 | 대표 계정(3번)으로 `/vouchers/118?card=1` → 카드로 1,500원 결제 | 교환권 보관함으로 이동 · 1분 안에 문자 도착 · 토스 1,500원 승인 1건 |
| S-XCARD-2 | 완료 화면에서 새로고침 | 추가 청구·추가 발송 없음 |
| S-XCARD-3 | 다른 계정으로 같은 주소 | "이 교환권은 딜로만 살 수 있어요" · 청구 없음 |
| S-XCARD-4 | KT 정산 내역에서 실제 차감액 확인 | 차감액 ≤ 판매가 × (1 - 카드 수수료). 여기서 나온 할인율을 `kt_alpha_purchase_discount_pct` 에 넣는다 |
| S-XCARD-5 | 스위치 ON 뒤 남는 돈이 있는 교환권 상세 | "카드로 N원 결제하기" 버튼이 보인다. 손해인 상품에는 안 보인다 |

## 🏨 **S-STAYPERMIT** 숙소 영업신고 확인 (2026-12-23 · 결정 `2026-12-23-stay-permit-and-demo-stays` · 가드 `stay-permit-2026-12-23`)

| # | 시험 | 기대 |
|---|---|---|
| S-STAYPERMIT-1 | 규칙 전부터 팔던 숙소를 카드로 예약 결제 | 종전과 같이 확정 |
| S-STAYPERMIT-2 | 새 숙소를 서류 없이 예약 시도 | 403 · 카드 청구 없음 |
| S-STAYPERMIT-3 | 서류 제출 → 어드민 확인 → 예약 결제 | 목록에 나타나고 확정 |

## 🔗 **S-STAYICAL** 숙소 달력 연결 (2026-12-23 · 결정 `2026-12-23-stay-ical` · 가드 `stay-ical-2026-12-23`)

| # | 시험 | 기대 |
|---|---|---|
| S-STAYICAL-1 | 진짜 에어비앤비 숙소의 달력 내보내기 링크를 연결 | 에어비앤비에서 찬 날이 유어딜 달력에 "에어비앤비" 로 뜬다 |
| S-STAYICAL-2 | 유어딜 링크를 에어비앤비 달력 가져오기에 넣고 유어딜에서 하루를 막는다 | 에어비앤비가 다시 읽은 뒤(몇 시간) 그 날이 막힌다. 걸린 시간을 적는다 |
| S-STAYICAL-3 | 유어딜에서 그 방을 카드로 예약 결제 | 확정되고 그 날이 내보내기 링크에 실린다 |
| S-STAYICAL-4 | 예약을 만든 뒤 에어비앤비에서 같은 날을 막고 결제 | 409 · 카드 청구 없음 |
