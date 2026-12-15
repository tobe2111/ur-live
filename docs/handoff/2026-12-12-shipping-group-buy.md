# 2026-12-12 배송 공구 1단계

서비스: 유어딜(소비자). 결재 `docs/decisions/2026-12-12-shipping-group-buy.md`.

## 완료분
- 입구 스위치 `SHIPPING_DEALS_OPEN`(feature-flags, **false**) · 판정 SSOT `src/shared/shipping-deals.ts`
- 공개 API `src/features/shipping-deals/api/shipping-deals.routes.ts` (`GET /api/shipping-deals`, `GET /api/shipping-deals/session/:id`)
  — 가격은 주문과 같은 `loadGbOrderPricing` 으로 만든다(표시 = 청구).
- 화면 `/shipping-deals` (`src/pages/ShippingDealsPage.tsx` + `shipping-deals/ShippingDealRow.tsx`)
- 상품 상세: 진행 중 특가면 공구가·할인율·남은 시간 표시, 바로구매 단가도 공구가(`product-detail/ShippingDealBanner.tsx`, `ProductHeader.priceNote`)
- 입구: 폰 홈 카테고리 줄 끝(`HOME_EXTRA_TABS` — 워커 홈 첫 화면도 같은 표) · PC 상단 둘째 줄(`PC_TOPNAV_SERVICES` + `DesktopTopNav`)
- 가드 `src/tests/unit/shipping-deals-2026-12-12.test.ts`(주입 1건 확인: 바로구매 단가 되돌림 → 빨강)

## 이어받는 세션의 첫 액션 (대표가 "배송 공구 이어서" 라고 했을 때만)
1. 어드민에서 시범 상품 1개를 대리 등록(택배 카테고리, `mall_id` 본진) → `/admin/vouchers` 공구 조종석에서 특가·마감 저장
2. `curl -s https://urdeal.kr/api/shipping-deals` 에 그 상품이 `live` 로 나오는지, 상세 `/products/<id>` 의 표시가와 결제 화면 견적이 같은지 확인
3. staging 실결제 1건(택배 주문 → 배송완료 → 정산 원장) 뒤 `SHIPPING_DEALS_OPEN = true`

## 이번에 틀렸던 판단
- 처음엔 상세 특가 줄을 `ProductHeader` 바깥에 두었더니 여백 없이 판매자 줄 위에 붙었다(캡처로 발견) → 가격 바로 위(`priceNote`)로 옮김.
- `product-detail` 은 공구 세션을 몰랐다 — 특가가 걸리면 상세는 상시가, 결제는 공구가였다. 이번에 맞췄다.

## 남은 결정/대기
- 장바구니 화면 단가(결제 견적은 공구가) · 브랜드 판매자 화면(매장 전용 모드) · 대행사 몫 레일 — 결재 파일 "남은 일".
- 특가가 있는 상품의 상세는 세션 조회 뒤 가격 위 한 줄이 생긴다(첫 화면 뒤 밀림 가능) — 켜기 전에 `measure-live-vitals` 로 잴 것.

---

# 2026-12-13 2단계 — 택배 소개비 · 인플루언서 전용 특가 · 화면

1단계 머지: PR #2574 → `c9535f0`. 결재 `docs/decisions/2026-12-13-shipping-referral-exclusive-price.md`.

## 완료분
- 택배 소개비 `src/worker/utils/shipping-referral.ts` — 적립(`creditOrderCommissions` 'store_deal' 축) · 회수(전액 환불 + 반품, 부분 비율) · 성숙 게이트(`influencer-payout` cron, 배송완료+7일 또는 구매확정). 적립·회수 본체는 이용권/숙소 함수 재사용.
- 전용 특가 `src/worker/utils/gb-influencer-sessions.ts` + `loadGbOrderPricing(…, refId)` + 매장 API `GET/PUT/DELETE /api/seller/gb/:id/influencers` + 상세 API `exclusive` 플래그.
- 화면: `seller-product-edit/ShippingDealPanel.tsx`(기간 특가 + 전용 특가) · 상품 상세 「이 상품 팔기」(`product-detail/ShippingSellRow.tsx` — 같은 딜 % 조회·같은 담기 API) · 장바구니 담기 단가 = 특가.
- 가드 `shipping-referral-2026-12-13.test.ts`(주입 5) · `gb-influencer-sessions-2026-12-13.test.ts`(주입 4). 시험 2개 갱신(축 목록 4개 · 에이전시 좌석 막은 칸 3개).

