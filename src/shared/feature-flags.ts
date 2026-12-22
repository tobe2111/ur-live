/**
 * 🏭 플랫폼 기능 플래그 (SSOT).
 *
 * LIVE_COMMERCE_SUSPENDED — 라이브커머스 **영구 중단** (2026-06-04 잠정 → 2026-06-17 사용자 확정 "안하기로 했어").
 *   true (고정): 셀러 대시보드에서 라이브 방송/송출/쇼츠/라이브분석/캐스팅/후원 등 라이브 메뉴·모드를
 *         전부 숨기고 공구·매장·소싱 경험으로 통일. 코드는 보존(전면 삭제 안 함 — 고위험·이득 0)이되
 *         **재활성 금지** (사용자 영구 결정 — false 로 되돌리려면 사용자 명시 허가 필요).
 *   ⚠️ 새 기능 설계 시 라이브를 "켜질 수 있는 능력 레이어"로 가정 금지 — 능력 모델은 큐레이터→매장(판매)까지.
 */
export const LIVE_COMMERCE_SUSPENDED = true

/**
 * SHOPPING_TAB_HIDDEN — 쇼핑 탭 잠정 숨김 (2026-06-10 사용자 결정, 동네딜 집중 전략).
 *   true: 하단바/PC 탭에서 쇼핑(/browse) 진입을 숨기고 그 자리에 ➕(공구 제안/만들기).
 *         라우트(/browse·/cart·/my-orders)와 모든 쇼핑 코드는 보존 — false 로 바꾸면 즉시 복원.
 */
export const SHOPPING_TAB_HIDDEN = true

/**
 * EXCHANGE_VOUCHER_TAB_HIDDEN: 교환권(기프티콘) 메뉴 숨김 (2026-12-22 대표 "비즈니스모델 개선").
 *   교환권은 딜로만 사는데 딜 충전은 2026-07-18 에 끝났다. 딜이 없는 손님에게는 살 수 없는 목록이라
 *   하단 탭·PC 메뉴 자리를 지금 실제로 살 수 있는 '지도'(내 주변 이용권)에 준다.
 *   true: 메뉴에서만 뺀다. `/vouchers`·상세·보관함·결제는 그대로이고 마이 → 내 딜 → [교환권 쓰기] 로 간다.
 *   false 로 바꾸면 종전 탭이 그대로 돌아온다.
 */
export const EXCHANGE_VOUCHER_TAB_HIDDEN = true

/**
 * REFERRAL_GROUP_DISCOUNT_DISABLED — 친구초대 '동적 가격 할인'(referral_groups 티어) 종료
 *   (2026-06-17 사용자 결정 — 즉시판매 단일가로 통일).
 *   true: "친구 모을수록 더 싸진다"는 동적 티어 할인을 비활성 — 서버 재계산 0%(결제가 불변),
 *         상품상세 생성 UI(ReferralSection) 숨김, 그룹 페이지(/referral/:code)의 할인 문구 숨김.
 *         친구초대 '보너스 딜 적립'(affiliate_ref 기반)은 영향 없음. referral_groups 코드/데이터는
 *         보존 — false 로 바꾸면 즉시 복원.
 */
export const REFERRAL_GROUP_DISCOUNT_DISABLED = true

/**
 * HOSTING_HIDDEN — '공구 호스팅' 카탈로그(/host, /host/new) 진입 숨김 (2026-06-17 사용자 결정).
 *   배경: 유어샵 콘텐츠의 핵심은 '추천 핀'(addPin — 상품 상세/검색에서 1탭 핀). /host/new("공구 열기"
 *         어드민 큐레이션 이용권 호스팅)는 별개 시스템이고, 유어샵 버튼 폴백으로 떠서 혼란 + 동네공구
 *         (community-group-buy)와 중복.
 *   true: 큐레이터 콘솔의 '공구 호스팅' 카드 + 셀러 대시보드 '호스팅' nav + UMeRedirect 폴백을 숨김/우회.
 *         ⚠️ 2026-12-22 화면 파일은 지웠다(옛 주소는 /influencer/settlement 로). false 로 바꿔도 화면은 안 살아난다 — 서버 API 만 남아 있다.
 */
export const HOSTING_HIDDEN = true

