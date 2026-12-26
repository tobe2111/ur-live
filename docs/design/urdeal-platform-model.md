# 유어딜 플랫폼 모델 (UR Deal Platform Model) — 마스터 SSOT

> 작성: 2026-07-02 · 출처: 대표 지시 ("링크샵뿐 아니라 유어딜 전반의 모든 것을 고려해 최대한 빠짐없이")
> 상태: **설계/전략 SSOT (살아있는 문서)** · 새 세션은 이 문서로 전체 그림을 잡는다.
> ⚠️ **모든 수치(%·기간·금액)는 "기본값"이며 어드민 대시보드(`platform_settings` 등)에서 언제든 조정 가능.** 이 문서는 *구조와 관계*를 고정하고, *값*은 고정하지 않는다.
> 🔗 유어샵 상세 드릴다운은 [linkshop-role-model.md](./linkshop-role-model.md).

---

## 🧭 한 줄 정의 (2026-07-08 대표 확정 — 제품 정체성)

**유어딜 = 쇼핑 공구의 "벤더/에이전시 중개 모델"을 오프라인 매장 이용권으로 옮긴 것.**

| | 쇼핑 공구 (기존) | 유어딜 (오프라인) |
|---|---|---|
| 조율자 | 벤더 | 에이전시 |
| 조율 | 브랜드 ↔ 인플루언서 | 매장 ↔ 인플루언서 |
| 판매물 | 상품 | **이용권** |
| 수령 | 택배 | **QR 방문** |
| 마진 | 브랜드 promo 를 벤더·인플 분배 | 매장 promo 를 에이전시·인플 분배 |
| 플랫폼 몫 | — | 판·정산·QR·자동화 **인프라 5%** (중개 수수료 무관) |

구조가 **1:1**. → **쇼핑 벤더·중개인들이 유어딜의 준비된 에이전시 풀**(구조 이해·인플 네트워크·엑셀 정산 고통 다 앎). 유어딜은 그들에게 "쇼핑으로 하던 걸 오프라인 이용권으로, 정산은 자동으로"를 제공. **경쟁이 아니라 이식.** → **쇼핑 상품 기능은 유어딜에 안 둔다**(그들과 같은 판이 되면 정체성 흐려짐; 오프라인 이용권 하나로 선명해야 넘어옴). 🔄 **2026-12-12 대표가 일부 뒤집음** — *"B로 해볼까. 누가파는지는 1,3을 할 것 같고. 기간 한정 특가 형식 공구."* ⇒ 택배 상품의 **기간 한정 특가 공구(배송 공구)** 를 홈과 섞지 않는 별도 화면(`/shipping-deals`)으로 연다. 판매자는 브랜드 직접 입점 · 인플루언서/대행사 소싱. 상시 쇼핑몰(쇼핑 탭)은 여전히 숨김. 결재 `docs/decisions/2026-12-12-shipping-group-buy.md`. 재원 원칙: ~~유어딜 5%는 어떤 커미션도 안 건드림(07-08)~~ → **2026-09-07 폐기.** 현행 = 수수료 안에서 부담 + 예산 아비터 캡(§5-3 ⭐ 2026-09-07).

---

## 0. 설계 원칙 (전 서비스 공통)

1. **역할이 표현을 정하고, 경제 엔진은 공통(stack)** — 한 사람이 여러 모자를 써도 각 행위(추천/판매/영입/구매)가 독립적으로 적립·정산된다.
2. **수치는 데이터, 구조는 코드** — 요율/기간/한도는 `platform_settings`에서 주입(어드민 조정). 코드엔 *기본값(박제)*만.
3. **서비스 분리 절대** — 유어딜 공구(소비자) · 공구 서비스(운영자 몰) · 유어애즈(마케팅). 한쪽 작업이 다른 쪽에 새지 않게 (플래그·네임스페이스 격리).
   🧨 **2026-10-11 도매몰(유통스타트)은 코드에서 철거됐다**(대표 *"도매몰 잔해들은 아예 다 삭제해줘"*) — 아래 §1 참조.
4. **모든 클릭은 거래로 수렴** — "죽은 클릭"(담았는데 안 보이는 핀, 유도했는데 막다른 골목) 0. 발견→어트리뷰션→전환→정산 루프가 끊기지 않게.
5. **신뢰가 전환을 만든다** — 사업자 인증·전자상거래법 표시·안전결제(에스크로)·투명 정산이 소비자 신뢰의 토대.

---

## 1. 서비스 지도 (3-서비스 — 도매몰은 2026-10-11 철거)

> 🧨 **2026-10-11 — 도매몰(유통스타트) 철거 완료.** 대표 *"도매몰 잔해들은 아예 다 삭제해줘"*.
> 삭제: 라우트 마운트(`mount-wholesale.ts`) · 화면 전부(`/wholesale/*`·`/supplier/*`·어드민 도매 밴드 3개) ·
> `features/supply` 의 도매 라우트 50파일 — 합 **177파일**. 계획·경계: `wholesale-teardown-plan.md`.
> **머니 게이트는 실측으로 닫혔다**: 예치금 172,800원의 주인(`sellers.id 5·13`)이 **존재하지 않고**,
> 충전요청 2건은 전부 confirmed, 미지급 정산 1건은 테스트 주문과 같은 시각(2026-06-29)이다
> ⇒ 남의 돈이 아니라 테스트 한 번의 잔재(대표 2026-08-03 *"아예 사업을 안했거든"* 과 일치).
>
> 🔴 **남긴 것 — 지우면 소비자가 깨진다**(가드 `wholesale-teardown-2026-10-11.test.ts` 가 고정):
> ① 정산 엔진 4파일(`supply-settlement`·`supply-visibility`·`wholesale-deposit-core`·`supplier-withdrawal-core`)
> — 소비자 **주문확정·환불·cron** 이 직접 부른다 ② `computeWholesaleOnly`(겸업 lock-out) ·
> `loadPlatformCommissionPct`(어드민 상품) ③ buyer 풀 6 · maker 풀 4(**유어애즈 워커가 쓴다**) ·
> 몰 인프라(위 공구 서비스) ④ **DB 테이블 전부**(회계 증빙 — 노출만 끊었다).
>
> ⚠️ **코드 밖에 남은 것**(대표 판단): `role='wholesale'` 어드민 계정 **4개**(2026-10-12 소프트 삭제 · **역할 자체는 2026-11-17 코드에서 폐지** — `RETIRED_ADMIN_ROLES`, 로그인·refresh·RBAC 전면 차단) ·
> `utongstart.com` 도메인(두 Pages 프로젝트 어디에도 안 붙어 있다 — 실측) · `ur-wholesale` Pages 프로젝트.

| 서비스 | 정체성 | 행위자 | 도메인 | 코드 경계 |
|---|---|---|---|---|
| **🎟️ 유어딜 공구** (소비자) | 공동구매·이용권·교환권·동네딜·쇼핑 (딜포인트/결제) | 유저·인플루언서·매장 업주·중개사·운영 | `urdeal.kr` (2026-07-20 이전, 구 `live.ur-team.com`=영구 301) | `features/{group-buy,community-group-buy,curator,products,vouchers,...}` |
| **🏪 공구 서비스** (운영자 SaaS) | **공구 운영자에게 자기 이름의 판을 준다** — 매장 업주가 몰을 열고 픽업 공구를 판다. 🟡 **운영자 0명 · 열린 몰 0개**(`consumer_path=0` fail-closed, 실측 2026-10-11: 몰 3개 중 열린 것은 `test` 하나) → **제품 공구 확장 결정 대기**(대표 2026-10-11 *"유어딜에서 제품 공구 서비스 확장할 때 필요하려나?"*) | 공구 운영자(매장 업주)·소비자·운영 | `urdeal.kr/{몰슬러그}` | `features/mall/**` · `wholesale_malls` 테이블 · `MallHomePage` · `App.tsx /:mallSlug` · `worker/utils/mall-*` |
| **📣 유어애즈** (마케팅) | 광고·자동입찰·부정클릭방지·통합실적 | 광고주(매장/셀러)·운영 | `/ads` | `features/marketing`, urads-* 문서 |

> 🆕 **2026-08-03 — 공구 서비스를 지도에 추가**(대표 확인). 그 전까지 이 표는 3-서비스였고
> 도매몰을 여전히 *"B2B 도매"* 로만 적어 두었다. 그래서 2026-08-03 세션이 **공구 서비스의 오픈 차단
> 항목(미수령 고지·브랜딩·실결제)을 "유어딜 일"로 대표에게 보고**했다 — 서로 다른 서비스의 할 일이
> 한 목록에 섞였다. 전환 근거: [operator-mall-saas-gap.md](./operator-mall-saas-gap.md).
>
> 🔑 **세션 규칙**: 작업·보고 전에 **"이건 넷 중 어디인가"** 를 먼저 밝힌다.
> 특히 헷갈리기 쉬운 짝 — *유어딜의 이용권*(소비자가 즉시 구매) ↔ *공구 서비스의 픽업 공구*(운영자가
> 자기 몰에서 파는 것). 코드가 둘 다 `group_buy_*` 라고 부르지만 **서비스가 다르다.**

> 🏁 **2026-08-02 대표 확정 ⑦ — 메디스타트는 유통스타트와 함께 접는다.**
> **DB 행은 삭제하지 않는다**(라우트 철거로 자연 비활성). 활동이 있었다면 문의가 올 것이고 그때 대응한다.
> ⇒ **활동 조회 시도는 종료**. 세션이 "메디스타트에 거래가 있었나"를 다시 파지 말 것.
> 🏁 **① 브랜드**: P0 는 **유어딜 우산 유지**(`urdeal.kr/{몰}` + powered by 유어딜).
> 별도 브랜드·도메인은 **파일럿 통과가 해금 조건**인 백로그다 — 지금 아무것도 막지 않는다.

### 🏬 운영자 몰 (2026-08-01 신설 — 유어딜 공구 **안**의 새 표면)

**별도 서비스가 아니다.** 유어딜 공구의 **소비자 결제 레일 위에** 얹힌 *운영자별 상점 표면*이다
(도매몰의 **예치금** 레일과 무관 — 그 격리는 `mall-no-deposit.test.ts` 가 값으로 고정한다).

| 축 | 내용 |
|---|---|
| **주소** | `urdeal.kr/{슬러그}` — 경로 기반. 호스트가 몰에 매핑되면 **호스트 단독 결정**(하이재킹 차단) |
| **개방 조건** | `wholesale_malls.consumer_path = 1` **인 몰만**. 기본 0 = fail-closed ⇒ **도매몰은 안 열린다** |
| **돈** | 소비자 카드결제(`orders` + Toss). **유어딜 5% 불변**, 나머지는 운영자 |
| **경계** | 본진에 **입구를 만들지 않는다**(대표 확정 ⑤) — 진입은 운영자가 뿌린 링크뿐 |
| **코드** | `shared/mall/**` · `features/mall/**` · `worker/utils/mall-{consumer,ssr-meta}.ts` · `pages/MallHomePage` |

> 🔴 **본진↔몰 판별자**: 본진 = `COALESCE(mall_id,1) = 1` / 몰 = `mall_id = :id`(신규 ≥ 3).
> `mall_id IS NULL` 은 **쓰지 않는다** — `DEFAULT 1` 이라 기존 행이 전부 1 이고 NULL 은 0건이다.

> 이 문서의 **주 대상은 유어딜 공구(소비자)**. 도매몰·유어애즈는 인접 서비스로 §12에서 관계만 정리(각자 별도 SSOT 문서 보유).

---

## 2. 행위자 전체 매트릭스 (누가 · 무엇을 · 무엇으로 성과)

### 2-1. 소비자 서비스 행위자