## 이어받는 세션의 첫 액션 (대표가 "배송 공구 이어서" 라고 했을 때만)
1. `SHOPPING_LEDGER_ENABLED` 를 켤지 판단(켜지 않으면 택배 매장 수동 정산에 소개비 차감이 안 들어간다).
2. staging `docs/STAGING_CHECKLIST.md` S-SHIPREF-1~8 → 그 뒤에만 `SHIPPING_DEALS_OPEN = true`.

## 이번에 틀렸던 판단
- 반품 환불에서 소개비를 **전액** 회수하게 처음 짰다 — 반품은 부분일 수 있어 환불액 비율로 고쳤다.
- 상세에서 `SellThisCard` 를 그대로 lazy import 했더니 CI `surface-chunk-runtime` 이 이용권 상세 첫 화면 청크 33 → 35 로 잡았다(묶음기가 `usePinAction` 을 공유 봉투로 쪼갬). 상품 전용 작은 줄(`ShippingSellRow`, `curatorApi` 만 사용)로 바꿔 33 복귀.
- 「이 상품 팔기」 노출 조건을 `!pickupProduct` 로 썼는데 그건 픽업 정보 유무일 뿐 이용권 여부가 아니다 → `isShippingDealProduct` 로.

## 남은 결정/대기
- 홈 입구 위치(① 「전체」 옆 ② 「유어쇼츠」 자리 ③ 홈 중간 배너) — 대표 답 대기.
- 배송 공구 목록(`/shipping-deals`)은 일반 특가만 보인다(전용 특가는 그 링크로 들어온 상세·결제에서만).

## 3. 실결제 점검 준비 (2026-12-13 저녁)

- **틀린 판단**: 2단계 결재에 "`SHOPPING_LEDGER_ENABLED` 가 켜져 있어야 한다" 고 *전제*로만 적고 적립을 무조건 켰다. 실측해 보니 그 게이트는 꺼져 있었다 → 택배 소개비가 붙으면 유어딜이 대신 냈을 것. 적립을 스위치 `shipping_referral_enabled`(없으면 꺼짐) 뒤로 옮겼다. 어드민 게이트 표(OPS_GATES)에 등록.
- **#2576 의 청크 회귀**: auto-merge 가 chunks 검사 빨간 채로 머지했다(필수 검사가 아니었다). #2577 로 33 복구.
- **점검을 세션이 못 끝내는 이유**: ① 실제 결제는 대표가 한다(STAGING_CHECKLIST 규칙) ② 시험 매장(27·28, 주인 user 44) 비밀번호가 세션에 없다 ③ `SHOPPING_LEDGER_ENABLED` 는 Pages 환경변수라 세션에 쓰기 길이 없다(ops 워크플로는 Pages→워커 복사만 한다).
- **이어받는 세션의 첫 액션**(대표가 이어서 하라고 했을 때): 대표가 시험 매장 로그인을 넘기면 그 매장에 택배 상품 30,000원 + 딜(테스트인플C user 37, 5%) → 대표가 `?ref=37` 로 결제 → `./q.sh "SELECT * FROM influencer_attributions ORDER BY id DESC LIMIT 3"` · `shipping_referral_claims` · `ledger_entries` 로 판정.
- **시험 매장 새로 만듦(12-13 대표 "새 시험 매장 만들어서 진행해줘")**: 사장 user 53 · 인플 user 54(이메일 가입, 비밀번호는 레포에 없음) · 매장 seller 32 「[테스트] 배송공구 시험점」(어드민 승인) · 상품 3125(2,000원, food) · 딜 id 2(5%, active).
- **실측으로 잡은 결함**: `findActiveDealsForSeller` 가 users JOIN 에서 `status` 접두어 누락 → 'ambiguous column' → 늘 빈 목록 → 전용 특가를 아무에게도 못 건다. 진짜 SQLite 시험 추가(`influencer-deals-for-seller-2026-12-13`).