/**
 * COMMUNITY_PROPOSAL_HIDDEN — '동네 공구 제안'(community-group-buy) 진입 숨김 (2026-06-18 사용자 결정).
 *   배경: 제안 기능은 (1) 확정 후 실제 결제·바우처 발급으로 가는 다리가 끊김(보증금 정책 미정),
 *         (2) 보증금 = 고객에게 진 부채, (3) 거의 미사용 + 유저 0 단계. 수요 발굴은 카카오/네이버
 *         공개데이터 + 에이전시 영입(어드민 동별 밀도 보드)이 더 싸고 확실 → 잠정 셸브.
 *   true: 소비자 진입(하단바 ➕ · PC 사이드바 '공구 제안' · 홈 동네딜 섹션 · 동네딜 '동네 공구' 탭/배너 ·
 *         마이 RoleCta)을 숨김. 라우트(/community-group-buy/*) · API · DB · 에이전시 뷰는 보존.
 *         ⚠️ 2026-12-22 제안 만들기 화면(/community-group-buy/new)은 지웠다 — 옛 주소는 /group-buy 로 간다.
 */
export const COMMUNITY_PROPOSAL_HIDDEN = true

/**
 * SELLER_PROMO_FIELD_ENABLED — 셀러 딜 등록 화면의 '소개비(promo)%' 입력 + 마진 계산기 노출
 *   (2026-07-05 인플루언서 이용권 공구 엔진 스프린트 §1).
 *   배경: 매장이 딜마다 "추천(핀) 판매 시 인플루언서에게 줄 소개비 N%"를 직접 설정하는 레버.
 *         resolveOrderFees(owner-funded promo 슬라이스)로 실수령 실시간 표시.
 *   ⚠️ **커플링(중요)**: 이 필드가 저장하는 products.referral_commission_rate 는 *라이브 어필리에이트
 *     적립*을 override 한다. 그런데 어필리에이트 재원이 아직 **플랫폼 부담**(promo_funding_source='platform',
 *     기본)이면 매장이 건 소개비를 **유어딜이 대신 문다**(재원 구조 설계의 −14% 누수). 따라서 이 필드는
 *     **owner-funding(promo_funding_source='owner') + 예산캡(commission_budget_enabled)이 스테이징에서
 *     검증돼 라이브로 켜진 뒤에만** 활성해야 안전하다. 그 전까지 기본 false(=미노출) + 서버도
 *     `platform_settings.seller_promo_field_enabled==='true'` 일 때만 referral_commission_rate 저장(이중 안전).
 *   활성 절차: docs/design/commission-funding-restructure.md 의 "§1 authoritative 활성 런북" 참조.
 */
export const SELLER_PROMO_FIELD_ENABLED = false

/**
 * GB_ENGINE_ENABLED — 공구 상태 엔진(상태형·양방향) 표면 노출 (2026-07-06 공구 엔진 완결 스펙).
 *   배경: 이용권은 상품이 아니라 "이용권에 얹는 상태"(gb_mode off|scheduled|live|ended). 매장이 공구를
 *         열면 기간·특가·promo 가 얹히고 끝나면 상시로 복귀. 양방향(매장→인플루언서 / 인플루언서 제안→매장).
 *   ⚠️ **커플링**: 공구 promo 재원은 owner-funding(promo_funding_source='owner') + 예산캡이 스테이징
 *     검증돼 켜진 뒤에만 안전(그 전엔 매장 소개비를 플랫폼이 부담 = 누수). 활성 순서 = SELLER_PROMO_FIELD
 *     와 동일 런북의 4단계(commission-funding-restructure.md §1 런북 + 공구 §5). 기본 false = 표면 미노출.
 *     서버도 `platform_settings.gb_engine_enabled==='true'` 게이트(이중 안전).
 */
export const GB_ENGINE_ENABLED = false

