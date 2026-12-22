# 가짜 후기·구매 수·응모 수 내리기, 견본 상호 가리기, 겹친 버튼, 지도 속도 (2026-12-22)

대표: *"응 겹친 버튼이랑 교환권 가짜 후기부터 모두 고쳐줘"*

## 한 일
- 후기·별점·구매 수: 실제 손님 기록만 센다. 세는 규칙 한 곳 `src/worker/utils/real-social-proof.ts`. 만드는 코드와 어드민 화면(`/admin/reviews`) 삭제.
- 응모 수: 더하던 지어낸 값(`fcfs_applied_seed`) 읽는 곳과 입력 칸 삭제. 0명이면 정원만 말한다.
- 견본 상품의 실제 상호·번지·전화: `demo-store-alias.ts` 가 매시 25분 회차에서 가린다. 원본은 `product_supply_meta` `demo_src_*`.
- 폰 하단 고정 버튼(/about, /partners, /influencer): `landing/StickyCta` 하나로 합치고 본문 버튼이 보이면 숨긴다.
- PC 홈 교환권 배너·검색창 문구·구글 버튼·"많이 팔린 순" 부제.
- 지도: 시트 첫 두 줄을 서버가 그린다(`mapFirstRows`).

## 이어받는 세션의 첫 액션 (대표가 이어서 하라고 했을 때만)
`curl -A '<브라우저 UA>' https://urdeal.kr/api/group-buy/products/3111` 에서 `restaurant_name` 이 "연제구 베이커리" 꼴이고 `restaurant_phone` 이 null, `review_count`·`sold_count` 가 0 이면 매시간 회차가 돈 것이다.

## 틀렸던 판단
- 11-26 에 "숨겼다" 고 보고했지만 라이브에는 그대로였다. 매 배포마다 도는 DB 정비(트리거 + backfill)가 숨긴 후기까지 다시 셌다. 숫자를 끌 때는 **그 숫자를 다시 채우는 자리를 전부** 찾는다.
- 상호를 가리면 "경주시 숙소" 처럼 이름이 겹친다. 이름으로 같은 가게를 판정하는 코드(숙소 합치기)가 멀쩡한 상품을 끌 뻔했다. 판정은 `demoSrcSql` 로 원래 상호를 본다.

## 남은 것 (대표 판단)
- 견본 사진은 여전히 실제 가게 사진이다.
- 견본 추첨은 구조상 당첨자가 나오지 않는다(응모가 `status='demo'` 로 저장된다).
