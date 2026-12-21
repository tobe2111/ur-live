# 2026-12-20 플레이가비 숙소 세팅 (상품 3126 · seller 34)

## 완료
- PR tobe2111/ur-live#2636 머지 `4428822` · 배포 12/20 15:24 KST — 수정 화면에 숙소 소개·부대시설·취소 정책·지도 위치 칸, 하우스 룰 1000자, 취소 정책 '펜션형', 어드민 대리 입력 PUT 2개.
- 결정 기록 `docs/decisions/2026-12-20-stay-pension-cancel-policy.md`.

## 이어받는 세션의 첫 액션(대표가 이 작업을 이어서 하라고 했을 때만)
- `curl https://live.ur-team.com/api/group-buy/stays/3126` → `description_full`·`amenities`·`cancellation_policy=pension`·`latitude` 확인.

## 틀렸던 판단
- 문의서는 "금·일이 평일가로 나간다" 고 했지만 시스템 주말은 **금·토**(체크인 기준)다 — 금요일은 207,000(토요일가)으로, 일요일은 144,000 으로 나가고 있었다. 금·일 171,000 은 날짜별 요금으로 넣었다.

## 남은 것
- 에어비앤비 iCal 연동 — 없음(새 기능).
- 🩸 달력 화면이 날짜를 UTC 로 잘라 하루 일찍 저장했다(12/25 를 막으면 12/24 가 막힘) — 같은 PR 에서 고침. 3126 의 잘못 막힌 날은 어드민 calendar-days 로 바로잡음.
- 에이전시 '매장 전환이 엇갈림'·'내 가게 1곳' — 미조사.
- 사장님 화면 숙박권 0개 — 사장님 계정이 seller 34 와 연결돼 있는지 미확인.
- 금·일 전용 요금 칸 — 없음(날짜별 요금으로 대신). 요일 일괄 요금 입력은 새 기능.

## 라이브 반영 (12/20 15:25 KST, 어드민 PUT /api/admin/stays/3126/info · /calendar-days)
- 소개 582자 · 하우스 룰 638자 · 시설 5+7 · 취소 정책 pension · 좌표(35.09306, 129.05370) — 공개 API 와 손님 화면(urdeal.kr/stays/3126)에서 확인.
- 날짜별 요금 90일(금·일 171,000 / 토·공휴일 207,000) — availability 실측: 1/7 목 144,000 · 1/8 금 171,000 · 1/9 토 207,000 · 1/10 일 171,000 · 1/11 월 144,000.
- 막은 날 바로잡음: 12/25·26·29·31·1/1 막힘, 12/24·28·30 풀림(availability 로 확인).
- 공휴일 207,000 은 공휴일 **당일 밤**으로 넣었다(12/25·1/1·2/7·2/8·2/9·3/1). '공휴일 전날' 뜻이면 달력에서 바꾼다.
- 주차는 에이전시 요청 목록대로 넣었다 — 사장님 원문엔 없어 확인 요청함.

## 2차 (같은 날 오후) — 매장 전환 엇갈림 · 카카오맵 버튼
- **엇갈림 원인(실측 코드)**: 판매 화면 캐시 키 `['seller','home','vouchers']` 에 매장 id 가 없고 전역 `refetchOnMount:false` 라, 에이전시 콘솔에서 휴일도 → 플레이가비로 바꿔 이용권 관리를 다시 열면 **앞 매장 목록이 그대로** 나왔다(새로고침하면 정상 → "가끔").
  수리: `src/lib/react-query.tsx` 가 `onSeatChange` 에 `resetQueries(['seller'])` 를 단다. 가드 `seat-switch-seller-cache-2026-12-20.test.ts` + 주입 3.
- **'내 가게 · 매장 1곳 = 플레이가비'**: 버그라기보다 구조 — 브라우저 좌석이 에이전시 좌석이면 `/my-stores/summary` 가 그 매장 하나로 답한다(`resolveStoreScope` 에이전시 분기). 현정 님 본인 매장은 박달집흑염소(정지)라 내 가게로는 안 뜬다. 바꿀지 대표 판단.
- **카카오맵 버튼 '검색 결과 없음'**: 플레이가비는 카카오 장소 미등록 → 이름+주소 검색이 빈 결과. 숙소 상세만 좌표 핀 링크로. 가드 `stay-kakao-pin-link-2026-12-20.test.ts` + 주입 3.
- **취소 정책 48시간 표기 신고**: 라이브 실측(iPhone 13, 16시대 KST)에서 펜션형으로 바르게 나옴 — 배포(15:24) 전 화면이었던 것으로 판단.

## 3차 — 현정 첫 사용 피드백 보고서 중 바로 고칠 6건 (2026-12-20 대표 "응")

