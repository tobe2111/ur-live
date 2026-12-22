/**
 * 🗺️ 지도 목록의 앞뒤 순서 — 클라(`RestaurantMapPage`)와 서버 첫 줄(`map-first-screen`)이 같은 함수를 쓴다.
 * 1 실제 추첨 · 0 입점 매장 이용권 · -1 시범 상품(`boost:false`). 2026-12-22 대표 *"응 추천한 대로 세 가지 모두 진행해줘"*:
 * 종전엔 시범 상품과 입점 매장이 같은 칸이라, 할인율이 큰 시범 상품이 실제로 살 수 있는 가게보다 위에 떴다.
 * (따로 둔 이유: 지도 화면이 시범 상품 판정 파일 전체를 받지 않게 한다. 손님 화면은 시범 상품을 몰라야 한다.)
 */
export function fcfsRank(f: { boost?: boolean } | null | undefined): -1 | 0 | 1 {
  return !f ? 0 : f.boost === false ? -1 : 1
}