/**
 * VOUCHER_DEAL_PAYMENT_ENABLED — **이용권을 딜로도 살 수 있게** (2026-08-31 대표 방향).
 *
 *   지금까지 딜로 살 수 있는 건 교환권(`deal_only=1`)뿐이고 이용권은 카드 전용이었다.
 *   ⚠️ 그런데 **서버는 원래 이용권에도 `payment_method:'deal'` 을 받고 있었다**
 *   (`group-buy.routes` join 의 상품 조회가 voucher 카테고리 OR deal_only 를 함께 매칭).
 *   화면이 안 내놨을 뿐이라, 직접 POST 하면 통했다. 그래서 이 플래그와 **짝을 이루는 서버 게이트**
 *   (`platform_settings.voucher_deal_payment_enabled==='true'`)는 기능을 여는 동시에
 *   **그 열린 문을 닫는다** — 기본 OFF 면 이용권 딜 결제가 서버에서 거절된다.
 *
 * 🔴 **켜기 전 반드시 선행**: `influencer_deal_bonus_pct` 를 **0** 으로.
 *   보너스 20% 가 살아 있는 채로 열면 이용권 마진(5~10%)보다 보너스가 커서
 *   **팔릴수록 유어딜이 건당 8~14원 적자**다(2026-08-31 실측). 교환권은 마크업 20% 가
 *   보너스를 상쇄해서 괜찮았던 것이고, 이용권엔 그 상쇄가 없다.
 *
 *   활성 순서: ① 교환권 마진 0 + 재계산 ② 딜 보너스 0 + 현금 정산 수수료 ③ 이 플래그 + 서버 키.
 *   ①②는 어드민에서, ③은 이 상수(배포)와 어드민 키를 함께 — 이중 안전.
 *
 * ✅ **2026-09-04 대표 지시로 켠다** (*"머지하고, 너가 직접 켜줘"*). 선행 조건은 라이브 실측으로
 *   확인했다 — `influencer_deal_bonus_pct = 0`(적자 조건 해소). ⇒ 이제 **유일한 스위치는
 *   서버 키** `platform_settings.voucher_deal_payment_enabled` 다. 그 키가 꺼져 있으면 버튼은
 *   보이되 누를 때 서버가 `DEAL_PAYMENT_NOT_ALLOWED` 로 막고 화면이 안내한다(`deal-join-error.ts`).
 *   되돌리려면 그 키를 `false` 로 — 배포 없이 즉시.
 */
export const VOUCHER_DEAL_PAYMENT_ENABLED = true

/**
 * TOPUP_DISABLED — '딜 충전'(현금→딜 유상 충전) **서비스 전체 종료** (2026-07-18 대표 확정
 *   "딜 포인트 충전 자체를 빼자 우리 서비스에서" — 앱 전환 시 Apple IAP 30% 이슈 원천 제거).
 *   딜 = **적립 전용 리워드 통화**로 전환: 친구초대·추천(핀)·커미션 등 무상 적립과 딜 *사용*
 *   (교환권 딜결제·혼합결제 차감)·환불 복원은 전부 불변 — 유상 충전 *진입*만 닫는다.
 *   true: 충전 진입점 전부 숨김/안내 전환(/points/charge 라우트 게이트 + 홈 딜모으는법 · 마이 ·
 *         교환권 잔액카드 · 딜내역 · 잔액부족 CTA) + 서버 /api/points/charge/init 403.
 *   보존: 충전 코드·라우트·성공/확인 페이지(/points/charge/success — 배포 시점 진행중 결제 완결용)·
 *         어드민 충전 모니터링(과거 데이터). false 로 바꾸면 즉시 복원(가역).
 */
export const TOPUP_DISABLED = true

/**
 * VOUCHER_CART_UI_ENABLED — 이용권 '장바구니에 담기' **진입점** (2026-09-15 신설).
 *   false: 공구/이용권 상세의 담기 버튼을 숨긴다. 단일 구매는 무영향.
 *
 * 🩸 **왜 생겼나**: 담기 버튼을 서버 게이트(`platform_settings.voucher_cart_enabled`)와 묶지 않고
 *   내보냈더니, 게이트가 꺼진 라이브에서 **담기는 되는데 결제가 안 되는 막다른 길**이 생겼다
 *   (담으면 `cart_items` 에 남고, 결제하면 "장바구니 결제는 아직 준비 중입니다" 403).
 *   초대해 놓고 못 사게 하는 화면이라, 아예 안 보이는 편이 낫다.
 *
 * 🔑 **스위치가 둘이다 — 켤 때 반드시 같이 켠다**:
 *   ① 서버 `platform_settings.voucher_cart_enabled = 'true'`  (보안 경계 — 이쪽이 진짜 게이트)
 *   ② 이 상수 `true` + 배포                                    (화면 진입점)
 *   ①만 켜면 아무도 담을 수 없고, ②만 켜면 다시 막다른 길이 된다.
 *   절차: `docs/STAGING_CHECKLIST.md` S-CART.
 */
export const VOUCHER_CART_UI_ENABLED = false

