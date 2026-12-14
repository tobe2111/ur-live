# 2026-12-14 — 소개비 "거는 곳" 과 "계산하는 곳" 하나로 (화면 구조)

대표 *"그냥 표현을 넣는게 아니라 UI 측면에서"* → *"응 그 안으로 전부 진행해줘"*. 앞 PR(#2610, 안내 문구 + '판매 내역 · 소개비'
이름)은 이 PR 이 걷어낸다 — 이름은 '판매 내역 · 통계' 로 되돌렸다.

## 한 것
1. 마진 계산기(`NetProceedsCard`) — 저장 안 되는 소개비 입력칸 **삭제**. `GET /api/seller/deal-overview?product_id=`
   (새 · 읽기 전용 · `seller-deal-overview.routes.ts`)로 **실제 걸린 계약**을 보이고, 적용 중 최대 % 로 계산.
   조회 실패 = `—`(0 위장 금지). 저장된 `promoPct` 가 오면 그 값이 먼저(종전 그대로).
2. [+ 소개비 걸기](`margin-deals.tsx`) — 에이전시 콘솔(바깥 주소 `/agency…`)이면 그 자리에서 `AgencyDealsSheet`,
   사장님이면 `/seller/influencer-deals`('인플 협업').
3. 거는 창(`AgencyDealsSection`) — GET 이 `fee`·`budget` 을 같이 준다 → "N%까지는 바로 적용" 을 입력 전에,
   넘게 적으면 칸 테두리·글자 `tone-warn` + 버튼 '사장님께 승인 요청'. 판정은 여전히 서버 POST.
4. 에이전시 매장 판 — `AgencyDealsRow`('인플루언서 소개비 · N건 · 최대 X% · 승인 대기 M'). 판매 내역 시트에서는 뺐다.
- 에이전시 좌석 허용목록(`agency-product-scope.ts` OPEN)에 `GET /api/seller/deal-overview` 추가 — 안 하면 에이전시가 계산기에서 403.

## 검증
- 새 가드 `agency-deal-ui-2026-12-14.test.tsx` 11건 · 주입 2건(한도 판정·승인대기 포함) 각 1 실패 확인 후 복원
- 관련 84파일 1001 통과 · tsc 0 · 테마·대시보드 테마·교차역할 가드 초록

## 틀렸던 판단
- 처음 `/api/seller/deal-overview${q}` 로 쿼리를 문자열에 붙였더니 에이전시 화면 API 전수 시험이 `deal-overview12`
  라는 모르는 주소로 읽었다 → `{ params }` 로 바꿈.
- E4 미측정: 로그인 필요 화면이라 라이브 실측은 대표/에이전시 확인이 필요하다.
