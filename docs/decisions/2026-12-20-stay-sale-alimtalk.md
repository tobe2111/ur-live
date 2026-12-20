# 숙소 예약 결제 때 사장님께 판매 알림톡을 보낼까?

상태: approved
등급: C
역할: dev
올린 날: 2026-12-20
기한: 2026-12-20

## 질문
숙소(날짜 예약·숙박권) 결제가 확정되면 이용권과 같은 판매 알림톡을 사장님 휴대폰으로 보낼까?

## 근거 (실측)
- `stays-public.routes.ts` 숙소 결제 확정 경로는 대시보드 벨(`stay_booking_paid`)만 만들고 알림톡이 없었다.
- 이용권 결제 경로 셋(딜·카드·장바구니)은 `seller-sale-notify.ts` `notifySellerVoucherSale` 로 알림톡을 보낸다.
- 플레이가비(seller 34) 담당자 휴대폰(seller_meta.manager_phone) 등록돼 있음 · 지금까지 숙소 결제 0건.

## 선택지
1. 같은 알림톡(등록 템플릿 `seller_voucher_sold` / 첫 판매는 안내 템플릿) — 상품명 칸에 숙박 날짜를 붙인다. 머니 접촉 없음(결제 후 알림).
2. 숙소 전용 템플릿 신규 등록 — 카카오 심사 필요, 지연.

## 기본안
1.

## 롤백
`stays-public.routes.ts` 의 `notifySellerVoucherSale` 한 줄 제거(revert).

## 결정 (대표가 한 말 그대로)
"응 알림톡이랑 전화 버튼 둘 다 고쳐줘" (2026-12-20)

## 반영 커밋
fix(stay): 숙소 결제 알림톡 + 날짜 예약 연락 버튼 — PR 링크는 인계 문서 참조