1. **폰 달력 막기** — `StayCalendarTab.tsx`: 우클릭 토글 제거. 날짜를 눌러 고르고(여러 날) 아래 버튼 [막기]·[막기 풀기]·[가격 바꾸기]·[남은 객실 수] → 위 [저장]. 객실·달을 바꾸면 고른 날짜는 비운다.
2. **숙소 관리 맨 위** — `SellerProductEditPage.tsx`: 숙소면 `StayManagePanel` 을 폼 앞에. 이용권(숙소 포함)엔 색상·사이즈 옵션 칸을 숨김(이미 옵션이 있는 옛 상품은 그대로 보임). 파일 599줄(600 한도).
3. **무인 숙소 문구** — `stay-howto.ts` '프런트에 보여주기' → '숙소에 보여주기 · 사장님·직원이 스캔해요', 보조 '무인 숙소거나 휴대폰이 없으면?' → 예약자 이름 체크인. `PaymentCompleteTicket` 숙소 안내도 같이.
4. **취소하는 곳 안내** — `StayInfoSections.tsx` 취소 정책 아래 "취소는 마이 → 내 숙소 예약에서 직접 할 수 있고, 위 기준대로 자동 환불돼요."(셀프 취소·정책 환불은 원래 있었다 — `stays-public.routes.ts` PATCH …/cancel).
5. **에이전시 '업체 정보' 오류** — 원인: 서버가 에이전시 좌석에 `/api/seller/stores/:id/profile`·`/api/seller/profile` 을 일부러 닫는다(사장님 몫). 화면이 그걸 "불러오지 못했습니다" 로 보였다 → 에이전시 좌석이면 부르지 않고 "사장님 계정에서 바꿀 수 있어요" 안내.
6. **마이 '목록을 불러오지 못했습니다'** — 원인: 같은 이유로 `/api/seller/orders`(매장 전체 주문)가 에이전시 좌석에 닫혀 있다(403 `AGENCY_SCOPE`). `useSellerWork` 가 그걸 `agencyScoped` 로 구분 → 안내 문구. 진짜 실패엔 [다시 불러오기] 버튼.

가드: `src/tests/unit/hyunjeong-feedback-quickfix-2026-12-20.test.ts`(6) + 주입 `scripts/mutations/hyunjeong-feedback-quickfix-2026-12-20.mjs`(6/6 빨강 확인).

### 이번에 틀릴 뻔한 판단
- ⑤⑥ 을 "버그(서버 장애)" 로 보고 서버 허용목록을 열 뻔했다 — 실제로는 **의도된 차단**(`agency-screen-api-coverage` 시험의 `BLOCKED_ON_PURPOSE`)이고 고칠 것은 화면 문구였다.

### 남은 것(대표 미승인 — 하지 말 것)
iCal 연동 · 금·일 요일별 가격 · 상품 설명↔숙소 소개 통합 · 저장 버튼 통일 · 수수료 예시 · 앱. 사장님 "숙박권 0개" 는 사장님 화면 캡처가 있어야 판정 가능.

## 4차 — 숙소 '전체 사진' 에 객실 사진·상세 이미지 (2026-12-20 현정 보고)

- 원인: ① 상세 API(`stays-public.routes.ts` GET /stays/:id)가 `detail_images` 를 안 실었다 ② 객실 사진(`product_stay_rooms.image_urls`)은 손님 화면 어디서도 안 그렸다 ③ `StayDetailPage` 가 SSOT(`detailGalleryImages`) 대신 자기 병합(대표 사진만, 8장)을 썼다.
- 수리: API 가 `p.detail_images` 를 싣고, 객실 사진을 모아 `product.image_urls` 로 실음 → 화면·서버 첫 화면이 같은 `detailGalleryImages(…, STAY_GALLERY_MAX=30)`. 순서 = 대표 → 객실 → 상세(중복 제거).
- 가드: `stay-gallery-all-photos-2026-12-20.test.ts`(3) + 주입 3/3 빨강.
- E4 확인법: 배포 뒤 `/stays/3126` 에서 '전체 사진 N장' 이 대표 5 + 객실 + 상세 중복 제외 장수인지.

## 5차 — 숙소 예약 연락 흐름 (2026-12-20 대표 "알림톡이랑 전화 버튼 둘 다 고쳐줘")