/**
 * IOS_HIDE_DIGITAL_TOPUP — iOS 네이티브 앱에서 '딜 충전'(순수 디지털 포인트)을 숨기고
 *   외부 브라우저로 유도 (Apple 인앱결제(IAP) 정책 대비). 2026-06-27 메커니즘 신설.
 *   배경: 애플은 앱 내 디지털 재화에 자사 IAP(30%) 강제 가능. 단, 유어딜 딜은 공구/숙소/교환권
 *         (대부분 실세계 상품·서비스) 결제용이라 외부결제 허용 여지도 있어 **거절 여부 미확정**.
 *   ⚠️ 기본 false (현행 유지) — 미리 켜면 매출/UX 손실. **애플 심사에서 IAP 사유로 거절되면 true 로**
 *     전환(딜충전 진입 `/points/charge` 만 게이트, `/pay/widget` 범용결제·실물·숙소는 영향 0).
 *   true: iOS 네이티브에서 `/points/charge` 진입 시 외부 브라우저(웹)로 충전 유도.
 */
export const IOS_HIDE_DIGITAL_TOPUP = false

/**
 * SELLER_STORE_ONLY_MODE — 셀러 대시보드 = 순수 '매장 운영 콘솔' (2026-07-19 대표 확정
 *   "온라인 판매·소싱은 필요없다 — 이용권 파는 매장 업주만을 위한 형태로. 상품은 유어샵에서만").
 *   true: 셀러 nav 에서 **온라인 상품 관리(/seller/products)·도매 소싱(/seller/supply)** 을 전 셀러
 *         타입에서 숨김(심플모드 여부 무관). 상품(물건) 판매는 유어샵(/u/{handle})으로 일원화 —
 *         nav 에 '내 유어샵' 진입 추가. 대납 검토(/seller/proxy-products)는 이용권 그룹으로 이동.
 *         라우트·API·데이터 전부 보존(직접 URL 진입 가능) — false 로 바꾸면 즉시 복원(가역).
 *   ⚠️ 도매몰(판매사/제조사)은 별도 서비스(/wholesale) — 이 플래그와 무관(서비스 분리).
 */
export const SELLER_STORE_ONLY_MODE = true

/**
 * SELLER_COUPONS_HIDDEN — 셀러 쿠폰 메뉴 숨김 (2026-09-26 대표 *"쿠폰은 앞으로 필요없을 것
 *   같은데? 확인해줘"* → **라이브 실측으로 확인됨**).
 *
 * 📏 실측(2026-09-26, 라이브 D1):
 *   - `coupons` 테이블 **1행** — `WELCOME2026`("카카오 채널 추가 감사 쿠폰"), 2026-04-17 생성.
 *     그 행의 `seller_id` 는 **NULL** = 어드민이 만든 플랫폼 쿠폰이지 셀러 쿠폰이 아니다.
 *   - ⇒ **셀러가 만든 쿠폰은 0건.** 셀러 11곳 중 아무도 이 화면을 쓴 적이 없다.
 *   - `promo_codes` 0행 · `district_coupons` 0행 · `user_coupons` 2행(위 플랫폼 쿠폰을 받은 것).
 *
 * 🧭 그리고 할인 수단이 이미 셋 더 있다 — 이용권 자체의 정가↔판매가 · 딜 포인트 · 소개비(promo).
 *   쿠폰은 넷째 수단이라 겹치고, 겹치는 수단은 정산 계산을 복잡하게만 만든다.
 *
 * true: 셀러 nav 에서 `/seller/coupons` 숨김. **라우트·페이지·API 는 그대로 둔다**(가역) —
 *       어드민 쿠폰(`/admin/coupons`)과 상권 페이백은 별개 기능이라 무관하다.
 * 되돌리려면 이 값을 false 로. 숨김 상태에서도 검색·직링크로는 여전히 닿는다.
 */
export const SELLER_COUPONS_HIDDEN = true

