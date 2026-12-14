# 2026-12-14 카톡 미리보기(이용권)에 할인율·가격 얹기

## 한 것
- `og-pass-card.ts`: 가격이 있으면 사진 아래 스크림 위에 `할인율(빨강) 판매가(흰)` + 정가 취소선. 로고는 왼쪽 위, 유달이는 뺌(가격 옆 금지). 사진 없는 카드에도 가격 줄.
- `og-image.routes.ts`: price·original_price·discount_rate·group_buy_tiers 를 읽고 최대 tier 할인을 반영.
- `detail-ssr-meta.ts` + `index.ts`: **카카오 스크래퍼에게만** `/api/og/group-buy/:id?v=2`(SVG 가격 카드). 다른 봇은 사진 한 장(안 1-가) 그대로.
- `PASS_OG_VERSION` 1 → 2.

## 이어받는 세션의 첫 액션
배포 뒤: `curl -A 'facebookexternalhit/1.1; kakaotalk-scrap/1.0' https://urdeal.kr/pass/3053 | grep og:image` → `/api/og/group-buy/3053?v=2` 이면 분기 OK. 그 주소를 받아 `61,100원` 이 들어 있으면 카드 OK. 실제 카톡방 모양은 대표 확인(E4).

## 틀렸던 판단
- 처음 시안에서 "지금" 칸을 SVG 카드(유달이)로 그렸는데, 라이브의 사진 있는 이용권은 2026-10-13 부터 **사진 한 장**이다. 바로잡아 보냈다.

## 남은 것
- 상품 3123 은 사진이 base64 라 카드가 사진 없는 판으로 나간다 — 현정님이 사진을 다시 올리면 풀린다.
- 카톡 **공유 버튼**(피드 카드)은 원래 카드 아래에 가격 글자가 따로 나와서 그대로 뒀다.