## 4. 이용권과 섞임 금지 + 상품별 외부 검색 노출 (2026-12-14)

대표: *"각 제품마다 검색 노출/ 미노출 정할 수도 있나?"* → *"이용권이랑 같이 뜨면 안돼. 그리고 검색 노출이라는 건 구글이나 외부 사이트에 노출되는걸 얘기하는거야."*

- **섞임 전수 조사**: 홈 피드·지도·지역·브랜드·검색은 이미 서버에서 이용권만 낸다. 섞일 수 있던 곳은 넷 — ① 유어샵 핀(+담기·추천) ② 매장 페이지 `/s/:id`·유어샵 동봉 「내 상품」 ③ 찜 ④ 홈 수동 섹션. 전부 `notShippingProductSql`(shared/shipping-deals-sql.ts)로 막고, 유어샵 담기·섹션 담기는 거절, 택배 상세엔 찜 버튼을 안 그린다. 라이브 영향 실측: 택배 상품은 시험 상품 3125 하나뿐, 핀·찜·섹션 0건.
- **외부 검색 노출**: 판매자 상품 수정 화면 맨 아래 스위치(`SearchVisibilityPanel`, 에이전시 좌석엔 안 그림) → `PUT /api/seller/gb/:id/search-visibility`. 끄면 상세 서버 메타·화면 `<SEO>` 가 noindex, sitemap 에서 빠짐(IndexNow 도 sitemap 을 읽어 함께 빠진다). 사이트 안 검색은 그대로. 상세 KV 캐시 60초라 최대 1분 뒤 반영.
- **틀린 판단**: SQL 판정을 처음에 `category IN (…)` 로 썼다 — 걸러내기(WHERE)는 같지만 섹션 담기 거절처럼 `NOT` 으로 쓰면 카테고리가 비어 있는 택배 상품이 새어 든다. `COALESCE(category,'')` 로 고치고 시험이 부정형도 대조한다.
- 가드 `shipping-voucher-separation-2026-12-14.test.ts` · `search-visibility-2026-12-14.test.ts`(둘 다 일부러 깨뜨려 빨강 확인).

## 5. 빈틈 메우기 (2026-12-14 대표 "응 다 해줘 이상적으로")

