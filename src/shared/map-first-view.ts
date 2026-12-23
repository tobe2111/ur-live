/**
 * 🗺️ 지도가 서기 전에 **처음 보일 영역**을 미리 셈한다 (2026-12-23 대표 *"지도 밀림도 마저 고쳐주고"*).
 *
 * 목록은 '지도에 보이는 매장 먼저' 인데 그 영역은 지도가 다 뜬 뒤에야 알 수 있어서, 읽던 둘째 줄부터 순서가 바뀌었다(라이브 4.2초, 밀림 0.04).
 * 카카오 지도 레벨 7 은 1픽셀 = 16m 다(2026-12-23 실측: 네 지역 × 세 크기 전부 15.6~16.7m). 서버 첫 줄과 앱 목록이 이 함수를 같이 쓴다.
 */
export interface MapBounds { swLat: number; swLng: number; neLat: number; neLng: number }

export const FIRST_VIEW_M_PER_PX = 16

export function firstViewBounds(center: { lat: number; lng: number }, widthPx: number, heightPx: number): MapBounds {
  const dLat = (heightPx / 2) * FIRST_VIEW_M_PER_PX / 111_000
  const dLng = (widthPx / 2) * FIRST_VIEW_M_PER_PX / (111_320 * Math.cos((center.lat * Math.PI) / 180))
  return { swLat: center.lat - dLat, swLng: center.lng - dLng, neLat: center.lat + dLat, neLng: center.lng + dLng }
}

/** 보이는 매장을 앞으로(숨기지 않는다). 경계는 10% 넉넉히. */
export function splitByView<T extends { restaurant_lat?: number | null; restaurant_lng?: number | null }>(list: T[], b: MapBounds): { inView: T[]; rest: T[] } {
  const mLat = (b.neLat - b.swLat) * 0.1, mLng = (b.neLng - b.swLng) * 0.1
  const inView: T[] = []; const rest: T[] = []
  for (const r of list) {
    const { restaurant_lat: la, restaurant_lng: ln } = r
    const hit = !!(la && ln && la >= b.swLat - mLat && la <= b.neLat + mLat && ln >= b.swLng - mLng && ln <= b.neLng + mLng)
    ;(hit ? inView : rest).push(r)
  }
  return { inView, rest }
}