/**
 * MATCHING_ENABLED — 인플루언서↔업체 성과기반 매칭 **어드민 전용 내부 도구** 노출 (2026-07-14).
 *   배경: 팔로워가 아니라 **실제 전환**(유입→방문→재방문, inflow_clicks·voucher_visits)으로 매칭.
 *         유어애즈 인플루언서 발굴 패널 옆 `sec-matching` 섹션 — 직영 에이전시(운영자)가 매칭 판단.
 *         매장·인플루언서 공개 뷰는 데이터·법무 충분해지면(나중).
 *   ✅ 2026-07-18 true 전환(대표 "자동으로 켜둬") — **실질 게이트는 어드민 잠금**: 이 플래그가 true 여도
 *      **어드민 로그인(admin_token) + 서버 `requireAdmin`(비어드민 403)** 이라 소비자/광고주 노출 0.
 *      읽기 전용·머니 무접촉이라 상시 ON 이 안전 — 데이터 없으면 목업 미리보기, 쌓이면 실측 자동 전환.
 *      false 로 내리면 어드민에게도 즉시 숨김(가역).
 *      정산(머니)은 별도 스위치(env MATCHING_SETTLEMENT_ENABLED, 기본 OFF 유지) — 이 플래그와 독립.
 */
export const MATCHING_ENABLED = true


/**
 * ADS_AI_HIDDEN — 유어애즈 **AI 기능 노출 숨김** (2026-07-28 대표 결정 "AI 기능 안 쓸 거야").
 *   배경: 라이브 점검에서 `/api/ads/ai-marketer`·`/content/generate` 가 전 계정 503 `NOT_CONFIGURED`
 *         (ur-ads 워커에 ANTHROPIC_API_KEY 미설정). 대표가 **키를 넣지 않기로 확정** → 화면에만 남은
 *         AI 메뉴가 광고주에겐 '눌러도 안 되는 버튼' + 내부 문구("Anthropic API 키 설정 후 사용") 노출.
 *   true: 대시보드 'AI 스튜디오' 탭(콘텐츠 생성·AI 마케터)과 소개 페이지(/ads)의 AI 홍보(기능 섹션·
 *         요금제 문구·푸터 링크·메타 description)를 숨김. 옛 딥링크(?tab=ai·#sec-ai)는 홈 탭으로 폴백.
 *   ⚠️ 서버 라우트(/api/ads/ai-marketer·/content/*)·컴포넌트·엔타이틀먼트는 **전부 보존** — 키를 넣고
 *      이 플래그만 false 로 되돌리면 즉시 복원(가역). 어드민 매칭 AI 근거(admin-matching)는 별개(무관).
 */
export const ADS_AI_HIDDEN = true


/**
 * REGION_PAGES_ENABLED — 도시별 색인 페이지 `/region/*` 노출 (2026-08-03 대표 지시 —
 *   "도시별로도 보이게" + "이전으로 돌아갈 수도 있게끔 해두자").
 *
 *   배경: 지금까지 지역 필터는 URL 이 아니라 localStorage(`ur_home_region_v1`)에만 있었다.
 *         **URL 이 없으면 검색엔진에 그 페이지는 존재하지 않는다** — "강남 이용권"으로 우리가 뜰
 *         방법이 0 이었다. 2026-08-03 실측(활성 딜 329건)에서 45개 시군구 중 31곳이 딜 3개 이상이라,
 *         지금 당장 색인 가치가 있는 페이지가 40개 넘게 만들어진다.
 *
 *   true: `/region`·`/region/:sido`·`/region/:sido/:sigungu` 라우트 + 홈 하단 지역 링크 그리드 +
 *         sitemap 지역 URL 발행.
 *   false: **즉시 전면 롤백** — 홈 그리드 미노출 · sitemap 지역 URL 0 · 지역 페이지는 `noindex`.
 *         라우트/컴포넌트/API(`/api/regions`)는 보존하므로 이미 나간 링크가 404 로 죽지 않는다
 *         (색인된 URL 을 404 로 만드는 건 되돌리기 가장 비싼 실수다 — 회수에 수 주가 걸린다).
 *
 *   ⚠️ 홈 상단·피드·모바일 지도 홈은 이 기능과 **무관하게 무변경**이다. 플래그를 내려도 홈은
 *      2026-07-19 확정 구조 그대로 남는다.
 */
export const REGION_PAGES_ENABLED = true


