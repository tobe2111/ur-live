# 손님 목록 빈 화면 한 조각 · 작은 버튼 닿는 범위 (2026-12-25, 대표 "계속 개선")

- 빈 화면 11곳(주문·알림·찜·숙소 예약·매장 예약·단골·리뷰·쿠폰·딜 내역·반품·장바구니)이 버튼 모양 네 가지, 글자 세 크기로 갈라져 있었다 → `components/ui/list-empty.tsx` 하나로. "없습니다" → "없어요".
- 닿는 범위 40px: 검색어 지우기(16px 이었다), 로그인 아래 두 링크, 장바구니 둘러보기, 지도 정렬, 매장 제보.
- 봉투: `app-list-states`(`docs/locks/loading/2026-12-25-list-states-chunk.md`).

## 틀렸던 판단
- 홈의 "더보기·전체 보기" 에도 `tap-reach` 를 붙였더니 홈 첫 화면 CSS 가 상한(40,000B)을 21B 넘었다. 뺐다. 홈에 클래스를 더할 땐 `critical-css` 시험부터.
- 공용 조각을 `components/ui/` 에 두기만 하면 catch-all 봉투로 간다(+44KB). `vite.config.ts` 규칙이 같이 필요하다.

## 이어받는 세션의 첫 액션
대표가 이 일을 이어서 하라고 했을 때만: `node scripts/visual-preview.mjs --auth=user --route=/my-orders` 로 빈 화면을 그려 본다.