- 알림톡: 숙소 결제 확정(`stays-public.routes.ts` checkout-return)이 벨만 만들던 것에 이용권 판매 알림톡 SSOT(`notifySellerVoucherSale`) 추가. 상품명 칸 = `이름 (체크인 ~ 체크아웃)`. 결재 기록 `docs/decisions/2026-12-20-stay-sale-alimtalk.md`.
- 전화 버튼: **날짜 지정 예약엔 손님 연락 버튼이 아예 없었다**(먼저 판매 숙박권 전용 `StayVoucherContact` 뿐). `StayBookingContact` 신설 — 확정·체크인 상태에서 체크아웃 날(KST)까지 [전화하기]·[문자 보내기].
- ❌ 이번에 틀린 판단: 처음에 "전화 버튼은 체크인 전까지만 보인다" 고 보고했다 — 플레이가비는 `sale_mode='date'` 라 그 버튼이 애초에 안 나오는 경로였다. **어느 판매 방식인지 먼저 봤어야 했다.**
- 가드 `stay-contact-alimtalk-2026-12-20.test.ts`(3) + 주입 3/3.
- 남은 것: 에이전시 좌석은 숙소 예약자 명단(`/api/seller/stays/bookings`)이 막혀 있다(손님 개인정보 — 사장님 몫). 열지 말지는 대표 판단.
- 💬 추가(대표 *"그 매장의 카카오 채팅 링크로나 할 수 있도록"*): 내 숙소 예약 연락 버튼에 [카톡 문의] — 사장님이 업체 정보 '카카오톡 채널' 칸에 넣은 `sellers.kakao_chat_url`. 카카오 도메인만 버튼이 된다(`kakaoChatHref`). ⚠️ 실측: 매장 21곳 중 링크를 넣은 곳 **0곳**(플레이가비 포함) — 사장님이 넣어야 버튼이 보인다.

## 6차 — 숙소 한 바퀴 점검 (2026-12-21 대표 "숙소 점검 시작")

방법: 전수조사 대신 숙소 흐름(결제 → 알림 → 사용 → 취소 → 정산, 손님·사장님·에이전시)을 이용권과 나란히 놓고 "이용권엔 있고 숙소엔 없는 것" 을 찾았다(탐색 에이전트 2 + 직접). 결재 기록 `docs/decisions/2026-12-21-stay-flow-gaps.md`.

**고친 것** (새 파일 `stay-sale-effects.ts` 에 모음 — `stays-public.routes.ts` 는 부르는 줄만)
1. 💸 에이전시 몫 — 숙소 결제가 `creditBrokerShare` 를 안 불렀다(스위치 라이브 ON · 플레이가비 3126 = 에이전시 2 진행 중). 적립 + 취소 회수(`clawbackStayReferral` 안에서 `clawbackAgencyShare`, 같은 비율).
2. 💸 취소 수수료 — 환불 규정상 남는 금액이 매장 정산에서 빠졌다 → `recordVoucherUsedLedger(order_amount = 남은 금액)`.
3. 💸 회수 시점 — 소개비 회수가 토스 즉시 성공 때만 → 환불액이 있으면 항상.
4. 📣 손님 알림톡(`voucher_issued`, 라벨 '숙소 이용권') · 어드민 벨 · 사장님 취소 벨.
5. 📊 판매 수(`group_buy_current`) — 숙소는 늘 0건 → 확정 +N, 확정됐던 예약 취소 −1. `achieved` 로 안 바꾼다(목록에서 빠짐).
6. 📱 지갑 — 숙소 이용권의 사용·취소·환불요청·선물 버튼(전부 서버가 거절)을 숨기고 '내 숙소 예약' 안내. 서버도 선물 거절(`STAY_NO_GIFT`).
7. 📅 지난 날짜 링크 → 오늘로(종전: 지난 날짜에 가격 → 예약하기에서 거절).

가드 `stay-flow-gaps-2026-12-21.test.ts` + 주입 6/6 빨강.

**❌ 이번에 틀릴 뻔한 판단**: 탐색 에이전트가 "에이전시 몫은 이용권에서도 폐지됐다(`voucher-seller-redeem.ts:174`)" 고 했다 — 그건 **옛 에이전시 커미션(2026-09-04 일몰)** 이고, 지금 켜져 있는 것은 2026-11-01 신설 `agency_share_credits`(결제 때 적립)다. 이름이 같아 헷갈린다.

**남은 것(이번에 안 고침)**
- 어드민 숙소 환불(`admin-stays.routes.ts:115~`): 이용권 잠금·상태 CAS 없음, 100% 환불이 다객실 주문 전체를 취소, 체크인된 예약도 환불되는데 매장 원장 역전 없음 — 어드민만 쓰는 길이라 별 PR 로.
- 숙소 후기가 '내 리뷰'·사장님 리뷰 화면에 안 보임(`stay_booking_reviews` ↔ `product_reviews`).
- 에이전시 '오늘' 숫자에 숙소 매출 빠짐(`agency-store-today.ts` 가 `order_items` 를 읽는데 숙소 주문엔 없음).
- 이용권 발급 실패 시(삼켜짐) 그 예약은 정산 원장이 영영 안 생김(`stay-voucher-unify.ts:98`).
- 사장님 숙소 취소 기능 없음(어드민 경유).
- E4: 첫 실제 숙소 예약 때 `agency_share_credits` 1행 + 손님 알림톡 수신 확인.