/**
 * REGION_COUNT_INCLUDE_DEMO — 지역 집계에 **데모 딜 포함** (2026-08-03 대표 결정 "포함시키자").
 *
 *   배경(실측): `/region/*` 배포 직후 라이브 판정에서 지역 페이지가 사실상 비어 있었다.
 *   활성 딜 329건 중 **328건이 데모 시드**(`slug` 가 `demo-`)이고 실제 상품은 1건뿐이라,
 *   데모를 빼면 색인 문턱(딜 3개)을 넘는 지역이 0개였다.
 *
 *   true(현재): 데모를 집계에 넣는다 → 지역 페이지 40여 개가 채워지고 sitemap 에 실린다.
 *   false: 실제 상품만 센다.
 *
 *   ⚠️ **알고 택한 트레이드오프다.** 세션이 반대 의견을 냈고(검색 유입자가 못 쓰는 데모 상품
 *   페이지에 착지 · 품질 낮은 페이지 대량 색인은 배포로 되돌아오지 않음) 대표가 포함으로 확정했다.
 *   되돌릴 때는 이 플래그만 false 로 — 다만 **이미 색인된 URL 은 즉시 사라지지 않는다**(재크롤링
 *   대기). 그래서 이 값은 "언제든 되돌릴 수 있는 스위치"가 아니라 **한 방향으로 비용이 붙는 결정**이다.
 *
 *   데모 딜은 소비자 홈 피드에도 이미 노출된다(후순위 정렬) — 지역 페이지만 다르게 세면 홈은
 *   가득한데 지역은 비는 불일치가 생긴다는 점도 이 결정의 근거였다.
 */
export const REGION_COUNT_INCLUDE_DEMO = true


/**
 * HOME_SHOWCASE_ENABLED — 홈 쇼케이스(④히어로 · ①카테고리 섹션 · ③중간 배너) 노출
 *   (2026-08-04 대표 시안 승인 "좋다 이렇게 가자" — 여기어때 메인 참고, 쓸만한 것만 차용).
 *
 *   시안: `docs/design/home-showcase-2026-08.md` · 아티팩트로 먼저 보시고 확정.
 *
 *   true: PC 홈 최상단에 히어로 배너(배경 이미지/영상 + 검색바), 딜 그리드 위아래로
 *         주제별 섹션(+더보기)과 중간 배너.
 *   false: **즉시 전면 롤백** — 셋 다 미노출. PC 홈이 2026-07-19 확정 구조(단일 그리드)로 복귀.
 *
 *   ⚠️ **모바일 홈은 이 플래그와 무관하게 무변경**이다. 모바일은 풀스크린 지도
 *   (`RestaurantMapPage`)이고 2026-07-15 대표 결정("홈=지도")이 그대로 살아 있다.
 *   모바일까지 섹션형으로 바꾸는 건 그 결정을 되돌리는 별도 판단이다 — 여기 섞지 말 것.
 *
 *   🚫 데이터가 없으면 각 블록이 **스스로 사라진다**(플래그와 별개): 배너 0건 → 미노출,
 *   상품 0건인 섹션 → 서버가 목록에서 제외. 대표가 배너에 정한 원칙
 *   ("올리지 않으면 아예 보이지 않도록")을 셋 모두에 적용했다.
 */
export const HOME_SHOWCASE_ENABLED = true


/**
 * CAMPAIGN_SIGNUP_ENABLED — 캠페인 인플루언서 모집 신청 페이지(/campaign/:code) 노출 (2026-08-09).
 *   배경: 방배 상권 캠페인 인플루언서 모집 — 신청 = 유어딜 인플루언서 파트너 등록(카카오 계정 +
 *   프로필 + 동의 2종 + ref 링크 즉시 발급). 캠페인 목록은 `shared/campaign-signup.ts` 레지스트리.
 *   true: /campaign/{code}(예: bangbae) 라우트 노출. 링크로만 진입(홈/네비 미노출·sitemap 미제출).
 *   false: 라우트만 숨김(가역) — **기존 가입·/creators 신청과 게이트 분리**라 그쪽엔 영향 0.
 *   개별 캠페인의 접수 종료는 이 플래그가 아니라 레지스트리의 `active: false` 로(페이지가 종료 안내 렌더).
 */
export const CAMPAIGN_SIGNUP_ENABLED = true