| 행위자 | 정의(코드 실체) | 핵심 Job | 성과 지표 | 경제(기본값·어드민 조정) |
|---|---|---|---|---|
| **일반 유저** | 회원가입 누구나 (`users`+handle, 유어샵 자동생성) | 딜 발견·구매, 친구 추천/초대 | 딜 적립·절약, 초대·추천 수익 | ~~핀 어필리에이트 2%~~ ~~초대 보상 1,000딜~~ **둘 다 종료(2026-08-22/23 대표 "심플하게")** |
| **인플루언서** | 판매승인 셀러 `seller_type='influencer'` | 팔로워에 **추천** | 매장과 맺은 **딜 %**(매장 부담) | 🛑 추천 자동분 2%·매장영입 2%·이용권 사용 시 영입 셰어 20% **전부 폐지**(2026-08-30 · 09-16 · 10-10). 소개 수익은 매장이 정한 딜 % 하나뿐 |
| **매장 업주** | 사업자 유저 `seller_type='store_owner'` | **본인 상품/이용권** 판매 | 판매액·현금 정산 | 판매 플랫폼 수수료 **채널별**(2026-08-20 대표 최종): **직접 10% / 중개사 경유 5%**(`seller_meta.store_channel`, 미지정=5% 폴백 · 🏢 2026-11-16 **중개사가 운영사 본인 계정이면 직접 10%** — `PLATFORM_OPERATOR_USER_IDS`) · **1P 0%**(유어딜 직판). 표시·정산 SSOT=`fee-resolver.ts`(authoritative 전환은 게이트) |
| **중개사(대행)** | **셀러 대시보드 계정** + `seller_operators`(operator) — 별도 실체 없음 | 매장 등록·이용권 등록·**코드로** 사장님·인플루언서 매칭(= 쇼핑 벤더의 오프라인판) | 운영 매장 요약(매출 화면 `/seller/analytics` 의 [모든 매장] — 2026-12-23 옛 `/seller/operating` 을 합침 · 매장별·인플루언서별) | 🔑 **2026-09-19 대표 확정 플로우**(아래 §2-1-a): 매장 등록 때 **중개사 몫 % · 인플루언서 상한 %** 를 정하고, **사장님 승계 코드**와 **협업 코드**가 두 매칭을 맡는다. 💸 중개사 몫은 결재 `2026-09-16-broker-payout-model.md` 안 1 — **유어딜이 매장 몫에서 떼어 직접 송금**(`broker-share.ts`, 게이트 `broker_share_enabled` **기본 OFF** = 종전 09-04 규칙 "매장과 장부 밖 직접 거래"). 유어딜 수수료 5% 는 불변. 🛑 영입 1%·24개월 폐지(08-31), `agencies` 실체 삭제(09-04) |
| **에이전시** 🆕 2026-10-11 (1단계) | **별도 계정** `agency_accounts` + 직원 `agency_staff`(관리자/직원) — 회사 **이메일** 가입·로그인(직원 초대) · 🟡 2026-10-26 **카카오로도 만든다 = 혼자 쓰는 계정**(`agency_staff.user_id` 로 손님 계정과 잇기만, 초대 막힘 → **이메일 계정으로 옮기기**로 열린다) | 여러 매장을 맡아 운영하는 대행사(대표 *"에이전시가 대행사잖아. 에이전시로 통일하자"*). 직원을 초대해 함께 쓴다 | 🏠 2026-10-26 **마이 안 '에이전시' 구역**(`/agency` 는 마이로 보내는 문 · 이메일만 있으면 마이 자리에 에이전시 마이 · 깊은 링크 `?atool=`) | 1단계 = 계정·로그인·직원(#1695 머지). **2단계 = 매장 연결** — 사장님이 셀러 화면 `운영자 관리 → 에이전시에 맡기기`에 에이전시 관리자 이메일을 넣으면 요청(`agency_store_links`) → 에이전시 관리자가 수락 → 그 에이전시 직원이 `[운영하기]`로 셀러 화면에 들어간다(관리자가 직원마다 **맡은 매장 전부 / 고른 매장만**을 정한다 — `agency_staff.store_scope` + `agency_staff_stores`, 관리자는 언제나 전부). 또는 에이전시 관리자가 **매장 초대 링크**(`/store/agency/<토큰>`, 에이전시당 하나·30일)를 사장님께 보내면 사장님이 [맡기기] 한 번으로 바로 운영 중이 된다(역할은 언제나 운영자 — 정산 계좌·사업자정보·운영자 관리 불가). 사장님이 언제든 끊으면 다음 요청부터 막힌다. **대신 등록·운영의 유일한 길** — 2026-10-11 대표 *"모두 다 하자"* 로 개인 카카오 계정의 `/store/new` '중개' 등록은 닫혔고(`PERSONAL_BROKER_SIGNUP_DISABLED`, 서버 410), 아직 유어딜에 없는 매장은 에이전시 콘솔 **[매장 대신 등록]**(매장 승인 대기 + 맡김 바로 운영 + 사장님 승계 코드)으로 올린다. 사장님이 맡긴 매장에서 에이전시가 한 변경은 사장님이 `운영자 관리`에서 본다(`agency_store_activity`). 어드민 `/admin/agencies` 에서 목록·정지. 기존 중개 매장 4곳 이전과 몫 규칙 1~3(3단계, 머니 — staging 실결제)은 아직. 결정 `docs/decisions/2026-10-11-agency-model-email-only.md`. 🤝 **2026-10-24 대표 확정 — 한 매장 · 여러 에이전시 · 성과는 이용권 단위로 철저히 분리**(*"사장님 직접 관리와 에이전시 관리가 동시에 … 성과나 이런건 분리가 철저히 되고. 한 매장이 여러 에이전시와 함께 할 수 있는거지."* → 성과=**이용권 단위** · 에이전시는 **자기 것만** · 수수료는 **지금대로(중개 5%)**). 열린 맡김은 (매장, 에이전시) 쌍마다 하나(최대 10곳). 에이전시 좌석으로 만든 이용권에 그 에이전시가 찍히고(`agency_products`, 없으면 사장님 것), **에이전시 좌석은 기본 차단** — 허용목록(자기 이용권 목록·등록·수정·삭제·이용권 설정, 수수료 안내, 사진 올리기) 밖의 셀러 API 는 403, 남의 이용권은 404(`src/worker/utils/agency-product-scope.ts`, 입구 `store-seat-guard`). 콘솔 오늘 숫자·매장 요약도 그 에이전시 이용권 줄의 금액만 센다. 주문·정산·매출 분석·사용처리·임시저장·매장 알림함은 매장 공용이라 **사장님만**(에이전시 판에서 뺐다). 사장님은 맡긴 에이전시를 목록으로 보고(에이전시마다 맡은 이용권 수) 따로 끊는다 — 끊어도 그 에이전시가 만든 이용권 기록은 남는다. 가드 `agency-multi-store-scope-2026-10-24.test.ts` + 주입 12건. 📊 **2026-10-24 2단계(대표 "누가 팔았나 한 화면" · "판매 내역·통계까지")** — 귀속을 **맡은 기간**(`agency_product_periods`: 이용권·에이전시·시작·끝)으로 센다: 판 순간 그 이용권을 맡고 있던 에이전시 몫이라, 사장님이 이미 있는 이용권을 에이전시에 맡기거나(`POST /api/seller/agency-link/assign`) 옮기거나 돌려받아도 그 전 판매는 원래 쪽 성과로 남는다. 사장님 매출 분석에 **누가 팔았나**(사장님 직접 · 에이전시마다 · 소개 링크마다 판매·매출·사용·환불 — `GET /api/seller/agency-link/performance`, SSOT `channel-sales.ts`). 에이전시 콘솔에 **우리 이용권 판매 내역·통계**(`GET /api/agency-console/stores/:sellerId/sales`, 손님 정보·코드 없음)와 **판매 알림**(판매 기록에서 만든다 — 결제 확정 경로·잠금 파일 무접촉, 읽음은 직원마다 `agency_sales_seen`). 맡김을 끊으면 그 에이전시 이용권은 **사장님께 돌아온다**(정책 변경 — 성과는 기간 기록에 남는다). 가드 `agency-channel-performance-2026-10-24.test.ts` + 주입 10건. ⚠️ 2026-09-04 에 일몰된 옛 에이전시(`agencies`·대시보드·커미션)와 **다른 것** — 옛 것은 여전히 죽어 있다(`agency-sunset-final.test.ts`) |
| **유어딜 운영** | 플랫폼(`admin`) | 4부류가 다 거래하게 + 정합·신뢰 | 총 GMV × take rate | 판매 5% + 후원 **15%** (충전 마진은 2026-07-18 충전 종료로 소멸) |

> 🔑 **2026-09-19 대표 확정 — 대행사(중개사) 플로우 (직접 운영 매장도 같은 코드 레일)**
> 대표: *"이걸 최종 플로우로 결정하고 중개사가 끼지 않는 매장 직접 운영도 유사한 형태로 하자."* ·
> *"중개사 몫과 인플루언서들도 각각 협의를 해야하니 커미션 % 를 매번 케이스마다 조정 가능하긴 해야해."*
>
> | # | 단계 | 코드 실체 |
> |---|---|---|
> | 0 | 중개사가 `/store/new` 에서 "중개·대행사에요" 선택 (별도 가입 화면 없음 — 소비자 계정 + 판매자 약관 동의) | 셀러 계정 (별도 실체 없음) |
> | 1 | 중개사가 매장 등록 + **중개사 몫 % · 인플루언서 상한 %** → **사장님 승계 코드** 자동 생성 → 완료 화면에 **승계 링크 고정**(2026-10-10) | `POST /api/seller/stores` → `seller-broker-terms.routes` `finalizeBrokeredStore` · `store_codes(kind='owner_claim')` · `seller_meta.broker_*` · `BrokerHandoffPanel` |
> | 2 | 어드민 매장 승인 (승인 전 등록은 되나 메인 미노출 — 09-16) | `sellers.status` · `approvedSellerProductSql` |
> | 3·4 | 사장님이 링크로 와서 **대행사 조건 확인·동의**(2026-10-10, 서버 재확인·`terms_consents` slug `broker-terms` 기록) → 소유권 신청(등록증 확인·어드민 승인 그대로) → owner | `/store/find?code=` → `GET /store-claims/lookup-by-code` → `submitStoreClaim` → `store-ownership-transfer` |
> | 5 | 중개사(운영자)가 이용권 등록 | 매장 전환 토큰 · 운영자 게이트(`store-actor.ts`) |
> | 6·7 | 중개사·매장이 **협업 코드**(기본 %·승인 필요·상한 사용 수) 발급 → 인플루언서가 링크(`/i/join/:code`) 또는 마이페이지에 입력 → 딜 활성 | `store_codes(kind='influencer')` · `marketing/collab-codes.ts` · `influencer-code-redeem.ts` → `seller_influencer_deals(proposed_by='code')` |
> | 8 | 마이페이지에 **매장 링크**(`/s/{id}?ref=`, 7일 귀속) + 대표 이용권 링크 · 복사·공유 | `/api/influencer-settlement/my-stores` · `SellerPublicPage` ref 캡처 |
> | 9 | 판매 → 딜 % 적립(매장 부담) · 환불 역전 · [게이트 ON 시] 중개사 몫 적립 | `findActiveDealPct` · `creditBrokerShare`(`/join`·`confirm-toss` 대칭) |
> | 10 | 중개사: `/seller/analytics` [모든 매장](옛 `/seller/operating`) 매장별·인플루언서별·내 몫 / 인플루언서: `/influencer/settlement` 딜별 성과 | `GET /api/seller/operating-summary` |
>
> **케이스별 조정**: 코드의 % 는 기본값. 딜마다 `PATCH /api/seller-marketing/deals/:id`(이후 판매분부터, 상대 알림). 상한 = 매장 `influencer_pct_cap` ∧ 90.
> **메운 구멍**: 매장이 제안한 조건 없는 딜을 인플루언서가 수락할 엔드포인트가 0 이었다 → `POST /api/influencer-settlement/deals/:id/respond`.
> **직접 운영 매장**: 같은 협업 코드·딜 조정·성과 화면을 쓴다. 승계 코드·중개사 몫만 없다.
> 가드: `agency-flow-codes-2026-09-19.test.ts` 23건 + 주입 7건.

> **능력 레이어 모델**: 유저 →(사업자등록·판매승인)→ 사업자 유저. 같은 `/u/{handle}`에 기능이 *레이어로 추가*(신분 교체 아님). `seller_type`은 `influencer | store_owner | both`.
> **원천징수**: 사업소득 3.3% / 기타소득 8.8% (`tax-withholding.ts`) — 커미션 지급 시.

> 🌇 **에이전시 완전 일몰 (2026-09-04 대표 확정 — 2026-08-19 축소를 *대체*)**: 대표 *"그 에이전시는
> 없애자. 에이전시 대시보드도 안쓸거야. 더 이상 헷갈리지 말자 다른 세션에서도 그렇고."*
> → `agencies` 를 **행위자 목록에서 뺐다.** 라우트·페이지·API·크론·커미션·가이드까지 **코드에서 삭제**.
> 근거는 실측 — 관계가 전부 0이었다(`agency_sellers` 0 · `store_agency_delegation` 0 ·
> `introduced_by_agency_id` 0 · `agency_store_intro_commissions` 0 = **한 번도 지급된 적 없음**).
> ⚠️ **중개 행위는 사라지지 않았다.** 사라진 것은 *별도 실체*다 — 중개사는 이제 **셀러 대시보드 계정**이고
> 매장과의 관계는 `seller_operators`(owner/operator) 한 줄이다. 설계 SSOT: `store-operator-model.md` §7.
> ⚠️ **재원 오해 금지**: 낮은 요율(5%)은 중개사에게 주는 돈이 **아니다.** 5% 는 온전히 유어딜 몫이고,
> 중개사 비용은 **95%(매장 몫)** 안에서 매장이 직접 낸다 — 유어딜 정산에 등장하지 않는다.
> **라이브커머스 영구중단**(`LIVE_COMMERCE_SUSPENDED`) → 인플루언서 주 수익축 = **추천·영입**(방송 아님).

> 🏪 **매장 운영 주체 분리 (2026-08-19, 2단계 구현)**: 한 계정이 **여러 매장**을 운영할 수 있다
> (`seller_operators(seller_id, user_id, role)` — owner/operator). 셀러 대시보드 상단 **매장 전환 셀렉터**
> (2곳 이상일 때만 노출)로 오가고, 소유자는 `/seller/operators` 에서 운영 권한을 주고 **언제든 회수**한다.
> **매장 실체(사업자번호·정산계좌·주문·리뷰)는 `sellers` 행에 그대로 남고 운영 권한만 관계로 뺐다**
> — 그래야 중개자가 올린 매장을 사장님이 이어받을 때 계정 양도가 아니라 권한 변경이 된다.
> 🔐 보안 급소는 **토큰 발급 한 곳**(`POST /api/seller/stores/:id/token`) — 셀러 라우트는 토큰의
> `seller_id` 로 자동 스코프되므로 그 검사가 뚫리면 IDOR 이다. 💰 정산 귀속은 **불변**.
> SSOT: `store-operator-model.md` §4.

> 🪑 **소유권 승계 (2026-09-09, 3단계 구현)**: 중개자가 대신 올린 매장의 **주인 자리**를 사장님에게
> 넘긴다. 입구는 둘 — 어드민 지정(`POST /api/admin/stores/:id/owner`, 화면 `/admin/store-owner`) ·
> 사장님 신청(`POST /api/seller/store-claims`, 화면 `/store/find`) → 어드민 승인. 둘 다 SSOT
> `store-ownership-transfer.ts` 하나만 부른다.
> 🩸 **이게 없어서 매장이 잠겨 있었다**: `/store/new` 매장은 주인이 `seller_operators.role='owner'`
> 로만 표현되는데 **그 행을 만들 수 있는 사람이 아무도 없었다** — 주인 없는 매장엔 정산 계좌를
> 넣을 사람도 없다(라이브 매장 14 가 그 상태였다).
> 🔑 **영입 보상은 승계에도 그대로 간다**(`introduced_by_*`·`referral_bonus_until` 무접촉) — 관계가
> 끊기면 수입도 끊긴다고 하면 중개자가 사장님을 플랫폼에서 숨긴다.
> 🔒 이전 주인 몫이 남아 있으면 **막고**, 마감(`/api/admin/payouts/handover-closeout`)을 먼저 하게 한다.
> SSOT: `store-operator-model.md` §8.

> 🏬 **프랜차이즈 지점 (2026-10-17 대표 확정 — "응응 다 해줘")**: **규칙 하나 — 모든 건 지점 단위이고, 그 지점의
> 주인이 정한다.** 지점 = `sellers` 행 하나(사업자번호·계좌·정산·확인코드·리뷰가 지점마다). 직영점은 본사가 주인,
> 가맹점은 점주가 주인이고 본사는 점주가 들인 **운영자**다(`seller_operators`). 에이전시가 영업해 온 지점도 같은
> 규칙 — 운영자가 하나 더 붙을 뿐이고, 수수료 채널(직접 10%/중개 5%)은 *누가 데려왔나*로 지점마다 정한다.
> **브랜드(`store_brands` + `store_brand_members`)는 보여 주기용 묶음**이다 — 정산은 브랜드에 안 붙는다.
> (2026-10-18 예외 하나: 아래 **브랜드 전 지점 사용**이 켜진 이용권은 같은 주인 지점의 *사용 처리*를 받는다.) 넣는 건 브랜드를 만든 사람이 **운영할 수 있는 지점만**, 빼는 건 그 사람 또는 **지점 주인**(주인이 늘 이긴다),
> 한 지점은 브랜드 하나. 편의 기능: 지점 일괄 등록(같은 `POST /api/seller/stores` 를 한 곳씩) · 이용권 다른 지점에
> 복사(`POST /api/seller/products/:id/copy-to/:sellerId` — 같은 등록 함수 `createSellerProduct`, 지점 고유 정보는
> 대상 지점 프로필로) · 브랜드 페이지 `/brand/:slug`(가까운 지점부터) · 이용권 상세 "다른 지점 N곳 보기".
> 매장 목록 상한 50/20 → 500(바인딩 한도는 조각으로, `d1-in-chunks.ts`). 💰 돈 이동 0.
> 🏷️ **브랜드 전 지점 사용 (2026-10-18 대표 "응 진행해줘" — 1·2단계)**: 이용권마다 고른다(`product_supply_meta.brand_wide_use`,
> 기본 꺼짐). 받아 주는 지점 = **판 지점과 주인이 같고** 정산 가능 상태(`approved`·`active`)인 같은 브랜드 지점 —
> 사실상 직영 체인. 판정은 **사용하는 순간마다** 다시 한다(SSOT `worker/utils/brand-wide-redeem.ts`, 주인 판정은
> `resolveStoreOwnerUserId` 의 SQL 판). 세 사용 경로가 전부 그것을 부른다: 카운터(`/:code/use` — 형제 지점 id 를 넘겨
> **CAS 안에서 비밀 재대조**) · 사장님 스캔·카카오 챗봇(`voucher-seller-redeem`) · 손님 셀프(`self-redeem-gate` —
> scan_only 지점 제외). 켜는 사람은 판 지점 주인만(`GET/PUT /api/seller/products/:id/brand-wide`). 💰 **정산은 판 지점
> 그대로**(원장 merchant = `voucher.seller_id`) — 같은 주인의 주머니라 돈 이동 0.
> 🏷️ **3단계 — 점주가 다른 가맹점끼리 (2026-10-18 대표 "결재해줄게" + ①②③ 권장안 · 게이트 뒤, 기본 OFF)**:
> 게이트 `platform_settings.brand_cross_owner_redeem_enabled` 가 켜지면 같은 브랜드의 **주인 다른 지점**도 받는다.
> ① 받는 지점 주인이 "다른 점주 이용권 받기"를 켠 곳만(`seller_meta.brand_cross_owner_accept`, 주인만 바꿈 —
> `GET/PUT /api/seller/cross-owner-accept`) ② 판매 때 소개비·중개 몫이 이미 나간 이용권은 제외(같은 주인 지점에서만)
> ③ 수수료는 쓴 지점의 채널 요율. 💰 **정산은 쓴 지점**: 사용 순간 `voucher_redeem_stores` 에 받은 지점을 적고
> 두 레일이 같은 기록을 읽는다(Rail B 원장 `settlementMerchantFor` · Rail A 주간 `REDEEM_STORE_SETTLEMENT_SQL`,
> SSOT `worker/utils/brand-cross-owner.ts`). 정산은 게이트를 다시 안 본다(사용 순간의 사실). ⚠️ 손님 셀프 사용은
> 잠금 파일이라 아직 다른 점주 지점을 못 쓴다(fail-closed — 이용권 id 없음). 검증 절차 S-BRANDX.

### 2-2. 도매(B2B) 행위자 — §12 참조
- **판매사** (도매가로 사입해 재판매, `sellers.is_distributor=1`)
- **제조사** (도매몰에 상품 공급, suppliers)
- ~~**도매 어드민** (`admin role='wholesale'`)~~ — 🪦 2026-11-17 역할 폐지(`src/shared/admin-roles.ts` `RETIRED_ADMIN_ROLES`)

---

## 3. 상품·콘텐츠 종류 (소비자)

| 종류 | 정의 | 식별 | 라우트 | 경제 |
|---|---|---|---|---|
| **이용권** | 할인가로 즉시 구매 → 매장에서 QR/PIN 사용 (식사·미용·숙박·액티비티) | `category ∈ {meal,beauty,stay,etc}_voucher` | `/vouchers`, `/vouchers/:id` | 3P 5% |
| **생활 이용권** 🏠 | **방문형** — 업체가 집으로 온다(이사·입주청소·에어컨 청소·인테리어). 기사가 현장에서 사장님 앱으로 손님 QR 스캔. 청소·에어컨은 평수·대수별 정찰가 이용권, **이사는 할인권**(견적에서 차감, 견적은 업체가 산정 — 정가를 지어내지 않는다) (2026-10-20 대표 확정 — "이사로 고객을 잡고 청소·에어컨으로 수익") | `category = home_voucher` (SQL 목록은 `VOUCHER_CATEGORY_SQL_IN` SSOT) · **업종(2차)** 이사·청소·방역·소독·수리·설치·간판 = `product_supply_meta.life_subcat`(SSOT `src/shared/life-deal-subcat.ts`, 사장님이 등록 때 고름 — 2026-10-25) | `/pass/:id`, 홈·지도 칩 '생활' + 그 아래 업종 칩 | **3P 20%** — 2026-10-20 대표 확정 *"20% 받자. 생활은."* 하청 대신 **중개 + 높은 수수료**(분쟁·허가·세금은 업체, 마진은 수수료). 적용 = 생활 파트너 셀러의 매장별 수수료(`sellers.commission_rate`)를 어드민에서 20% 로 설정(카테고리 단위 자동 요율은 없다 — 만들려면 머니 경로) |
| **생활 견적 요청** 🏠 | **숨고식 견적 매칭** — 손님이 카테고리별 요청서(**가게**: 간판 제작·교체 · 가게 인테리어 · 방역·소독 · 주방 후드·덕트 · 가게 시설 수리 · 냉장·냉동 설비 · 가게 에어컨 · 매장 정기 청소 · 배수구·정화조 / **숙소**: 청소·침구 · 수영장·온수 설비 / **집**: 이사 · 입주청소 · 에어컨 청소 · 인테리어·리모델링 · 줄눈·탄성 · 해충 방역)를 올리면 그 카테고리·지역을 고른 사장님에게 알림톡 → 사장님이 **참여권**(카테고리별 장수 · 어드민 조정 기본값 1장)으로 견적(금액 선택) → 선착순 5명 → 손님이 고른 한 곳과만 연락처 공개. 사장님이 없는 지역의 요청은 보관했다가 그 지역 사장님이 생기면 보낸다. 같은 사장님이 생활 이용권도 판다 (2026-10-24 대표 확정). **제휴 업체**(2026-10-25 — 간판 제휴사): 카테고리마다 한 매장을 어드민 `home_service_partners` 로 지정하면 그 카테고리 요청을 **지역과 무관하게** 받고 참여권 없이 견적(손님 화면 '유어딜 제휴'). 2026-10-25: 사장님(식당·숙소) 항목을 앞에, 요청서는 오늘의집 흐름(질문 하나씩 · 로그인은 맨 끝 · 상세 주소는 고른 업체만). 간판·인테리어·수리·냉장 설비는 현장 사진(선택), 업체가 없는 카테고리는 '업체 모집 중' | `home_service_requests`·`home_service_quotes`·참여권 원장 `home_service_credit_tx` (규칙 SSOT `src/shared/home-service.ts`) | `/life` · `/life/request/:category` · `/life/requests` · `/life/pro` · `/life/biz/:id`(업체 소개 — 연락처 없음) | **참여권 판매**(사장님 카드 충전 — 묶음 5장 5,000원 등, 어드민 조정) · 가입 무료 3장 · 손님 취소/48시간 미열람 시 반환. 충전 게이트 `home_service_charge_enabled`(staging 실결제 후) |
| **전화 예약형 이용권** 📞 | 이용권의 한 **예약 방식**(2026-11-23) — 숙소·헬스·뷰티처럼 날짜를 잡아야 가는 것. 구매(QR) → 손님이 매장에 전화해 날짜 확정 → 현장 QR → 사용 시점 정산. 유어딜은 자리를 약속하지 않고 날짜는 적어만 둔다(전날 앱 알림). 손님 번호는 동의 + 방문 다음 날까지만 사장님에게 보인다 | `product_supply_meta.call_booking='1'` · `voucher_visit_plans` | 손님: 지갑 QR 창·결제 완료 / 사장님: `/seller/bookings?tab=call` · API `/api/visit-plans/*` · `/api/seller/visit-plans` | 이용권과 동일(머니 경로 무접촉) |
| **교환권** | 기프티콘·KT 등 즉시 교환권 | `deal_only=1` | `/vouchers`(딜 · 카드는 조건부, 기본 꺼짐: 2026-12-23 `exchange-card.ts`), 카탈로그 | 3P 5% / 공급자 정산 |
| **외부 공급처 상품** 🔌 | 바깥 회사 시스템에서 받아 오는 이용권(첫 공급처 = **온다 숙박**, 2026-12-14 대표 *"응 한번 만들어봐"*). 손님에겐 이용권과 같다(사서 쓴다) — 다른 것은 **세 칸**뿐: 사용 처리·남은 수량·환불 규정을 공급처가 갖는다. 공급처마다 `SupplierProfile` 로 선언, 새 공급처는 `registry.ts` 한 줄. **1단계(지금) = 정보·날짜별 최저가를 사이드 테이블에 받아 두기만** — 소비자 노출·결제·예약 없음, 키 없으면 가짜 데이터. 돈 구조는 계약 뒤 결정 | `external_supply_listings`·`external_supply_prices` (SSOT `worker/utils/external-supply/`) · 기존 교환권(KT)은 이 틀 밖(동작 중 머니 경로라 미이전) | 어드민 `/api/admin/external-supply/*` (소비자 표면 없음) | 미정(계약 뒤) · 설계 `docs/design/external-supply-onda.md` |
| **동네딜** | 내 주변 로컬 공동구매 딜 (지도+리스트) | 지역태그 + voucher category | `/group-buy`, `/restaurant-map`(홈 `/`) | 3P 5% |
| **공동구매(공구)** | 즉시판매 단일가 모델(이름만 공구, 최대 tier 할인 즉시적용) | `group_buy_*` | `/pass/:id` | 3P 5% |
| **픽업 공구** 🏪 | **공구 서비스(운영자 몰)의 주력** — 운영자가 기간·특가·픽업일을 걸어 자기 몰에서 판다. **인원 무관**(목표는 표시용) | `product_supply_meta` `gb_*` 세션(`mode/price/deadline`) + `products.mall_id` | `urdeal.kr/{몰슬러그}`, `/{슬러그}/p/:id` | 3P 5% (+ 운영자 promo) |
| **커뮤니티 공구** | 유저 제안형 공동구매 (수요신호) | `community-group-buy` | `/community-group-buy/*` | — (`COMMUNITY_PROPOSAL_HIDDEN` 꺼짐) |

> 🔴 **"공동구매"라는 말은 이 레포에서 네 가지를 가리킨다 — 그리고 라이브의 둘은 인원과 무관하다.**
> (2026-08-14 대표 *"지금 공동구매 정의도 잘 된거야?"* 에 대한 실측 정리)
>
> | 무엇 | 서비스 | 인원이 가격을 바꾸나 | 상태 |
> |---|---|---|---|
> | 이용권 공구 (`/pass/:id`) | 🎟️ 유어딜 | **아니오** — 즉시 단일가(2026-05-30 A2) | 라이브 |
> | 픽업 공구 (`/{몰슬러그}`) | 🏪 공구 서비스 | **아니오** — 기간 한정 특가. `resolveGbPricing` 은 `target` 을 읽지 않는다 | 라이브 |
> | 커뮤니티 공구 | 🎟️ 유어딜 | 목표 개념 있음(수요신호) | **꺼짐** |
> | B2B 발주 | 🏭 도매몰 | 해당 없음 | 라이브 |
>
> ⇒ **라이브에서 "공동구매"가 실제로 뜻하는 것은 "기간/조건이 붙은 할인 판매" 두 종류다.**
> 소비자 문구는 이 사실에 맞춰 이미 정직화돼 있다(2026-06-16 — *"N명 모이면 할인"* 제거, 
> *"N명 함께 구매 중"* 은 사실 진술이라 유지). **그 정직함은 되돌아갈 수 있으므로 가드로 고정한다**
> (`scripts/check-groupbuy-headcount-claim.mjs`).
>
> ⚠️ 이름을 바꾸자는 제안이 아니다 — 이름(`공동구매`)은 대표 결정으로 유지 중이고, 경제만 즉시판매다.
> 여기서 고정하는 것은 **"이름과 경제가 다르다"는 사실을 다음 세션이 알고 시작한다**는 것뿐이다.

| **일반 상품(쇼핑)** | 일반 이커머스 상품 | `exclude_deal_only` | `/browse`, `/products/:id` (탭 잠정숨김 `SHOPPING_TAB_HIDDEN`) | 3P 5% / 1P 0% |
| **숙소(stays)** | **영업신고 확인이 끝난 숙소만 노출·판매**(2026-12-23, SSOT `shared/stay-permit.ts` · 어드민 `/admin/stays` 영업신고 확인 탭 · 예시 숙소는 내림). **다른 예약 앱과 달력 연결**(iCal 양방향, 2026-12-23, SSOT `worker/utils/stay-ical.ts`: 다른 앱에서 찬 밤은 따로 두고 빼서 센다). 판매 방식 둘(2026-11-24 결재 — 사장님이 등록 때 고른다): **먼저 판매**(기본 · 평일권/주말권을 먼저 사고 날짜는 매장과 따로, 유효기간 3·6·12개월 필수) / **날짜 지정**(달력 예약형) / 둘 다. SSOT `shared/stay-sale-mode.ts`. 날짜 지정은 사기 전(객실·날짜·달력)만 숙소 전용, 산 뒤(이용권 행·지갑 QR·스캔 체크인·사용 시점 원장)는 이용권과 같은 뼈대(2026-10-25, 게이트 `stay_voucher_unify_enabled`). **숙소는 기간이 지나면 환불이 아니라 이용 처리다(2026-11-25 대표 — 일반 이용권의 '만료 미사용 자동 환불' 과 반대)**: 날짜 지정은 체크아웃이, 먼저 판매는 유효기간이 지나도록 안 썼으면 **이용한 것으로 마감 + 사장님 정산**(`cron/stay-no-show.ts`, 만료 환불은 숙소 이용권을 전부 뺀다). 기간 안의 미사용 숙박권은 손님 취소로 전액 환불. **환불은 숙소 경로로만**(손님 숙소 취소 · 어드민 숙소 환불 · 만료 환불) — 일반 주문 환불은 숙소 주문을 거절한다. **에이전시 좌석**도 자기 숙박권의 숙소 정보·객실·달력을 올릴 수 있다(예약 목록·사용 처리는 사장님, 2026-11-25) | `stays` + `vouchers.stay_booking_id` | `/stays`, `/stays/:id` | reserve-before-charge |
| **디지털** | 다운로드/코드형 (보관함 발급) | `digital` | `/my/digital` | — |
| **선물(gifts)** | 교환권 선물하기 | `gifts` | `/gift/claim/:token` | — |
| **체험 캠페인** | 무료 응모→공정추첨→**0원 체험권**(매장 자기부담) → QR 사용·성과 리포트 (2026-07-12, PR #499 draft) | `experience_campaigns` + `vouchers.is_experience=1` | `/experience` | **비정산** — 정산·커미션·5% 무관(원장 amount>0 게이트 우회) |
| **상권 쿠폰** | B2G 영수증 페이백 — 참여점포 영수증 등록→검수→**무상 쿠폰**(예산 재원)→상권 내 자유 사용(사용 시점 매장 귀속)→매장 정산(수수료 0) (2026-07-13) | `district_campaigns/stores/receipts/coupons` — **병렬 엔티티(vouchers 무접촉·retrofit 금지, 대표 확정)** | `/district/:slug`, `/district/my` | **무상·비결제** — 딜/유어딜 5%/전금법 유상선불과 구조 분리. 만료=소멸 |
| **배송 공구** | 택배 상품에 **기간 한정 특가 공구 세션**(`gb-session`)을 얹은 것 — 새 상품 타입 아님. 판매자 = 브랜드 직접 입점 · 인플루언서/대행사 소싱 (2026-12-12 대표 확정, 결재 `2026-12-12-shipping-group-buy.md`) | 일반 상품 + `product_supply_meta.gb_*` · 판정 `shared/shipping-deals.ts` | `/shipping-deals` (입구 `SHIPPING_DEALS_OPEN`) · `/products/:id` | 3P 수수료(쇼핑과 같음) · 특가 청구 `loadGbOrderPricing` · **소개비 = 매장–소개자 딜 %(이용권과 같은 장부, 매장 부담, 배송비 제외, 배송완료+반품창 뒤 확정 — `shipping-referral.ts`, 커미션 축 `store_deal`)** · **소개자별 전용 특가**(`gb_influencer_sessions`, 매장이 딜 맺은 소개자에게만) — 2026-12-13 · 🚧 **이용권과 한 목록에 안 뜬다**(2026-12-14 대표 *"이용권이랑 같이 뜨면 안돼"* — 유어샵 핀·매장 페이지·찜·홈 수동 섹션에서 제외, SQL `notShippingProductSql`) · 🔎 **상품별 외부 검색 노출**(`product_supply_meta.search_noindex`, 끄면 noindex + sitemap 제외 — 모든 상품 공통, `shared/search-visibility.ts`) 판매자 화면: 매장 전용 대시보드에서도 택배 상품이 있는 매장(브랜드)에만 「택배 상품」 메뉴(`/api/seller/gb/shipping-summary`, 2026-12-14). |
| **경매/펀딩/타임딜** | 보조 커머스 메커니즘 | `auction`/`funding`/`timedeal` | — | — |

> ⚠️ **종류 판별 SSOT**: `deal_only===1`(교환권) + `isVoucherCategory(category)`(이용권). `group_buy_status`로 종류 판별 금지(수명주기 전용).
> 🏷️ **명칭 SSOT**: 이용권(구 식사권/공구권 폐기) · 교환권 · 동네딜 · 유저/사업자 유저. "인플루언서/큐레이터/셀러"는 코드 식별자로만, 사용자-가시엔 유저/사업자 유저.

---

## 4. 표면(라우트) 지도 — 행위자별

### 소비자 (다크/화이트 테마)
- **발견**: `/`(동네딜 지도) · `/shipping-deals`(배송 공구 — 2026-12-12, 입구 스위치) · `/vouchers`(이용권+쇼핑) · `/group-buy`(동네딜) · `/browse`(쇼핑,숨김) · `/search` · `/blog` · **`/local/:code`(상권관 — B2G 상권 패키지 지역 랜딩, 2026-07-04)** · `/pet/busan`(부산 애견 동반 안내 — 관광공사 정보 + 우리 이용권, 검색 착지, 2026-12-23)
- **상세/구매**: `/vouchers/:id` · `/pass/:id`(2026-09-16 정본 — 옛 `/group-buy/:id` 는 영구 301) · `/products/:id` · `/stays/:id` · `/checkout` · `/points/charge`
- **유어샵**: `/u/:handle`(단일화 — **손님 화면 하나뿐**, 주인이 봐도 같다) · **`/u/me/manage`(관리 — 이름·소개·주소·SNS·흐르는 문구·핀 순서, 2026-09-28 대표 확정 e3 로 손님 화면에서 분리)** · `/u/me`(본인) · `/u/me/add`(핀 추가) · `/influencer/settlement`(소개비 — 2026-12-23 부터 하나. `/creator`·`/u/me/earnings`·`/user/affiliate` 는 여기로 이동) · `/profile/:username`·`/s/:id`(셀러 공개)
- **🎁 이용권 선물(넘기기, 2026-10-11 대표 결정)**: 지갑 이용권 → 카카오 공유로 링크 → 친구가 `/gift/v/:token` 에서 받으면 **이용권 주인이 친구로** 바뀜(`vouchers.gift_from_user_id` 에 보낸 사람). 받기 전엔 회수 가능. **선물 링크가 살아 있는 동안은 보낸 사람도 못 쓴다**(사용 경로 전부의 CAS 에 `noPendingGiftSql` — 2026-10-12 대표 *"해당 이용권은 쓸 수 없게끔"*), **받으면 이용권 코드가 새로 바뀐다**(보낸 사람 손의 옛 QR 무효), 보낸 사람 지갑엔 '선물 중' 표시와 '○○님에게 선물했어요' 기록(`status='gifted'`, 코드 없음). 내가 보낸 선물은 내가 못 받는다(SELF). 표 `voucher_gifts`, API `/api/group-buy/gifts/*`. 📅 만료일 톡캘린더 알림: 지갑 QR 화면, 게이트 `KAKAO_TALK_CALENDAR_ENABLED`.
- **마이**: `/user/profile` · `/my-vouchers`(이용권 지갑) · **`/my-gifticons`(교환권 보관함 — 2026-08-31 분리: 교환권은 `/vouchers` 에서 사고 여기서 확인, 이용권은 `/my-vouchers`)** · `/my-orders` · `/my-deal-history` · `/notifications` · `/account/settings`
- **성장**: `/referral` · `/g/:invite_code` · `/influencer/*`(**`/influencer/settlement` 매장 소개 정산 = 소개비로 버는 사람의 화면 하나** · `discover` 이용권 담기(= `/u/me/add` 와 같은 화면: 담기 · 소개비 요청 · 내 링크, 2026-12-26 합침) · `analytics` · `rankings` · `seeding`. 옛 `/influencer/dashboard`·`/my-commissions` 는 정산으로 이동 — 2026-12-22) · **`/experience`(체험 캠페인 응모, 2026-07-12)**
- **성장**: `/referral` · `/g/:invite_code` · `/influencer/*`(랭킹·정산·발굴)
- **🎁 무상 체험 제공(2026-10-31)**: 이용권 상세 '이 이용권 팔아보기'(유어샵에 담기 / 무료 체험 신청) · `/my-seeding`(SNS 연동·신청권·내 신청) · 사장님 `/store/seeding`(요청함) · 어드민 `/admin/seeding`
- **🧩 홈페이지 삽입 위젯(2026-10-31)**: `/embed/u/:handle`(유어샵 — 인플루언서 블로그) · `/embed/agency/:id`(에이전시 운영 매장) · `/embed/store/:username`(매장 홈페이지) · `/embed/region/:sido/:sigungu?`(지역 사이트) · `/embed/pass/:id`(이용권 하나) · **`/embed/partner/:id`(제휴사 입점 — 제휴사가 자기 사이트에서 사장님께 유어딜을 판다 → `/store/partner/:id` → 그 에이전시에 운영 요청(대기, 에이전시 수락 후 시작))** · `/embed`(코드 만들기). 서버가 그리는 스크립트 없는 HTML, iframe 허용은 보안 헤더의 `/embed/` 분기, 색인 안 함. 유어샵 핀은 `/api/curator/:handle/p/:id/redirect` 로 보내 소개 값이 공유 링크와 같이 잡힌다(돈 경로 무접촉).
- **🔔 시범 상품 = 오픈 예정(2026-12-22)**: 입점 전 동네를 채우는 견본(slug `demo-*`)은 결제도 추첨도 안 되고 **오픈 알림 신청**만 받는다. 같은 시군구·같은 카테고리에 입점 매장의 이용권이 열리면 신청자에게 한 번 알린다(`worker/cron/open-alert-notify.ts`). 사진은 우리가 만든 것만 쓴다(`worker/utils/demo-own-photos.ts`). 추첨은 입점 매장 상품에서만 돈다.
- **🎬 다녀온 사람들(2026-11-04)**: 이용권 상세 가격 아래 한 칸 — 유어딜 사람(체험단 게시물·유어쇼츠·이 이용권을 유어샵에 담아 파는 사람) → 외부 영상(유튜브·인스타·틱톡·네이버 클립) → 네이버 블로그. **가게 단위**(가게 이름 + 구)로 모으고 같은 가게 이용권이 함께 쓴다(교환권 제외). 자동 수집은 **ur-ads 레인 `/__ads/creator-content`**(매시 — 네이버 블로그 가게당 2회 · 유튜브는 유어애즈와 같은 하루 풀에서 15회 몫). **이름 + 동네가 둘 다 맞는 글은 바로 보이고**, 이름만 맞는 글은 후보로 남아 사장님(데모 매장은 어드민)이 켠다. 사장님 `/seller/group-buy/:productId/content`(보이기·숨기기·고정·순서·주소로 추가·삭제, 유어딜 사람은 숨기기만). API `/api/creator-content/:productId` · `/api/seller/creator-content/*` · `/api/admin/creator-content/*`, 표 `store_creator_content`·`store_content_crawl`, SSOT `src/shared/creator-content.ts`. **공개 중인 3분 이하 유튜브 영상은 유어쇼츠(`home_shorts`, `source='creator'`)에도 실린다**(2026-11-11 — 같은 회차가 길이를 재고 가게의 판매 중 이용권을 붙이며, 직접 넣은 영상 뒤에 선다. 가게 칸에서 숨기면 유어쇼츠에서도 꺼진다 · `content-urshorts.ts`).
- **🧭 결제 귀속(2026-11-11)**: 성과 = 소개 링크(24시간 · 마지막 링크 · **어느 손님 화면으로 들어와도** — `/store`·대시보드·로그인 제외). 유어쇼츠·다녀온 사람들을 봤어도 소개 링크가 있으면 인플루언서 성과다. 무엇을 보고 샀는지는 `order_touch`(돈 무관)에 주문마다 적고 갈래(인플루언서 · 유어쇼츠 · 다녀온 사람들 · 유어딜)로 센다 — 어드민 `GET /api/admin/urshorts/attribution`. SSOT `worker/utils/order-touch.ts` · 클라 `utils/touch-store.ts`. **(2026-11-12) 다른 기기**: 로그인 손님의 소개 링크는 계정에도 남고(`user_ref_touch` · 24시간 · 더 늦은 시각만 덮어씀 · `worker/utils/account-ref.ts`) 결제 때 먼저 본다. 인플루언서 본인은 소개비 화면(`/influencer/settlement`)의 '내 링크로 산 결제'에서 무엇을 보고 샀는지까지 본다. 외부 콘텐츠 주인과는 수익을 나누지 않고 판매 수를 제휴 제안 근거로만 쓴다(결재 2026-11-12).
- **🏷️ 브랜드(2026-10-17)**: `/brand/:slug` — 프랜차이즈 지점 묶음, 가까운 지점부터 + 지점들의 이용권(`/api/brands/:slug`, 읽기 전용)
- **🔌 공개 API · MCP · 개발자 문서(2026-12-14, 1단계 읽기 전용)**: `/developers`(서버가 그리는 문서 + `/developers.md` AI 용 사본) · **개발자 사이트 `/developers/{slug}`**(가이드·API 레퍼런스·참고 16쪽, 페이지마다 `.md` 사본 · 검색 · 실행해 보기, 목록 SSOT `features/open-api/docs/index.ts`) · `GET /api/open/v1/deals`·`/deals/:id`·`/categories`·`/openapi.json`(키 없음, 검색어·지역·위치 필수, 최대 10건) · `POST /mcp`(MCP 도구 search_deals·get_deal·list_categories). 외부 술어 SSOT `features/open-api/open-deals.ts`(데모·외부검색 숨김·운영자 몰 제외). 끄개 `open_api_disabled`. **2단계(2026-12-14) 파트너 API**: 유저가 `/account/api-keys` 에서 키(`user_api_keys`, 해시 저장·3개)를 만들어 `GET /api/open/v1/partner/me·deals·stats`(Bearer, 서버 전용·CORS 없음)로 자기 소개비 이용권·소개 링크(`?ref={userId}`)·성과 합계를 읽는다 — **새 커미션 종류 없음**(기존 소개비 레일 `seller_influencer_deals` 그대로, 읽기만). 끄개 `partner_api_disabled`. **API 전용 주소 `api.urdeal.kr`**(2026-12-14 — `/v1/…`·`/mcp`·`/openapi.json` 만, 워커 맨 앞에서 같은 핸들러로 넘김 `features/open-api/api-host.ts`, 화면·쿠키 경로 없음) · **어드민 개별 회수** `/admin/partner-keys`(super·admin·ops, 사유 감사 기록) · 유저 진입점 마이 › 설정 › 개발자 API. 3단계(매장 POS 사용 처리, 머니 경로)는 미착수
- **상권(B2G)**: `/district/:slug`(영수증 페이백 랜딩) · `/district/my`(상권 쿠폰 지갑) — `/local/:code` 상권관과 연계
- 🏬 **운영자 몰 (2026-08-01)**: **`/:mallSlug`** — 몰 홈. ⚠️ **catch-all 바로 앞**이 이 라우트의 자리다
  (1-세그먼트를 전부 매치하므로 뒤에 두는 라우트는 조용히 죽는다). 몰이 아니면 `NotFoundPage` 를 렌더 —
  **기존 404 동작 불변**. 슬러그는 실제 라우트에서 뽑은 예약어(`shared/mall/slug.ts`)와 겹칠 수 없다(양방향 가드)

### 사업자 유저(판매 화면 — 마이 '내 가게' · 에이전시 콘솔의 시트, 라이트 고정)
- 🗑️ **2026-10-12 — 셀러 대시보드를 지웠다**(대표 *"대시보드는 완전히 지워줘"*). 화면 파일(아래 `/seller/*`)은 남고 **마이(사장님)·에이전시 콘솔(직원)이 시트로** 연다(`ToolPageSheet` 가 실제 라우트 표를 렌더). 지운 것: 단독 틀(머리줄·전체 메뉴·⌘K·상담 버튼·승인 배너·귀환 띠·좌석 띠) · 홈 `/seller` · 더보기 `/seller/more` · 셀러 이메일 로그인·비밀번호 찾기/재설정 · `?dash=1` 되돌림 · 하단 ➕ 죽은 시트. 주소창의 `/seller/*`(알림톡·메일·북마크)는 `sellerEntryRedirect`(`src/lib/seller-deep-link.ts`) 한 곳이 **에이전시 직원 → `/agency?tool=` · 그 밖 → `/user/profile?tool=`** 로 보낸다(OAuth 복귀 `/seller/youtube/callback` 만 그 자리에서 틀 없이). `/seller/login` 은 카카오 `/login`(직원은 `/agency/login`) 별칭. 아래 '대시보드' 표기는 작성 당시 기록이다.
- 🧾 **2026-12-26 — 마이 '내 가게' 는 세 줄이다**(대표 *"합칠 수 있는건 최대한 합쳐줘"*): **주문**(판매 알림이 들어왔다 — 새 주문 숫자와 점, 다른 매장 새 주문) · **매출과 정산**(`PayoutSheet` — 들어올 돈 · 매출 · 접힌 내역) · 전체 도구. 가게 소식(정산·계좌·제안)은 손님 알림과 **한 알림함**이다(`store-notice-inbox`, 사람 기준 범위).
- 🚪 **2026-10-11 — 카카오로 들어온 사장님은 판매 도구를 마이(`/user/profile`)에서 쓴다.** `/seller` 첫 화면으로 오면 마이로 보낸다(같은 화면들을 마이 시트가 그대로 연다). **대시보드에 남는 사람은 에이전시 직원 좌석(이메일 로그인 — 마이 없음)과 마이가 없는 옛 셀러 계정뿐**이다. 하위 화면(`/seller/products` 등) 깊은 링크는 그대로 살아 있다. 판정 `SellerPage.tsx` `shouldSendOwnerToMy`.
- `/seller`(홈) · `/seller/products/new` · `/seller/meal-voucher/new` · `/seller/orders` · `/seller/business-info`(사업자정보·통신판매업) · `/seller/guide`
- ⚡ **2026-08-01 운영자 몰 동선**: `/seller/products/quick`(**3분 등록** — 사진·가격·마감만, 모바일 한 손) ·
  `/seller/returns`(**반품 큐** — 승인·거절만, **환불=돈은 어드민**) · 셀러 홈의 **문의처 블록**
  (`platform_settings.operator_support_contact` — 미설정이면 미렌더)
- 🎟️ **공구 설정 API**: `PUT /api/seller/gb/:id` — 운영자가 **자기 상품** 공구가·마감을 직접 연다.
  소유권은 쿼리에서(`seller_id = ?`), 검증은 **어드민 조종석과 같은 함수**(`validateGbSession`) —
  갈리면 *"셀러 경로로만 통과하는 값"*(공구가 > 상시가)이 생긴다
- 🏪 **2026-07-19 대표 확정 — 셀러 대시보드 = 순수 '매장 운영 콘솔'** (`SELLER_STORE_ONLY_MODE`, 가역):
  온라인 상품 관리(`/seller/products`)·도매 소싱(`/seller/supply`) nav 숨김(전 셀러 타입). **상품(물건)
  판매 표면 = 유어샵(`/u/{handle}`) 일원화** — nav 최상단 '내 유어샵' 진입. 대시보드 핵심 동선 =
  이용권 등록/관리 · QR 스캔 · 정산 · 리뷰 · 매장 통계(심플모드 SellerSimpleNav 와 정합). 전환퍼널
  (시청자→주문, 라이브 잔재)은 홈에서 숨김. 라우트/API/데이터 보존 — 플래그 false 로 즉시 복원.
- **매장 소유권 (2026-09-09)**: `/store/find`(내 가게 찾기 — 사업자등록증으로 소유권 신청, 소비자 라우트 · **2026-09-19 `?code=` 승계 코드 입구**) · `/admin/store-owner`(어드민 지정·심사)
- **협업 코드 (2026-09-19)**: `/i/join/:code`(인플루언서 착지 — 미리보기→로그인→자동 입력) · `/influencer/settlement`(코드 입력·매장 링크·성과·제안 수락) · `/seller/influencer-deals`(협업 코드 발급·딜 % 조정) · `/seller/operating`(매장별·인플루언서별 성과·내 중개사 몫)
- **매장·인플루언서 (2026-08-20, seller-dashboard-v2)**: `/seller/stores`(매장 관리 — 카카오맵 등록·국세청 검증·채널(직접/중개)·삭제·위임) · `/seller/influencers`(유어애즈 DB 탐색+협업 제안 — 발송은 유어딜 대행, 연락처 무반환) · `/seller/operators`(운영자)
- **협업·캠페인 (2026-07)**: `/seller/influencer-deals`(우대 커미션 — 조건부=콘텐츠 인증 시 발효) · `/seller/experience-campaigns`(체험 캠페인 관리 — 셀프 개설은 게이트 `experience_campaign_seller_create` 뒤, 어드민 대행 `/admin/experience-campaigns` 가 1순위)
- 💬 **카카오톡으로 매장 관리 (2026-10-10, 게이트 `kakao_bot_store_ops_enabled`/`KAKAO_BOT_STORE_OPS_ENABLED` 기본 OFF)**: 채널 챗봇 스킬(`/api/cs/kakao-skill`, 원래 CS FAQ)에 **매장 명령**을 얹었다 — `/seller/scan` 화면에서 6자리 1회용 코드를 받아 채널에 `연결 123456` → 오늘 판매·사용 대기·정산 조회 · `사용 코드`(계산대 스캔과 **같은** `redeemVoucherForStore`) · 판매 중지/재개. 쓰기는 전부 `네` 확인, 매 명령마다 좌석(`canOperateStore`) 재확인. 알림톡 발송 없음. SSOT `worker/utils/kakao-bot-store.ts`·`kakao-bot-commands.ts`

### 중개 / 운영 / 도매
- ~~`/agency/*`~~ 🌇 **2026-09-04 전면 삭제** — 중개사는 별도 화면이 없다. **셀러 대시보드**를 그대로 쓰고, 매장과의 관계는 `seller_operators`(owner/operator) + 매장 전환(`/seller/stores`)으로 다룬다(`store-operator-model.md` §7)
- 🏢 **`/agency` 2026-10-11 새 콘솔** — `/agency/login`(안 A: 손님 `/login` 맨 아래 "에이전시이신가요? · 에이전시 로그인" 한 줄로 진입) · `/agency/signup`(사업자/개인 · 인증 메일) · `/agency/verify` · `/agency/invite`(직원 합류) · `/agency/reset` · `/agency`(안 A 2026-10-12 — 고른 매장의 판을 마이와 같은 시트로 연다. 🤝 2026-10-24 부터 판은 [오늘·우리 이용권 / 이용권 등록·관리]뿐 — 주문·정산·매출 분석·사용처리·전체 도구는 사장님만 · PC 두 칸 · 🧩 2026-12-26 에이전시 줄은 둘 — **매출과 수익**(받을 돈 · 모든 매장 판매 · 새 판매 점 · 지급 내역) · **에이전시 관리**(직원 · 정보 · 비밀번호). 맡김 요청은 있을 때만). API `/api/agency-console/*`(2단계: `GET /stores` · `POST /stores/:linkId/accept|decline|release` · `POST /stores/:sellerId/seat` · 2026-10-24 `GET /stores/:sellerId/sales` · 2026-12-26 `GET /sales` 맡은 매장 전부). 사장님 쪽 `GET/POST /api/seller/agency-link` · `POST /api/seller/agency-link/end` · 2026-10-24 `GET /api/seller/agency-link/performance`·`GET /api/seller/agency-link/products`·`POST /api/seller/agency-link/assign` · 초대 링크 `GET /api/store-agency-invite/:token` · `POST /api/store-agency-invite/accept`(소비자 세션 + CSRF) · 에이전시 `GET/POST /api/agency-console/store-invite`(+`/revoke`). 대신 등록 `POST /api/agency-console/stores/register`(관리자) · 사장님 활동 기록 `GET /api/seller/agency-link/activity` · 어드민 `/api/admin/agency-accounts*`. 전체 그림 `docs/design/agency-ideal-shape-2026-10-11.md`. 라우트 SSOT `src/routes/agency-console.routes.tsx`
- `/admin/*`(운영 콘솔) · `/wholesale/*`·`/supplier/*`(도매)
- 어드민 신규: `/admin/district-coupons`(상권 쿠폰 — 캠페인·매장 PIN 일괄·영수증 검수·정산 CSV)

---

## 5. 경제 엔진 (Money Flows) — 전부 어드민 조정 기본값

> 🗑️ **2026-11-18 셀러 등급제 폐지**(대표 *"셀러 등급제는 아예 없애줘"*) — 플랫폼 수수료는 **입점 채널(직접 10% · 중개 5%)과 어드민의 셀러별 설정**만 정한다. 매주 수수료를 등급표로 덮어쓰던 자동 평가·등급 화면·등급별 숙소 등록 한도·소개 할인 등급 제한이 함께 없어졌다. DB 의 옛 표(`seller_tiers`·`seller_tier_history`·`sellers.tier`)는 이력이라 남겨 두었다.

### 5-1. 딜포인트
- **~~충전~~ 종료** (2026-07-18 대표 확정 "충전 자체를 빼자" — 앱 전환 Apple IAP 리스크 원천 제거):
  딜 = **활동 적립 전용 리워드 통화**(초대·추천 커미션·리뷰·이벤트·상권 방문 리워드). 유상 충전 진입 전부 게이트
  (`TOPUP_DISABLED`, shared/feature-flags — 가역) + 서버 `/api/points/charge/init` 403. 기보유 유상 딜은 사용·환급 불변,
  `/charge/confirm` 은 진행중 결제 완결 위해 유지. 가치 앵커는 그대로 **1딜 = 1원**.
- **사용**: 후원·상품결제·이용권 구매 시 즉시 차감 (`adjustUserPoints` CAS guardBalance).
- **최소 후원**: 500딜 · **후원 수수료**: 15%.
- **유상/무상 이중 버킷** (2026-07-05, 약관 강제 — SSOT `worker/utils/point-buckets.ts`):
  `user_points.balance`=총액 · `free_balance`=무상(가입/초대/광고/리뷰/이벤트/어드민 선물 등 리워드) · 유상=차액(파생).
  차감은 전 경로 **무상 우선 소진**, **현금 환급(출금)은 유상 한도**(무상 딜 인출 불가 — 전금법 유상 잔액 산출 근거),
  환불은 원장(`point_transactions.free_delta`) 역산으로 **원 버킷 대칭 복원**. 커미션성 소득(어필리에이트/추천 수익)은 유상.
- **💸 딜을 현금으로 받는 문은 하나** (2026-10-12 대표 *"응 모두 해주고 가장 이상적으로 UI까지 짜줘"*):
  | 누가 | 무엇을 | 문 |
  |---|---|---|
  | 유저 | **충전하고 쓰지 않은 딜**(약관 제12조) | 마이 '내 딜' 아래 [환급 신청] → `POST /api/points/refund` → 어드민 지급 센터 '딜 환급' 탭(입금 완료=2FA / 반려=딜 원복) |
  | 사업자 유저 | 판매 대금 | **신청 없음** — 원장 seller:N → 주간 자동 정산(`payouts-generate`). 마이 '정산' 시트는 읽기 전용 |
  | 추천 수익 | 확정분 | 딜로 적립되고 끝(현금 출구 없음) |
  SSOT `worker/utils/deal-refund.ts` — 한도 = `MIN(유상 잔액, 충전 합계 − 환급·출금 누계)`, 한 사람당 열린 신청 1건(부분 UNIQUE),
  조건부 INSERT 로 한도를 쓰는 순간 재검사. **닫은 문(410)**: `POST /api/points/withdraw`(원천징수 3.3% 를 떼는 소득 경로라 약관 환급과 정반대)
  · `POST /api/seller/deal-withdraw`(적립 경로 없는 잔액 — 늘 0원) · `POST /api/referral-tree/withdrawals`(딜로 이미 적립된 돈을 한 번 더 지급).
- **상권 방문 리워드** (2026-07-05, B2G 상권 패키지 — SSOT `worker/utils/visit-reward.ts`): 캠페인(상권 지역코드·기간·
  지급액·총액 캡) 단위로 그 상권 매장 상품 **첫 구매 확정** 시 무상 딜 1인 1회 지급(UNIQUE claim 멱등 · 캡 도달 자동 종료
  +어드민 알림 · 환불 시 회수). 트리거: group-buy `/join`·`/confirm-toss`. 어드민 `/admin/visit-rewards`.
- **약관 동의 로그** (2026-07-05, 두 체계 역할 분담 — ⚠️ 유어딜 소비자 서비스 전용, 도매몰/유어애즈는 각자 약관 별개):
  **소비자(유저)** = 간주 동의(차단 UI 없음, 대표 확정 "자연스럽게") — LoginPage 카카오 버튼 아래 "로그인하면 이용약관·개인정보
  동의" 고지(약관 제5조) + **신규 가입(첫 로그인) 시점에 1회** `terms_agreements`(SSOT `worker/utils/terms-agreements.ts`, 버전
  `shared/constants/terms-versions.ts`, UNIQUE 멱등) 서버 기록(kakao.routes isNewUser). 이메일 가입은 체크박스 → `/users/init` 실저장.
  `/api/terms/status·agree` 는 향후 개정 재동의(비차단 배너)용 대기 인프라. **가입 시점(셀러/에이전시)** = 정본 약관 체계
  `terms_consents`(SSOT `worker/utils/terms-consent.ts` + `TermsConsentBox`) — 셀러 `register-from-user`·에이전시 register 2종
  서버 400 강제(에이전시는 핵심조항 제4·5·9·10조 개별 동의).
- **유입 소스 어트리뷰션** (2026-07-05 — SSOT `worker/utils/acquisition.ts` + `lib/acquisition.ts`): 시설물 QR/광고 URL 규격
  `/local/{지역코드}?src={소스}`(소문자·숫자·하이픈, UTM 은 utm_source 흡수). 클라 first-touch 30일 고정 →
  `acquisition_landings`(랜딩) → 로그인 claim `user_acquisition`(UNIQUE user_id=가입 귀속) → 첫 구매 스냅샷.
  소스별 랜딩→가입→첫구매 퍼널은 어드민 상권 리포트(`/admin/district-report`)에 표시 + 시설물 QR 생성기 내장.

### 5-2. 판매 정산 (사업자 유저)
- **플랫폼 수수료**: **3P(남의 상품, 이용권+쇼핑) 5%** / **1P(유어딜 직판) 0%** (`fee-resolver.ts` SSOT, `product-ownership-model.md`).
- 셀러별 `sellers.commission_rate` 개별 조정 가능.
- 🧾 **수수료는 부가세 별도**(2026-11-25 대표 *"1번 부가세 별도로 하자"* — 결재 `docs/decisions/archive/2026-11-25-fee-vat-exclusive.md`): 사용 시점 분개(`recordVoucherUsedLedger`)·쇼핑 적립(`order-ledger-credit`)이 수수료(공급가액)의 10% 를 매장 몫에서 함께 떼어 **`platform:vat_payable`(부가세 예수금, 유어딜 수익 아님)** 에 쌓는다. 시작일 어드민 `fee_vat_exclusive_from`(기본 2027-01-01 KST, `off` = 끔) · 규칙 SSOT `shared/fee-vat.ts`. 유어딜 → 매장 **수수료 세금계산서 정발행**(월합계)이 짝이다 — 매월 1일 초안 자동 생성(`worker/utils/fee-tax-invoice.ts`, 표 `fee_tax_invoices`), 발행 사업자 연동 전엔 홈택스 수기 발행 후 [발행 완료]. 분기 **판매·결제대행 명세**(부가세법 제75조) 집계 `worker/utils/sales-agency-report.ts`. 둘 다 어드민 `/admin/payouts` 연말 리포트 탭.
- 정산 성숙(hold) 후 지급, 이용권은 **매장 발송/사용 확인 게이트**.
- **매장이 돈을 받는 날**(2026-12-22 안내 정정): 사용한 다음 주 목요일, 늦어도 그다음 주 목요일. 이용권은 사용 다음 날 + 결제 7일 뒤에 익고(`payout-hold.ts`) 월요일 회차가 묶는다. 문구 SSOT `shared/store-payout-day.ts` `STORE_PAYOUT_WHEN`.
- **교환권은 메뉴에 없다**(2026-12-22, `EXCHANGE_VOUCHER_TAB_HIDDEN`): 딜 충전이 끝나 딜로만 사는 교환권이 막다른 길이었다. 둘째 탭은 '지도'. 화면·결제·보관함은 살아 있고 마이 → 내 딜에서 간다.
- **사장님이 신청하는 문은 없다**(2026-10-12) — 주간 자동 정산 하나. 마이 '정산' 시트(`seller-section/PayoutSheet`)는 다음 정산·기다리는 돈·내역을 읽기만 한다.
- 💸 **정산 구조(2026-11-03 대표 확정 — 결재 `docs/decisions/2026-11-03-settlement-structure.md`)**: **중개 유지 · 직매입 안 함.** ~~매장 대금은 토스 지급대행으로 옮긴다~~ → **2026-11-25 대표 확정: 12-17부터 지급대행 없이 유어딜이 직접 송금**(개정 전금법이 통신판매중개의 부수적 정산을 PG 에서 제외 — 결재 `docs/decisions/2026-11-25-direct-payout-after-dec17.md`). 토스 지급대행 코드(`worker/utils/toss-payouts.ts`, 게이트 `toss_payouts_enabled`)는 꺼 둔 채 남긴다. 직접 송금 자동화(2026-11-25): 승인 가드 SSOT `worker/utils/payout-approve.ts` + 소액 자동 승인(`payout_auto_approve_max_krw`, 기본 0 = 꺼짐) · 매월 1일 회계 마감 요약(`worker/utils/monthly-accounting.ts`, 세무사용 CSV 와 같은 집계). 달력: **매장 = 매주 목요일**(월~일 사용분) · **인플루언서·에이전시 커미션 = 매월 정산일**(`commission_payout_day`, 기본 10일 — `shared/commission-payout-day.ts`) · **매장 월간 명세서**(같은 날, 지난달 소개비·중개사 몫·에이전시 몫 — `worker/utils/store-monthly-statement.ts`). ⚠️ 소개비·중개사 몫(매장 부담)은 아직 유어딜이 정산금에서 떼어 대신 지급한다 — 지급대행 전환 때 같은 레일로 옮길지 남은 결정. ⚠️ 세금계산서 **역발행**(매장→유어딜, 매입 전제)은 중개 구조와 방향이 반대라 켜지 않는다.

### 5-3. 성장 커미션 (stack — 동시 적립)
| 커미션 | 대상 | 기본율 | 조건/성숙 | 역전 |
|---|---|---|---|---|
| ~~어필리에이트(추천/핀)~~ | **종료 (2026-08-22 대표 "어필리에이트 전략은 빼려고 해. 심플하게")** — `affiliate_program_enabled` 스위치(기본 OFF, affiliate-credit.ts). 재개는 어드민 설정 | — | 코드·의도저장 보존, 스위치만 닫음 | — |
| **인플루언서 딜 커미션 (유일 축)** | 매장이 제안한 인플루언서 | **제안서의 % 그대로**(캡 미적용 — 당사자 합의값, 상한 90 입력검증) · **매장 부담**(seller debit) | 딜 활성(seller_influencer_deals) + ?ref 귀속, 주문당 | 환불 시 clawback (기존 레일) |
| **매장 영입** | 매장을 영입해 온 사람·조직(구분 없음) | **2%** ⚠️ **직접 입점 매장만**(대행 경유는 미지급 — 채널 요율 차액이 대행사 보상) (2026-08-27 대표 확정, 1.5%→2%) | 🔴 **직접 입점(`store_channel='direct'`) 매장만 — 미지정도 미지급**(2026-08-31 대표: 중개 5% 매장은 `5−PG 2.75−2 = +0.25%` 로 적자 구간). 매 결제, **유효기간 1년**(기산 `introduced_at`, 어드민 `referral_bonus_until` 우선), T+7 성숙, 원천징수 | `reverseInfluencerStoreIntroOnRefund` · 🛑 **이 행 전체가 폐지됐다** — 결제 레일 2%(2026-09-04·09-16) · 이용권 사용 시점 셰어 20%(`recordIntroductionCommissionShare`, 2026-10-10 대표 *"마저 폐지해줘. 모두 다"* — 함수·호출·어드민 입력 삭제). `introduced_by_*` 는 사실 기록으로만 남는다 |
| **공급자(도매)** | 공급 상품 공급자 | 공급가 | 즉시(D2), order_id 멱등 | `reverseSupplierOnRefund` |
| **에이전시 몫** 🆕 2026-11-01 (게이트 `agency_share_payout_enabled` 기본 OFF) | 그 이용권을 **판 순간 맡고 있던 에이전시**(맡은 기간 + active 맡김) | **사장님이 정한 %**(`agency_share_terms`, 판매 시각의 %, 0~90) · **매장 부담**(원장 `seller:N → agencyacct:N`, 유어딜 수수료 불변) | 환불창 뒤 성숙 · 주문당 1행(`agency_share_credits` UNIQUE) · 에이전시 판매엔 옛 중개사 몫 미적립 · **규칙 1** 에이전시 직원 링크 판매 = 소개비 없음 · 지급은 관리자 신청 → 어드민 송금(사업자 세금계산서 / 개인 3.3%) — 자동 정산 집계 밖 | `clawbackAgencyShare`(이용권 비례 + `agency_share_reversal`) |
| ~~초대 보상~~ | **종료(2026-08-23 대표)** — `invite_reward_enabled` 스위치(기본 OFF, invite-reward.ts). 기지급분 보존 | — | — | — |
| ~~멀티티어 추천 트리(10/3/1%)~~ | **종료(2026-08-23 대표 "3번도 끄자" — 심플 모델)** — `multi_tier_enabled` 스위치(기본 OFF, referral-tree.routes `calculateMultiTierCommission`). 기적립분·역전·출금 레일 보존 | — | — | — |

> **머니 룰**(코드 작성 시 필수): ① Claim-before-credit(CAS 선점) ② 적립-역전 대칭(같은 commit) ③ 멱등=UNIQUE+INSERT OR IGNORE ④ status 플립≠취소(환불 경유). 자세히는 CLAUDE.md "💸 머니/정합성".
>
> 💸 **[INV-CB] 커미션 예산 캡 (2026-07-04 대표 확정 — "수수료율 동결, 재원 구조 수정")**: 위 커미션 중
> **플랫폼 부담 비례(%) 커미션**(어필리에이트·멀티티어 추천트리·매장 영입)의 총합은
> 3P 주문당 **예산 = 플랫폼 수수료 − PG 준비금(`pg_reserve_pct`)** 을 초과할 수 없다(초과 시 비례 축소) —
> 어떤 3P 거래도 커미션 때문에 플랫폼 마이너스가 구조적으로 불가. 오케스트레이터 `order-commissions.ts`
> `creditOrderCommissions`(confirm/webhook 공용 진입점) 가 단일 배분자이고, 우회는 `check-commission-budget` 가드가 차단.
> 정액 보상(초대 1,000딜·에이전시 signup ₩30,000)은 거래 캡 밖 → **월 예산 캡**(`invite_reward_monthly_budget_krw` /
> `agency_signup_bonus_monthly_budget_krw`). 어필리에이트 재원은 `promo_funding_source`('platform' 기본 / 'owner')
> 스위치로 **주인(셀러) 부담(promo 슬라이스)** 이전 가능 — 'owner' 면 추천인 딜 적립은 유지하되 같은 금액을
> 주인 정산에서 차감(이용권=사용 시 원장 debit, 쇼핑=원장 fee 합산, 환불 역전 대칭). 게이트
> `commission_budget_enabled` 기본 OFF(=현행) — staging 실결제 검증 후 활성. 설계: `commission-funding-restructure.md`.
>
> ⭐ **확정 원칙 (2026-07-08 대표 확정 — 8월 promo flip 방향)**: **유어딜 5% 는 *어떤* 커미션에도 안 쓴다(순수 인프라비).** 위 stack 전부 — 판매 커미션(어필리에이트·멀티티어·매장 영입 2%·딜 제안 share) **그리고 에이전시(1%·30% share)까지** — **매장 promo(5% 밖, `promo_funding_source=owner`) 재원**으로 이전. 에이전시는 유어딜이 커미션을 주는 게 아니라 **매장-인플 조율로 매장 promo 마진에서 스스로 가져가는 독립 사업자**(= 쇼핑 벤더 모델의 오프라인판). 누가 얼마를 받든 **유어딜 5% 는 불변**(원장 `platform:revenue`=5% 전액, 성장 커미션 debit 0; PG 는 5% 안 흡수). 오늘 owner 스위치는 어필리에이트만 커버 → 8월 flip 이 나머지 **전 축(에이전시 포함)** 을 owner 로 확장 + 불변식 #44 신설(예외 없음). 상세·flip 체크리스트: `commission-funding-restructure.md` §확정 원칙. **지금은 문서 박제만 — 코드 무변경.**
>
> 🔄 **2026-08-31 대표 재검토(확정 아님)**: *"매장 promo 재원은 이제 5%가 아니라 수수료 10%도 받기 때문에 지금은 변경된 얘기 같아."* 위 원칙은 **플랫폼 수수료가 5% 하나**이던 시절 계산이다. 그 뒤 채널별 요율(`fee_channel_rates_enabled=true` · **직접 10% / 중개 5%**)이 들어와 직접 입점 매장에서는 폭이 훨씬 넓다. ⇒ **flip 을 지금 밀지 말 것.** 폐기도 아니다 — 중개(5%) 매장에서는 이 계산이 그대로 유효하다. 대신 8-31 결정 둘로 간다: 영입 2% 를 직접 입점 매장으로 한정, 예산 아비터(`commission_budget_enabled`) 활성(staging 실결제 선행).
>
> ⭐ **2026-09-07 대표 확정(결재 `docs/decisions/archive/2026-09-07-actor-benefit-conflicts.md` Q4-2 — *"기본안대로 모두 승인"*)**: **07-08 재원 원칙은 폐기한다.** 현재 유효한 원칙은 하나다 — **성장 커미션(지금 살아 있는 축은 영입 2% 하나)은 플랫폼 수수료 안에서 유어딜이 부담하되, 주문당 총합이 `수수료 − PG 준비금(pg_reserve_pct)` 을 구조적으로 못 넘게 예산 아비터([INV-CB] `commission_budget_enabled`)가 강제한다.** 직접 입점 10% 에서는 폭이 있고(10 − 2.75 − 2 = +5.25), 중개 5% 에서는 영입 2% 가 애초에 안 붙는다(08-31 결정 — 직접 입점 한정)라 적자 경로가 없다. "유어딜 5% 는 어떤 커미션에도 안 쓴다" 와 그에 딸린 전 축 owner-promo flip·불변식 #44(platform:revenue 전액) 계획은 **더 이상 추진하지 않는다** — 08-25 에 구현된 owner 경로(이용권 share·에이전시 share)는 게이트 OFF 인 채 남되 켜지 않는다. ⚠️ **아비터 ON 은 대표가 켠다** — 선행은 staging S1(`docs/STAGING_CHECKLIST.md`) 실결제. 기본 OFF 라 이 문단 자체는 라이브 동작을 바꾸지 않는다.

### 5-4. 결제 (Toss V2)
- 모든 confirm은 `confirmTossPayment()` 게이트웨이 경유(직접 fetch 금지). circuit breaker·idempotency·금액검증 자동.
- 확정 경로 2개(브라우저 `/confirm` + webhook) — side-effect는 CAS로 단일실행 보장(재고·커미션·발송 이중실행 0).

---

## 6. 성장 루프 (Growth Loops)

> ⚠️ **2026-08-27 정정.** 이 절은 오래 낡아 있었다 — 1번이 2026-08-22 에 **종료된** 어필리에이트를
> *현행 루프*로, 3번이 08-23 에 **종료된** 초대 보상을 그대로 서술했다. 종료는 표(§5-3)에만 반영돼
> 같은 문서가 자기모순이었고, 이걸 읽은 세션은 없는 적립이 도는 줄 안다. 아래가 현재 사실이다.

1. **담기 루프**: 유저가 상품 상세의 **"+"** 로 자기 **유어샵**에 담음 → 공유 → 클릭 유입.
   ⚠️ **적립은 자동으로 붙지 않는다** — 어필리에이트(누구나 공유 2%)는 **종료**(2026-08-22 대표
   "심플하게", `affiliate_program_enabled` 행 부재=꺼짐). 소개비가 붙는 건 **매장이 그 사람에게
   딜을 제안한 경우뿐**(`seller_influencer_deals`, 제안서의 % 그대로). 유어샵은 여전히 수요 캡처
   표면이지만 **보상 표면은 아니다.**
2. **영입 루프**: 누군가 매장을 유어딜에 **영입** → 그 매장 매 결제마다 영입자에게 **2%**,
   **유효기간 1년**(둘 다 2026-08-27 대표 확정). 기산점은 `sellers.introduced_at`,
   어드민이 `referral_bonus_until` 을 직접 넣은 매장은 그 값이 우선. 공급 확장의 주 엔진.
   ⚠️ 그 전까지 이 축엔 **만료 검사가 아예 없어 무기한**이었다(에이전시 1% 만 검사) — 정작
   `repair-schema` 백필은 두 축을 똑같이 +12개월로 채우고 있었으니 데이터가 먼저 1년을 전제했다.
3. ~~**초대 루프**~~: **종료(2026-08-23 대표)** — `/g/:invite_code` 레일·기지급분은 보존,
   신규 적립만 닫힘(`invite_reward_enabled` 행 부재=꺼짐). 멀티티어 추천 트리(10/3/1%)도 같은 날 종료.
4. **수요신호 루프**: 커뮤니티 공구 제안 → 어드민 알림 → 확정 시 참여자 전원 알림. (없는 상품을 유저가 끌어옴)
   ⚠️ 현재 진입 UI 는 `COMMUNITY_PROPOSAL_HIDDEN` 로 가려져 있다(레일은 살아 있음).
5. **SEO/공유 루프**: 유어샵·블로그·공구 상세 서버측 OG/JSON-LD → 카톡/네이버/구글 유입 → 재유통.
6. **인스타 댓글 → DM 루프** (2026-10-01 신설 · 기본 OFF): 유어딜 공식 인스타 게시물에 정해 둔 키워드로
   댓글 → 그 사람에게 링크 DM 1통(메타 공식 Private Reply, 댓글 후 7일 이내) + 선택적 공개 답글.
   같은 날 **매장(사업자 유저·중개사)** 에게도 열었다: 마이 → 전체 도구 → '인스타 자동 DM'(`/seller/instagram-dm`),
   연결은 **인스타 로그인**(토큰 없음), 계정 = `seller:{id}`(좌석 토큰). 공식 계정은 어드민 `/admin/instagram-autodm`.
   게이트 두 겹(계정 '켜기' + 어드민 '매장 계정 발송' 스위치, 둘 다 기본 OFF — 메타 앱 심사 뒤 연다).
   웹훅 `/api/instagram/webhook`(앱 시크릿 서명 검증)이 인스타 계정 ID 로 주인을 찾는다. 코드 `src/features/instagram-autodm/`.

---

## 7. 유어샵 역할 모델 (요약 — 상세: [linkshop-role-model.md](./linkshop-role-model.md))

> 🏷️ **2026-08-26 대표 확정 — 이름은 "유어샵"이다**(구 "링크샵"). URL `/u/{handle}` 과 코드 식별자
> (`linkshopPath`·`useLinkshopPath`·`nav.linkshop`·파일명)는 **불변** — 바꾼 건 사람이 읽는 라벨뿐이다.

- **유어샵은 가입하면 누구나 자동 생성**된다(`KakaoAuthService.upsertUser` 에서 handle 발급).
  "소유하는 3부류" 같은 신분 구분은 **폐기** — 대표 2026-08-26: *사람을 신분으로 나누지 않고 **행위**로 본다.*
  - **담기(소개)** = 누구나. 남의 이용권을 내 유어샵에 담는다.
  - **운영(대행)** = 매장이 위임한 사람만(`seller_operators`).
  둘은 한 진열대에 함께 뜨고 배지만 다르다 — `내 가게`(owner) · `관리 중`(operator) · `추천`(핀).
- **역할 적응형 2모드**(본인 상품 유무로 자동): 상품 없으면 추천(핀)이 hero / 있으면 내 상품 hero + 추천 하단 opt-in.
- **"+" 버튼**은 모두 유지, 담으면 항상 어딘가 노출(막다른 골목 제거) + 매장은 안내 토스트.
- 한 유어샵에서 판매+소개+영입 동시 수익 가능 — 단 **소개비는 매장이 제안한 딜에만 붙는다**(§6-1 참조).
- 🔗 **누가 소개했는가(2026-10-10)**: 이용권 구매(`/join`·`/confirm-toss`·장바구니)는 소개자를 **본문 `ref` → `X-Affiliate-Ref` 헤더 → `affiliate_ref` 쿠키** 순으로 읽는다(`pickGbRefSource`). 종전엔 본문만 읽어 딜 링크(`?ref=`/`?aff=`)로 팔려도 딜 커미션이 안 붙었다.

---

## 8. 신뢰 · 컴플라이언스

- **사업자 인증 배지**(이름 옆 U) → 탭하면 "사업자 인증이 된 유저" 설명(구현 완료).
- **전자상거래법 표시**: 유어샵 하단 "MORE INFO" 푸터(상호·대표·사업자번호[+공정위 확인 링크]·통신판매업신고번호·주소). 구현 완료.
- **원천징수**: 커미션 지급 시 사업소득 3.3%/기타 8.8% (`withholdAndLog`).
- **개인정보(PIPA)**: 셀러 전화·이메일 공개 제외. **카카오 OAuth**: safeRedirect·state CSRF·토큰 암호화·iOS 쿠키 영속(fragment/session establish).
- **안전결제/에스크로**: 동네딜 사용처리 = 매장원장+정산검문(`dongnedeal-redemption.md`).

---

## 9. 데이터 모델 핵심 (SSOT: `src/shared/db/production-schema.ts`)

- `users`(유저+handle+bio) · `sellers`(seller_type·is_distributor·commission_rate) · `agencies` · `suppliers`
- `products`(is_supply_product·deal_only·category — **컬럼 추가 금지, 예산제** → `product_supply_meta` K-V) · `product_pins`(핀) · `pin_click_logs`
- `orders`(status 대문자/payment_status 소문자) · `order_fee_breakdown` · `affiliate_earnings` · `influencer_attributions` · `seller_business_info`(mail_order_number)
- `platform_settings`(**요율 SSOT** — 어드민 조정) · `point_ledger` · `voucher_orders`

---

## 10. 기술 아키텍처 (요약)

- **배포**: Cloudflare Pages 단일(`_worker.js`) · `npm run build`(client+worker+prepare) · feature push → 훅이 main 자동머지 → Actions 배포.
- **로딩 최적화(잠금)**: SSR 0-RTT inject(`__SSR_INITIAL_*__`) · edge cache(`caches.default`) · KV write 최소 · 단일 URDEAL 로더 · 청크 자가복구.
- **인증**: 카카오 세션 쿠키(한국) · 역할 토큰 fragment 전달 · Firebase optimistic(해외).
- **자동 방어선**: pre-commit + `verify.yml` + `audit-gate.sh`(41 불변식) — 서비스분리·머니패턴·스키마·테마·i18n·파일크기 등 기계 강제.

---

## 11. 로드맵 (단계별 — 유어샵 역할 모델 기준)

| 단계 | 내용 | 리스크 |
|---|---|---|
| **1** | ✅ 완료(2026-07-04) — 매장 유어샵 하단 "추천" opt-in 부활 + 핀 담기 토스트 + 오너 토글(기본 off) | 낮음 |
| **2** | 유어샵 모드 자동 전환(본인 상품 유무 → 큐레이터↔스토어프론트) | 중 |
| **3** | 에이전시 매출 rollup 대시보드(관리 매장 GMV/정산 집계) | 중 |
| **4** | 부류별 온보딩 분기("추천할래요/팔래요" 초기 모드 힌트) | 낮음 |
| **5** | 정산 단일화(payout SSOT)·머니이동 정합 (`settlement-reconciliation.md`) | 중·대표 결정 |

---

## 12. 인접 서비스 관계 (도매몰 · 유어애즈)

- **도매몰(유통스타트)**: 제조사가 공급한 상품을 **판매사**가 사입 → *소비자 유어딜에서 재판매*하면 그 판매는 소비자 정산 엔진을 탐(공급자 정산 stack). 공유 테이블은 `is_supply_product`/`is_distributor` 플래그로 격리. 상세: `wholesale-*.md`.
- **유어애즈**: 매장/셀러가 광고비로 유어딜 내 노출 구매 → GMV 부스트. 자동입찰·부정클릭방지. 상세: `urads-*.md`.
- **크로스 결정 대기**: 유어애즈×유어딜 판매채널 번들(`urads-yourdeal-channel-bundle.md`).

---

## 13. 열린 결정사항 (대표 확인 필요)

1. **매장 "추천" 섹션 기본값**: off(직접 켜야) vs on? (정체성 보수적이면 off 권장)
2. **인플루언서 본인 상품 판매 허용 범위**(both 모드 육성?)
3. **에이전시 rollup 착수 시점**: 지금 vs 나중? (구 "유어샵 3부류" 전제는 2026-08-26 행위 모델로 대체 — §7)
4. **정산 단일화**(payout SSOT·정산신청 폐기) 머니이동 정책 — staging 검증 동반.
5. **1P/3P·에이전시 요율 cutover**(3P 10→5%·에이전시 2→1%) 결제 배선 gated — 대표 승인+staging (`product-ownership-model.md`).
6. **쇼핑탭 재오픈** 시점(`SHOPPING_TAB_HIDDEN`) · 도매몰·유어애즈 소비자 노출 전략.

---

# Part II — 시스템 상세 (Deep Dive)

> Part I 이 "구조/관계"라면, Part II 는 실제 동작하는 서브시스템의 상세. 코드 변경 시 해당 섹션 갱신.

## 14. 인증·세션 시스템

### 14-1. 토큰/세션 모델 (역할별 독립·병렬)
소비자와 각 대시보드 역할은 **독립 토큰**을 병렬 보관 → **이중 로그인** 지원(한 기기에서 소비자+셀러+어드민 동시).

| 역할 | localStorage 키 | 서버 세션(httpOnly) | 만료/갱신 |
|---|---|---|---|
| 소비자(유저) | `user_id`·`user_type`·`session_login`·`active_role` | `ur_session`(카카오) | 세션쿠키 + `/session/establish` 재발급 |
| 사업자 유저(셀러) | `seller_token`(JWT 30일)·`seller_refresh_token`·`seller_id`·`seller_username` | `ud_seller_token` | `useTokenAutoRefresh('seller')` |
| 에이전시 (2026-10-11 새 콘솔) | `agency_console_token` + `agency_console_profile`(유지 끄면 sessionStorage) | — (Bearer 전용) | 7일 · **별도 서명 열쇠**(`JWT_SECRET` 파생 — 공용 `requireAuth` 가 직원 토큰을 사용자로 오해하지 못하게) · 매 요청 직원·에이전시 상태 + `tokens_valid_after` 대조. ⚠️ 옛 `agency_token`/`ud_agency_token` 은 2026-09-04 일몰 잔재(카카오 콜백 잠금 파일에 남음) |
| 어드민 | `admin_token`·`admin_refresh_token` | — | 동일 |
| 도매(공급자) | `ud_supplier_token` | 쿠키 | — |

### 14-2. 로그인 플로우
- **카카오(소비자)**: OAuth → `state` CSRF + `safeRedirect` → 콜백. **iOS 쿠키 미영속** 대응: 세션은 fragment(`#st=`) 티켓 → same-origin `POST /api/auth/session/establish` 로 `ur_session` 200-발급 / 역할토큰은 fragment(`#auth=`, `pending-auth.ts`). 302 Set-Cookie 의존 금지.
- **구글(소비자 · 외국인 손님만 · 2026-11-18)**: 기기 언어가 한국어가 아니고 `GET /api/auth/google/enabled` 가 참일 때만 `/login` 에 버튼(`GoogleLoginButton`). `/auth/google/start` → 구글 → `/auth/google/callback` 에서 **서버가 code 를 교환**하고 id_token 클레임(aud·iss·exp·email_verified)을 본다(Firebase 아님). 신원은 곁표 `user_identities(provider, subject)` — users 에 컬럼 없음. 같은 이메일 회원이 있으면 **잇지 않는다**(`/login?error=email_in_use_kakao`). 세션은 카카오와 같은 `#st=` 티켓. 역할 토큰은 발급하지 않는다(손님 계정만). 자격 `GOOGLE_CLIENT_ID`·`GOOGLE_CLIENT_SECRET` 없으면 전부 무동작.
- **연결 역할 자동발급**: `issueLinkedRoleTokens(DB, jwtSecret, userId)` — `sellers.linked_user_id = userId` (status active/approved) → `seller_token`(30일) 발급. agency 동일. **pending/suspended 는 미발급**. → 사업자 유저는 카카오 로그인 한 번에 셀러 토큰까지.
- **same-email 자동연결**: `KakaoAuthService.upsertUser` 가 `email_verified` + `LOWER(email)=LOWER(?)` + COUNT≤1(모호성 게이트)일 때만 미연결 셀러를 링크(takeover 방어).
- **대시보드 직접 로그인**: `/seller/login`·`/admin/login`·`/agency/login` (이메일/비번 또는 카카오) → 해당 역할 JWT+refresh.

### 14-3. 로그아웃
- `logout(type?)`: type 지정 시 **부분**(해당 역할 쿠키+localStorage), 미지정 시 **전체**. 서버 `clearServerSessionCookies()` 를 **await**(레이스 제거) — 안 지우면 `ur_session` 잔존 → `/api/auth/me` 재인증으로 로그아웃 실패(2026-06-29 근본수정).
- 계정 전환(다른 user.id 로그인): 이전 계정 역할 토큰·핸들 wipe 후 새 응답에서 재설정.

### 14-4. 게이트 (ProtectedRoute)
- `requireSeller`/`requireAdmin`: 해당 토큰 **존재 + JWT exp 유효**(2026-07-02 P1b) 검사. 만료+refresh불가면 로그인으로. `requireUser`: `user_id`/`session_login`.
- **이중 세션 원칙**: `user_type`은 DISPLAY 용. 게이트는 각 역할 토큰만 봄(한쪽 로그인이 다른쪽 자동 로그아웃 유발 금지).

### 14-5. 알려진 취약점 (auth-product-registration-audit)
- **P1(부분수정 2026-07-02)**: 소비자앱 체류 중 seller_token 미갱신 → App 전역 refresh 로 보강. 게이트 exp 검사 추가.
- **P2(✅ 해결 2026-07-04)**: 연결 셀러인데 seller_token 만료/부재 → `/seller/login` 튕김 → **자가치유 구현**: `POST /api/auth/reissue-role-tokens`(requireAuth 소비자 세션 → `issueLinkedRoleTokens` 재사용, rate limit 10/분) + RouteGuards `RoleTokenSelfHeal`(게이트 실패 시 소비자 세션 있으면 1회 재발급 후 통과, 실패 시 기존과 동일 로그인 이동). 잠금 불변식(토큰 존재/exp 검사) byte-불변.
- **UX**: 유어샵(모바일) → 상품등록 = 셀러 대시보드 풀폼 점프. 경량 바텀시트 등록 미구현.

## 15. 결제·정산 시스템

### 15-1. 결제 (Toss V2)
- **게이트웨이 SSOT** `toss-gateway.ts`: `confirmTossPayment`/`cancelTossPayment` — circuit breaker·idempotency-key·금액검증·에러코드(~100) 표준화. **직접 fetch 금지**.
- **확정 경로 2개**: ① 브라우저 `POST /api/payments/confirm` ② Toss `webhook`. **CAS(confirmClaim/confirmPaymentAtomic)로 단일실행 보장** → 재고차감·커미션·발송·딜차감 이중실행 0(winner만 side-effect).
- **확정 side-effect**(waitUntil): 재고차감 → 어필리에이트/영입/공급자 커미션 적립 → 셀러/buyer 알림 → 디지털 access 발급 → KT-Alpha 교환권 발송 → 혼합결제 딜차감. 전부 fail-soft + order_id 멱등.
- **위젯**: `TossPaymentWidget`(V2 widgets, 약관 클릭시점 검증) · 충전 `TossWidgetPayPage`.

### 15-2. 딜포인트
- 충전 1원=1딜(수수료 0, 보너스 0 — 2026-05-22 신뢰 위해 제거). 패키지 5천/1만/… 고액유도(PG 변동비 흡수). 사용=즉시차감(`adjustUserPoints` CAS guardBalance). 원장 `point_ledger`.

### 15-3. 정산 (Settlement)
- 판매 정산: 플랫폼 수수료(3P 5%/1P 0%, `fee-resolver`) 차감 후 성숙(hold, 기본 T+7) → payout. 이용권은 **매장 발송/사용 확인 게이트**.
- 커미션 성숙: 어필리에이트/영입 T+7 + **원천징수**(사업 3.3%/기타 8.8%, `withholdAndLog`) → 지급.
- 역전: 환불 시 `refundOrderFully`+`returns.routes` 에서 커미션 clawback·딜 복원·쿠폰 un-use **대칭**.
- 크론: `auto-settlement`·`payouts-generate`·`influencer-payout`·`agency-auto-settle`·`reconciliation`·`ledger-integrity-check`.

## 16. 주문·환불·반품 라이프사이클
- **주문 status(대문자)**: `PENDING → PAID → DONE`(디지털/이용권) 또는 `PREPARING → SHIPPING → DELIVERED`(배송). 종결: `CANCELLED`/`REFUNDED`/`FAILED`. `payment_status`는 소문자.
- **환불**: `refundOrderFully`(전액)·`returns.routes`(부분 비례) — 캡처된 주문은 status 플립 금지, 반드시 환불경유(딜/커미션/재고/쿠폰 대칭 역전).
- **🎁 선물 받은 이용권(2026-10-11 대표 결정 "받은 뒤엔 환불 막기")**: `gift_from_user_id` 가 찍힌 이용권(또는 그것이 든 주문)은 셀프 취소·주문 취소·환불 요청이 막힌다(`worker/utils/voucher-gift.ts`). 셀러·어드민 환불과 **만료 자동 환불(보낸 사람 결제수단)은 그대로**. 2026-10-12: 선물 링크가 **살아 있는 동안**엔 보낸 사람의 같은 세 경로도 막힌다(먼저 회수 — 친구 쪽 선물이 갑자기 사라지지 않게, `orderHasPendingGift`).
- **반품**: `returns` 도메인. 숙소는 reserve-before-charge + `releaseStays()` 되돌림.

## 17. 알림 시스템
- **채널**: ① 인앱(`notifyUser`/`createDashboardNotification` — 유저/셀러 벨) ② 알림톡(알리고, `alimtalk`) ③ 웹푸시(`push`) ④ Discord(운영). 
- **재시도 크론**: `retry-notifications`·`retry-alimtalk`·`webhook-failed-drain`·`bulk-email-drain`.
- 확정/취소/발송/정산/영입/초대/공구확정 등 이벤트별 발화. 양 확정경로(confirm/webhook) 대칭 배선.
- 🔔 **알림 카탈로그 SSOT `src/shared/notification-catalog.ts`** (2026-11-02 대표 *"TMI 많고, 가입·구매 알림은 하나도 안 와"*):
  ① **어드민 종 = 두 칸** — `업무`(가입·입점 신청·이용권 구매·교환권 교환·승인 대기·환불·정산)가 기본이고 빨간 숫자는 업무만 센다 / `시스템`(크론·성능·리포트)은 옆 칸. 모든 어드민 type 은 이 표에 칸을 정해 등록(시험이 코드를 훑어 강제).
  ② **핵심 사건 알림** — `user_signup`(카카오 신규) · `agency_signup`(이메일 인증·카카오 생성) · `store_registered`(`afterStoreCreated`) · `voucher_purchased`/`gifticon_purchased`(group-buy 딜·카드 · 장바구니) — 보내는 함수 하나 `worker/utils/admin-event-notify.ts`(fail-soft · 응답 뒤).
  ③ **유저·사장님 화면은 읽을 때 다듬는다**(`presentNotification`) — 이모지·영문 상태·어드민 메모·꼬리 안내를 떼고 한 줄로. 숨김 종류(`HIDDEN_FOR_USER`·`HIDDEN_FOR_SELLER`)는 목록·미읽음 숫자 둘 다에서 빠진다. 옛 알림도 같이 깨끗해진다.

## 18. 백그라운드 잡 (크론 60+, `wrangler.toml` 스케줄)
- **정산/재무**: auto-settlement·payouts-generate·influencer-payout·reconciliation·ledger-reconcile·ledger-integrity-check·prospects-commission-activate
- **에이전시**: agency-auto-settle·agency-monthly-invoices/report/tasks·agency-tier-eval·agency-creator-eval·agency-seller-match·agency-store-intro-monthly-bonus·agency-inactive-sellers
- **셀러**: seller-daily-report·seller-churn-detect
- **캐시/성능**: cache-prewarm·cache-warming·group-buy-feed-cache
- **숙소**: stay-checkout-transition·stay-pending-expire·stay-reminder·stay-voucher-expire
- **교환권/외부**: kt-alpha-catalog-sync·kt-alpha-voucher-retry·voucher-expire·youtube-*·shipping-sync·restaurant-geocode
- **운영/안전**: anomaly-detect·disputes-escalation·daily-self-diagnostic·d1-backup·scheduled-cleanup·channel-watchdog·toss-refund-retry·blog-ai-draft(킬스위치)
- **schema-repair-daily**(18 UTC): migrations 누락 컬럼/테이블 자동 보장(신규 컬럼은 다음날 자동 적용 — 또는 어드민 수동 `/api/_internal/repair-schema`).

## 19. 어드민 운영 도구 (101 페이지, `AdminLayout` 그룹)
운영 · 🎯유어애즈 · 🏭도매몰(운영/정산/CS) · 🏪오프라인 공구 · 🛒온라인 쇼핑 · 회원/파트너 · 💰정산/재무 · 검증/CS. 주요: 대시보드·인사이트·퍼널·매출분석·운영가이드·**플랫폼 모델**·어뷰징탐지·환경준비·정산·분쟁·리뷰관리·셀러/에이전시 승인·블로그·유어애즈.

## 20. 캐싱·성능 아키텍처 (잠금)
- **SSR 0-RTT**: `worker/index.ts` HTMLRewriter 가 `__SSR_INITIAL_{MAIN,VOUCHERS,BROWSE,DETAIL,SELLER,CURATOR,WHOLESALE,BLOGPOST,GROUPBUY}__` 주입 + `caches.default` edge read → 첫 페인트 데이터 즉시.
- **edge cache**: `publicCache(useKv:false)` + `CDN-Cache-Control` 분리(브라우저 60 / edge 900). cron `cache-prewarm` HOT_PATHS 워밍.
- **청크 자가복구**: index.html 부트가드 + `chunk-error.ts`(MIME 감지·`__cb` 캐시버스트) + main.tsx 배선 + SPA 셸 `no-cache`. 배포마다 해시회전 → stale HTML 자동복구.
- **로딩 로더**: 단일 URDEAL BrandLoader(라우트전환/유어샵 #root). 상품 이미지 `cf-image`(cdn-cgi 리사이즈) + dominant_color placeholder.

## 21. 보안·컴플라이언스
- **인증/권한**: requireAuth/Seller/Admin/Agency · IDOR(소유권 체크) · 서버 재계산(금액 클라 불신) · Rate limit(`RATE_LIMIT_KV`) · Turnstile(민감) · `safeError`(DB 에러 미노출) · `safeInternalPath`/`safeRedirect`(오픈리다이렉트 방어).
- **개인정보(PIPA)**: 셀러 phone/email 공개 제외 · 토큰 암호화(`encryptToken`).
- **전자상거래법**: 유어샵 MORE INFO 푸터(상호·대표·사업자번호+공정위확인·통신판매업신고·주소) · 원천징수 · 세금계산서(`tax-invoice-gateway`).
- **결제 잠금**: Toss V2 docs audit 잠금(gateway/에러코드/webhook/위젯 SSOT).

## 22. 자동 방어선 (품질 가드 42종)
pre-commit + `verify.yml` + `audit-gate.sh` 가 결정론으로 강제(수동 재감사 스킵 가능): 서비스분리·인증세션RBAC·머니패턴(claim-before-credit/역전대칭/멱등/무환불CANCELLED)·SQL(bind/컬럼/테이블/NOT NULL)·상품종류판별·UI테마(dark variant)·i18n·파일크기 래칫·청크자가복구·auth-쿠키(iOS)·CSV인젝션·로그인게이트·모달z-index·**플랫폼모델 문서동기화** 등. 상세: `docs/AUDIT_INVARIANTS.md`.

## 23. 에러·장애 대응
- Playbook: `docs/ERROR_DEBUGGING_PLAYBOOK.md`(신고 시)·`KNOWN_ERRORS.md`(grep)·`DEV_IMPLEMENTATION_PLAYBOOK.md`(개발 시). 원칙: 추측 금지 → 진단도구 먼저 → 에러 단어 그대로 grep → dual-mode 제거 금지 → 1 commit 1 원인.
- 진행 SSOT: `docs/CURRENT_WORK.md`. 사고 기록: `docs/INCIDENTS.md`.

7. **무상 체험 제공(협찬) 루프** (2026-10-31 대표 확정): 사장님이 이용권 등록 때 "인플루언서 무상 체험 제공"을 켜고
   조건(플랫폼·최소 팔로워·한 달 모집 인원·게시 의무·게시 기한)을 적는다 → 인플루언서가 상세 '팔아보기'에서
   **유어샵에 담기**(고유 링크 판매) 또는 **무료 체험 신청** → 인스타·유튜브·틱톡 **OAuth 연동 팔로워로 자동 판정**
   (`user_sns_links`, 스스로 적은 숫자는 안 믿는다) → 운영자 확인 후 사장님 알림톡(어드민 '원클릭 자동 전송' 스위치) →
   사장님 승인 → 인플루언서가 **노쇼 방지 보증금 = 신청권 1장**(가입 혜택 첫 3회 무료 · 1/5/10장 묶음, 충전한 돈이 아니다)과
   희망 일정 → 사장님이 일정 확정 → **0원 체험 이용권 발급**(`is_experience=1`, 정산 제외) → 방문 · 게시물 링크 →
   완료. 노쇼·게시 미이행은 패널티(180일 안 2회 30일·3회 90일 신청 제한). 보증금은 일정 확정 전 취소·매장 사정 취소면 반환.
   코드 `src/features/seeding/` · 규칙 SSOT `src/shared/seeding.ts` · 신청권 구매 게이트 `seeding_pass_charge_enabled`(기본 OFF).

---

## ✅ 구현 로그

📄 **단계별 commit 기록 → `docs/design/urdeal-platform-model-implementation-log.md`**

(2026-11-01 분리 — 이 문서는 `CLAUDE.md` 가 *"새 세션은 이것으로 구조를 먼저 잡는다"* 고
지시하는 파일이라 거의 모든 세션이 읽는다. 이력은 구조를 잡는 데 필요 없고, **구조 문서에
이력을 쌓는 것**이 `CLAUDE.md` 가 30만 토큰이 된 그 메커니즘이다.)

➕ 새 단계 완료 기록은 **그 파일**에 추가할 것.