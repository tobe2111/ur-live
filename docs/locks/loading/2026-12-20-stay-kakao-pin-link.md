# 2026-12-20 `[LOADING_ADDITIVE]` 숙소 카카오맵 버튼을 좌표 핀으로 (`RestaurantMiniMap` 선택 prop `pinLink`)

- 바꾼 잠금 파일: `src/components/RestaurantMiniMap.tsx` — 외부 링크 URL 고르는 줄에 `pinLink && resolvedCoord` 분기 하나와 선택 prop.
  잠긴 항목(IntersectionObserver `shouldLoadSdk` 지연 로드)은 **무변경**. 기본값 false 라 이용권 상세·매장 등록 화면은 byte-동일 동작.
- 계기: 플레이가비(상품 3126) 에이전시 문의 *"카카오맵 버튼 누르면 '검색 결과 없음'"*. 이름+주소 검색은 카카오에 장소가 등록돼 있어야 결과가 난다 — 펜션·독채는 대개 미등록.
  숙소 상세만 `pinLink` 를 켜서 `map.kakao.com/link/map/{이름},{위도},{경도}` 로 연다(place_url 이 있으면 그게 먼저).
- 전권 위임(2026-11-25)에 따라 세션 실행.
- 가드: `src/tests/unit/stay-kakao-pin-link-2026-12-20.test.ts` + 주입 3(`scripts/mutations/stay-kakao-pin-link-2026-12-20.mjs`).
- 롤백: revert(또는 `StayDetailPage` 의 `pinLink` 한 줄 제거).