/**
 * CONSUMER_LANGUAGE_SWITCH_HIDDEN — 소비자 **언어 전환 UI 숨김** (2026-08-11 대표 "모두 진행해").
 *
 * ## 왜
 * 마이 페이지(`LanguageSection`)에 6개 언어 전환이 노출돼 있는데, **번역이 반쯤 비어 있다** —
 * 라이브 실측 `[TODO:xx]` 채움 항목이 언어당 **289개**(`introduce` 65 · `register` 37 · `faq` 36 ·
 * `orderDetail` 35 · `groupbuy` 28 · `referral` 18 …). 눌러 보면 일부만 번역되고 나머지는 한국어인
 * **어중간한 화면**이 된다. 게다가 이 서비스는 `urdeal.kr` **한국 전용**이고 글로벌은 폐기(#804)라
 * 그 문을 열어 둘 이유가 없다.
 *
 * ## 무엇을 하나
 * true: ① 마이의 언어 카드 미노출 ② `detectInitialLanguage()` 가 **항상 ko** 를 반환.
 *   ②가 없으면 **이미 en 으로 바꿔 둔 사용자가 되돌릴 문이 사라져 갇힌다**(스위치는 숨겼는데
 *   저장된 선택은 남아 있으므로). 그래서 숨김과 고정은 **한 쌍**이다.
 *
 * ## 되살리려면
 * `false` 로 바꾸면 즉시 복원(가역). 번역 파일·6개 언어 동기 가드(`check-i18n-sync`)·
 * `LanguageSection` 컴포넌트·셀러 대시보드 언어 전환은 **전부 그대로 둔다** — 지운 게 아니라 닫은 것이다.
 * (`[TODO:xx]` 표식이 화면에 나가는 것 자체는 `src/i18n.ts` 의 `stripTodoMarker` 가 별도로 막는다.)
 */
export const CONSUMER_LANGUAGE_SWITCH_HIDDEN = true


/**
 * 🌇 2026-09-04 — `AGENCY_DASHBOARD_SUNSET` 플래그를 **제거**했다. 일몰 게이트가 아니라
 * 에이전시 자체가 사라졌기 때문이다(라우트·페이지·API·크론 전부 삭제). 플래그로 되살릴 수 있는
 * 것이 없으므로 플래그가 남아 있으면 "끄면 돌아온다"는 잘못된 신호가 된다.
 * 중개는 이제 셀러 대시보드 계정 + `seller_operators` 가 맡는다 — docs/design/store-operator-model.md
 */

/**
 * SELLER_DORMANT_HIDDEN — **한 번도 쓰인 적 없는 셀러 메뉴 셋** 숨김
 *   (2026-09-26 대표 *"나머지도 다 해줘. 그리고 뺄 것들 빼자"*).
 *
 * 📏 실측(2026-09-26, 라이브 D1 — 셀러 approved 9곳 · suspended 2곳):
 *   | 메뉴 | 행 수 | |
 *   |---|---|---|
 *   | 숙소 — **셀러 소유** 상품 | **0** (`stay_voucher` 77건 전부 `seller_id IS NULL` = 플랫폼 데모) |
 *   | 숙소 예약 (`stay_bookings`) | **0** |
 *   | 체험 캠페인 (`experience_campaigns` / `_entries`) | **0 / 0** |
 *   | 후기 인증 (`kakao_review_submissions`) | **0** |
 *
 * 🧭 쿠폰(`SELLER_COUPONS_HIDDEN`)과 **같은 판정**이다 — 화면은 있는데 아무도 쓴 적이 없다.
 *   메뉴가 길수록 진짜 일감(주문·이용권·정산)이 묻히므로 내린다.
 *
 * ⚠️ **숙소는 2026-09-26 같은 날 마이 안에 만든 것**이다(대표 *"이용권 등록, 숙소까지 해줘"*).
 *   지운 게 아니라 **접은 것** — 라우트·페이지(`SellerStaysPage`)·API·데이터 전부 그대로다.
 *   숙소업 매장이 들어오면 이 값을 false 로 바꾸는 순간 되돌아온다.
 *   🧹 **2026-10-01 정정**: 여기 `StaysSheet` 도 보존 대상으로 적혀 있었는데, 그 파일은
 *   철거로 지워졌다(마이 안 **사본**이었다 — 원본은 `/seller/stays`). 플래그를 켜면 나브가
 *   그 주소를 보여 주고 전체 도구가 시트로 연다(`canOpenInSheet`) — 복구는 여전히 **플래그 하나**다.
 *
 * ❌ **리뷰(`/seller/reviews`)는 여기 넣지 않았다.** `product_reviews` 11.9만 행 중 셀러 소유
 *   상품에 달린 것이 0인 건 사실이지만, 원인이 "아무도 안 써서" 가 아니라 **셀러 소유 활성 상품이
 *   아직 1개뿐**이라서다. 상품이 늘면 리뷰는 저절로 붙는다 — 같은 0이라도 뜻이 다르다.
 *
 * true: 셀러 nav·탭에서 숙소 묶음 / 체험 캠페인 / 후기 인증을 내리고, 마이 이용권 시트의
 *       숙소 줄도 함께 감춘다(두 표면이 갈리지 않게 **같은 플래그 하나**를 본다).
 */