- **틀린 판단(#2589)**: 검색 노출 스위치를 모든 상품 수정 화면에 두고 효과는 `/products/:id` 에만 걸었다. 이용권(`/pass`)·숙소(`/stays`)는 꺼도 색인됐다 → 상세 API 두 곳에 `search_hidden`, 서버 메타 두 빌더·화면 `<SEO>` 두 곳·sitemap 이용권 쿼리까지 확장.
- 택배가 새던 나머지 길: 검색 추천어(`category IS NULL` 허용) · 옛 추천어 경로 · 유어샵 담기 화면의 '상품' 탭(담아도 서버가 거절) · 오픈 예정 · 선착순/체험단 — 전부 막음.
- 남긴 것: `/vouchers` 쇼핑 탭(`SHOPPING_TAB_HIDDEN` 클라 플래그 — 교환권 화면이고 그 탭을 다시 여는 것 자체가 대표 결정) · 유어숏츠의 상품 연결(영상 카드, 상품 목록 아님).
- 유어샵 택배 칸: 두지 않음 — `docs/decisions/2026-12-14-ushop-no-shipping-section.md`.
- 라이브 실측: 시험 상품 3125 스위치 OFF(`PUT /api/seller/gb/3125/search-visibility` → hidden:true) — 시험 상품이라 색인되지 않게 그대로 둔다.

## 6. 브랜드 판매자 화면 (2026-12-14 대표 "일단 다른 나머지 작업 및 개선할 것들 다 해줘")

- 결재 2026-12-12 "남은 일" 1: 셀러 대시보드가 매장 전용(`SELLER_STORE_ONLY_MODE`)이라 상품 메뉴가 닫혀 브랜드가 자기 택배 상품에 닿을 수 없었다. 화면(`/seller/products`·`/new`·수정)과 송장 입력(「주문」)은 살아 있었고 **메뉴만** 없었다.
- 처방: 「택배 상품」 메뉴(`seller-nav.ts`, `shippingOnly`)를 **택배 상품이 1개 이상인 매장에만** 보인다 — `GET /api/seller/gb/shipping-summary`(`notShippingProductSql` 의 부정) + `useSellerShipsFlag`(좌석별 기억, 30분). 첫 상품은 운영팀 대리 등록, 그 뒤 매장이 직접.
- 상품 화면의 '공급 상품' 탭 제거 — 도매 철거로 부르던 API 가 404(라이브 실측)였다.
- 셀러 가이드 한 절(`shipping-products-menu`) + `GUIDE_SEED_VERSION` 88. 가드 `seller-shipping-nav-2026-12-14.test.ts`(주입 → 빨강 확인).
- 남은 것: 대행사가 브랜드를 데려오는 몫(레일 없음 — 요율은 대표 판단) · 택배 정산을 이용권 주간 자동 송금과 맞출지(머니 경로, 코어러닝 답장과 함께 대표 판단).
- 관측(남의 작업, 손대지 않음): `/pass/3123` 이 느린 건 사진이 base64 로 행에 들어 있어서다(HTML 279KB). 12-12 성능 세션이 원인 경로를 막았고 사진 재업로드가 남았다(`docs/handoff/2026-12-12-perf-i18n-img-gate-batch.md`).

## 7. 쇼핑 기본기 점검 + 정산 전제 정정 (2026-12-14 대표 "권장대로 해줘. 그리고 더 개선할 건 없고? 배송이나 그런 추적도 다 되고 쇼핑몰의 기본 기능들 다 되는건가?")

- **틀린 판단(이 세션, 같은 날)**: 코어러닝 답장 초안·결재 선택지에 "택배 정산 = 신청 → 3~5영업일 입금" 이라고 썼다. 실측: 그 신청은 `seller_deal_balances.redeemable_deal_amount` 가 상한인데 **그 값을 늘리는 코드가 레포에 없다** → 카드 택배 매출은 그 길로 못 나간다. 유일한 길 = `SHOPPING_LEDGER_ENABLED=true`(결제 시 원장 적립 → 14일 유보 → 매주 목요일 자동 송금). 결재 파일에 정정 + S-SHIPREF 뒤 **두 스위치를 끄지 않는다**로 대체. 가이드 두 곳 정정(`GUIDE_SEED_VERSION` 89).
- 기본기 점검(코드 추적): 주소록·송장 입력·주문카드 배송조회 링크·앱 내 추적 모달·취소(배송 준비 전)·반품·후기·장바구니(판매자별 묶음·무료배송 기준)·제주/도서 배송비·재고 차감/품절 = 작동.
- 빈틈: ① 자동 배송상태 동기화(`tracker-delivery.ts`)가 인증 없이 `apis.tracker.delivery` 를 부른다 — 인증 필요 여부를 이 환경에서 확인 못함(프록시 차단). 실패해도 발송 7일 뒤 자동 '배송완료' 폴백이 있다(그때 알림 없음). 라이브 송장 있는 주문 0건이라 실측 근거 없음 — 첫 실발송 때 판정. ② 교환 없음(반품 모달 제목만 '반품/교환') ③ 상품 Q&A 없음 ④ 영수증을 결제 완료 화면 뒤엔 다시 못 찾음 ⑤ `/my-returns` 메뉴 진입 없음 ⑥ '배송 준비' 뒤 취소 요청 불가 ⑦ 옵션 1단(사이즈×색 조합 없음) ⑧ 배송완료와 구매확정이 한 단계.

## 8. 쇼핑 기본기 보강 (2026-12-14 대표 "계속 끝까지 해줘 모두 다")
PR 다섯 개로 나눠 간다: A 구매확정·영수증·반품 입구 → B 배송추적 → C 교환·준비중 취소요청 → D 상품 문의 → E 2축 옵션.
- **A**(이 절): 배송완료 ≠ 구매확정(SSOT `src/shared/purchase-confirm.ts`, 표시는 `orders.settlement_status` — 새 컬럼 없음).
  cron: 발송 7일 지난 미추적 주문은 배송완료로 **추정 + 손님 알림**(종전엔 말없이 확정까지 했다) → 배송완료 7일 뒤 자동 확정(진행 중 반품 있으면 건너뜀).
  확정 뒤 셀프 반품 불가. 카드 영수증 `GET /api/orders/:id/receipt`(Toss 조회 helper 호출만, 잠금 파일 무수정). 주문 목록 머리줄에 반품·교환 입구.
- **틀렸던 것**: 마이 주문 카드의 송장·배송조회 줄은 **한 번도 안 떴다** — 목록 매핑(`order.repository.ts mapOrder`)이 `courier` 를 `tracking_company` 로만 내보냈다. 감사 때 "송장 줄 있음"으로 적었던 건 코드만 보고 판단한 것.
- 공용 `Order` 타입(`src/shared/types/index.ts`)은 Toss 잠금 파일이라 넓히지 않고 mapOrder 안에서 교차 타입으로 더했다.
- **B**(배송추적): 라이브 실측 `GET https://urdeal.kr/api/shipping/track/cj/123456789012` → `"Authorization header is missing."` — **자동 배송추적은 처음부터 한 번도 안 됐다**(tracker.delivery 가 인증을 요구하는데 키를 안 보냈다).
  인증 = `TRACKQL-API-KEY <id>:<secret>`, 자격은 env `TRACKER_DELIVERY_CLIENT_ID/_SECRET` 우선, 없으면 `platform_settings` `tracker_delivery_client_id/_secret`(어드민 플랫폼 설정 → 연동 자격). 키가 없으면 fetch 없이 `no_credentials`.
  주문 상세 추적(`orders.routes /:id/tracking`)도 같은 클라이언트로 통일 · 호출처 0 이던 내부 cron 라우트 2개(`/internal/auto-confirm`·`/internal/sync-deliveries`) 삭제.
  ~~⚠️ v2 질의 모양은 문서 확인 전 추정~~ → **2026-12-15 공식 문서로 확정**(아래 「배송추적 공식 문서 대조」). 대표가 키를 넣은 뒤 위 공개 주소로 실제 송장 1건을 찔러 최종 판정한다.
- **C**(교환·준비중 취소 요청): 라이브 `returns.status` 에 CHECK 제약이 있어(sqlite_master 실측) 새 상태를 못 쓴다 → 종류·교환 발송은 옆 표 `return_request_meta`(return_id 1:0~1). SSOT 판정·문구 `src/shared/return-request.ts`, 서버 `features/returns/api/return-kind.ts`·`return-kind.routes.ts`.
  취소 요청(PREPARING) → 판매자·어드민 '취소 승인' = 선점 후 `refundOrderFully`(실패 시 선점 되돌림). 교환 = 반품 흐름 + 검수 뒤 새 상품 송장(`exchanged_at`), 돈 없음. 기존 '환불 처리'·'승인' 은 교환·취소를 거부한다.
  덤으로 고친 것: 환불 끝난 반품이 주문 카드에 '반품 진행중' 으로 영원히 남던 것(`isReturnClosed`).
  결재 기록 `docs/decisions/2026-12-14-seller-cancel-approval-refund.md`(전권 위임 실행). staging 실결제 미실행 — 준비중 주문 하나로 취소 요청 → 승인 → 환불을 확인할 것.

### E — 2축 옵션(색상 × 사이즈) (2026-12-14)
- 새 테이블·새 주문 경로 없음. 기존 `product_options` 에 **조합 행** 하나씩: `option_type="색상 / 사이즈"`, `option_value="블랙 / M"` (구분자 `' / '`, SSOT `src/shared/option-matrix.ts`). 주문·장바구니·재고는 그대로 option_id 하나.
- 셀러: `ProductOptionForm` 위에 `OptionMatrixBuilder`(lazy, `src/pages/product-options/` — `src/components` 에 두면 공용 묶음이 상품 상세 묶음을 끌고 와 어드민 첫 화면 +12KB 였다)(축 2개 값 입력 → 조합 생성, 최대 100개). 손님: `PurchasePicker` 가 조합 행을 알아보면 `OptionMatrixPicker`(두 줄 칩, 품절 조합은 줄긋기).
- 가드 `option-matrix-2026-12-14.test.ts` — 주입 2건(상한 해제·파서 무력화) 빨강 확인.
- 남음: 배포 후 `/products/<2축 상품>` 실측 · 셀러 가이드 FAQ 한 줄(가이드 파일이 줄수 상한이라 분리 후).

## 큰 코드 묶음 정리 — 결재함 문서를 JS 밖으로 (#2613, 머지 e87a3bd22)
- `/admin/decisions` 가 결재 .md 를 `?raw`(JS 에 문자열로 박음) 대신 `?url&no-inline`(별도 파일)로 받는다 — `src/pages/admin/useRawDocs.ts`(실패하면 빈 목록이 아니라 오류 상자).
- 전체 gzip JS 2.216 → 2.170MB, 예산 `totalGzipMB` 2.29 → 2.18. 가드 `admin-docs-not-in-js-2026-12-14.test.ts`.
- 라이브 판정(E4, 2026-12-14 23:4x KST): 실제 어드민 로그인으로 열어 .md 39건 전부 200, "답 필요 12 · 조치 대기 7 · 구현 중 19 · 전체 39", 오류 상자 없음.
- 틀렸던 판단: 플랫폼 모델 페이지는 #2609 가 먼저 `?url` 로 바꿔 놓아 충돌 → main 것을 유지. main 합류 시 화면무게 +1.5KB 는 #2612·#2614 몫이라 사유를 적고 기준 갱신(`surface-budgets-history/2026-12-14-homepc-vouchers-browse-and-4.json`).
- CI 함정: "첫 화면 실행 비용" 잡이 러너의 apt(packages.microsoft.com 403)로 죽을 수 있다 — 코드 문제 아님. 이 세션은 rerun 권한이 없다(403). main 이 움직였으면 합류 커밋으로 재실행된다.

## 배송추적 공식 문서 대조 (2026-12-15, 대표 "온라인 커머스 공동구매 확대 세션 작업도 해줘")
- 대조한 곳: tracker.delivery/docs 의 tracking-api(질의) · authentication(헤더 `TRACKQL-API-KEY id:secret`) · api-schema(TrackEvent · TrackEventStatusCode 9개 · Location) · /carriers + 공개 소스 carrier 폴더.
- 질의 모양·헤더·상태 코드는 12-14 추정과 **같았다**.
- **틀렸던 것**: GS 편의점 택배 ID 를 `kr.gspostbox` 로 적었다 — tracker.delivery 에 없는 ID(공식 = `kr.cvsnet`). GS 송장은 키를 넣어도 늘 실패했을 것.
- 함께 고침: 장소(`location { name }`)를 질의에 넣지 않아 추적 모달 장소 칸이 늘 비었다 · `AVAILABLE_FOR_PICKUP`(편의점 점포 도착)을 unknown 으로 버렸다 → 배송 출발 칸.
- 어드민 연동 자격 칸 안내 문구를 콘솔 실제 순서(프로젝트 → Credentials → Create Credentials)로.
- 가드 `tracker-delivery-official-schema-2026-12-15.test.ts`(GS ID 되돌림 → 빨강 확인).
- 문서 경고: 주기적 폴링은 권하지 않고 웹훅(Tracking Webhook API)을 권한다. 지금은 cron 폴링 — 송장 수가 늘면 웹훅 전환 검토(지금은 송장 0건이라 손대지 않음).