## 7차 — 6차의 남은 다섯 가지 (2026-12-21 대표 "다 해줘")
- 어드민 환불·사장님 취소 공용 뼈대 `src/features/group-buy/api/stay-refund-core.ts` (손님 취소는 기존 경로 그대로 — 시험이 그 문장을 고정하고 있어 이번엔 건드리지 않음).
- 사장님 취소 `PATCH /api/seller/stays/bookings/:bookingId/cancel` + 숙소 예약 관리의 [취소] 버튼 · 상태 버튼 CAS.
- 이용권 발급 실패: 어드민 벨(`stay_voucher_issue_failed`) · 손 체크인 때 발급 · 마감 cron(`stay-no-show`) 맨 앞 `backfillMissingStayVouchers`.
- 에이전시 오늘 숫자(`agency-store-today.ts`)에 숙소 예약 더함.
- 숙소 후기: `/api/reviews/my` · `/api/seller/analytics/reviews` 에 `stay_booking_reviews` 합침(id `stay-<번호>`), 답글은 숙소 표로.
- 셀러 가이드 문장 + `GUIDE_SEED_VERSION` 94.
- 시험 `stay-refund-core-2026-12-21.test.ts`(18) · 주입 9건 전부 빨강 확인.
- 결정 기록: `docs/decisions/2026-12-21-stay-flow-gaps.md` 2차.

**이어받는 세션의 첫 액션**(대표가 이어서 하라고 했을 때만): 첫 숙소 취소·환불이 생기면
`SELECT status, refund_amount FROM stay_bookings WHERE id=?` · `SELECT status FROM vouchers WHERE stay_booking_id=?` ·
`SELECT refunded_amount FROM orders WHERE id=?` 세 값이 서로 맞는지 본다(E4).

**틀렸던 판단**: 없음(이번 차수). 주의 — 어드민 환불에서 "체크인 뒤 환불" 은 종전에도 허용됐지만 매장 몫 원장을 안 뒤집어 이중 지급 구멍이었다. 지금은 뒤집는다.

## 8차 — 달력 연장 · 손님 취소 공용 뼈대 (2026-12-21 대표 "달력 더 늘려줘. 손님 취소도 같이 해줘.")
- 달력: 2027-03-21~12-31 금·일 171,000 · 공휴일 14일 207,000(93일) 어드민 API 로 입력 · 라이브 가격 확인(E4).
  **알아 둘 것**: 숙소 달력은 '줄이 없으면 기본 요금으로 열림' 이다 — 날짜가 끝나도 예약은 된다. 끝나는 것은 사장님이 정한 요금 규칙이다.
- 손님 취소 → `runStayRefund(actor:'user')`. 끝까지 실제 라우트를 도는 `stay-full-flow-2026-11-25` 시험이 그대로 통과(환불·두 번 취소·재고 복원·원장).
- 시험·주입 재조준: stay-voucher-unify(선점 순서) · stay-referral-unify(회수) · stay-flow-gaps · 새 주입 2건(손님 IDOR · 멱등 키).
- **틀렸던 판단**: "달력이 3/20 에 끝나 그 뒤 날짜는 손님이 고를 수 없다" 고 대표에게 말했다 — 틀렸다. 고를 수 있고 기본 요금으로 팔린다.

## 9차 (2026-12-21 · 대표 *"더 검사해야할 것이나 개선할 것은 없어?"*)
- 점검: 플레이가비·휴일도 상세 화면 폰 크기 렌더 정상(콘솔 오류는 외부 분석 스크립트 차단뿐) · cron 하트비트 stale/missing 0 ·
  숙소 실예약 0건(첫 예약이 E4) · 휴일도 주문 95 이용권 미사용(정상).
- 개선: **손님 숙소 취소 확인창에 예상 환불액**. 전엔 사유만 물어 체크인 임박(환불 0원)에도 손님은 취소한 뒤에야 금액을 알았다.
  `stay-cancel-amount.ts` `stayCancelQuote` 하나를 취소 라우트와 '내 숙소' 목록(`cancel_quote`)이 같이 쓴다 → 화면 금액 = 실제 환불.
  누르는 순간 목록을 다시 받아(`refetch`) 오래 열린 페이지도 지금 기준. 유효기간 지난 숙박권은 확인창 전에 거절 문구.
  가드 `stay-cancel-quote-2026-12-21.test.ts`(주입 3 빨강).
- 못 잰 것: 확인창 모양(로그인 화면) — 대표 폰에서 '내 숙소 예약' → 취소 눌러 보면 확인(누르면 실제 취소되니 문구만 보고 닫기).