export const SELLER_DORMANT_HIDDEN = true

/**
 * PERSONAL_BROKER_SIGNUP_DISABLED — 개인 카카오 계정이 `/store/new` 에서 **남의 매장을 '중개'로 새로 등록**하는 길을 닫는다
 *   (2026-10-11 대표 *"모두 다 하자"* — 결재 `docs/decisions/2026-10-11-agency-ideal-open-questions.md` 안 1).
 *   대신 등록·운영은 **에이전시 계정(이메일)** 하나로 모은다 — 에이전시 콘솔 `/agency` 의 [매장 대신 등록].
 *   true: 등록 모달의 '중개·대행사에요' 를 고르면 에이전시 안내로 바뀌고, 서버 `POST /api/seller/stores` 가
 *         `channel:'brokered'` 를 410(`BROKERED_VIA_AGENCY`)으로 거절한다.
 *   보존: 이미 등록된 중개 매장과 그 운영자·요율·승계 코드는 **그대로**(이전은 3단계 — 머니 경로).
 *         false 로 바꾸면 즉시 다시 열린다(가역).
 */
export const PERSONAL_BROKER_SIGNUP_DISABLED = true

/**
 * KAKAO_REVIEW_BONUS_ENABLED — 사용한 이용권의 '카카오맵 후기 작성하고 보너스 받기' (2026-10-12 대표 *"카카오맵 후기 관련 보너스 지금 없어"*).
 *   false: 내 이용권(지난 이용권 카드·사용 모달)의 후기 보너스 버튼을 숨기고, 서버 `POST /api/review-bonus/submit` 을
 *          410(`REVIEW_BONUS_OFF`)으로 닫는다. 없는 혜택을 약속하는 버튼이 화면에 남아 있었다.
 *   보존: 제출 내역·어드민/매장 검증 큐·레벨 API 는 그대로(과거 제출분 처리). true 로 바꾸면 즉시 복원(가역).
 */
export const KAKAO_REVIEW_BONUS_ENABLED = false

/**
 * GIFT_SEND_HIDDEN — 쇼핑 상품 상세의 [선물] 버튼 숨김 (2026-11-24 대표 결정 "숨기기").
 *   배경: 선물하기(`features/gifts`)는 2026-04-28 에 받기 화면까지만 만들고 결제·알림톡 연결이 '후속' 으로 남은
 *         미완성 기능이다. 라이브 D1 에 `gifts` 표도 없어(migrations/0237 미적용) 버튼을 누르면 **항상 오류**였다.
 *   true: 상품 상세의 떠 있는 [선물] 버튼과 보내기 창을 그리지 않는다. 받기 링크(`/gift/claim/:token`)·API·코드는 보존.
 *   되돌리려면: 결제 연결 + `gifts` 표 생성을 먼저 끝낸 뒤 false 로(그 전에 켜면 다시 오류 버튼이 된다).
 */
export const GIFT_SEND_HIDDEN = true

/**
 * SHIPPING_DEALS_OPEN — **배송 공구**(택배로 받는 기간 한정 특가 공동구매) 입구 노출 (2026-12-12 대표 확정
 *   *"B로 해볼까. 누가파는지는 1,3을 할 것 같고. 기간 한정 특가 형식 공구."*).
 *   true : 폰 홈 카테고리 줄 끝 · PC 상단 둘째 줄에 「배송 공구」 링크(→ `/shipping-deals`).
 *   false: 입구만 숨긴다. 화면·API 는 살아 있어 어드민이 주소로 미리 볼 수 있다.
 *   ⚠️ 시범 상품(브랜드 직접 입점 · 인플루언서/대행사 소싱)을 등록하고 어드민 공구 조종석에서 특가를 걸기 전엔
 *      켜지 말 것 — 빈 화면으로 들어가는 문이 된다. 결재 `docs/decisions/2026-12-12-shipping-group-buy.md`.
 *   🧱 서비스: 유어딜(소비자). 도매몰·공구 서비스(운영자 몰) 상품은 API 가 본진 스코프로 거른다.
 */
export const SHIPPING_DEALS_OPEN = false
