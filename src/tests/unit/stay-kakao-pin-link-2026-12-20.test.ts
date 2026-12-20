/**
 * 📍 숙소 상세 '카카오맵' 버튼이 등록 안 된 숙소에서 '검색 결과 없음' 을 내지 않는다 (2026-12-20 플레이가비)
 *
 * 이름+주소 검색(`link/search`)은 카카오에 장소가 등록돼 있을 때만 결과가 나온다. 펜션·독채는 대개 등록 전이라
 * 손님이 버튼을 누르면 빈 화면이었다. 숙소는 좌표가 있으면 핀 링크(`link/map/이름,위도,경도`)로 연다.
 *
 * ## 못 막는 것
 * - 카카오 쪽 링크 규격 변경(이 레포 밖).
 * - 식당(이용권 상세)은 2026-07-01 결정대로 검색을 유지한다 — 이 시험은 그쪽이 핀으로 바뀌는 것도 막는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { kakaoPinUrl } from '@/shared/kakao-place-url'

describe('카카오 핀 링크', () => {
  it('① 좌표와 이름으로 link/map 을 만든다', () => {
    expect(kakaoPinUrl('플레이가비', 35.0930619926415, 129.053704327981))
      .toBe(`https://map.kakao.com/link/map/${encodeURIComponent('플레이가비')},35.0930619926415,129.053704327981`)
  })
  it('② 이름의 쉼표는 빼서 좌표 칸이 밀리지 않는다', () => {
    expect(kakaoPinUrl('A,B', 1, 2)).toBe(`https://map.kakao.com/link/map/${encodeURIComponent('A B')},1,2`)
    expect(kakaoPinUrl(undefined, 1, 2)).toContain(encodeURIComponent('위치'))
  })
  it('③ 지도 부품: place_url 다음, 검색보다 먼저 핀(pinLink 일 때만)', () => {
    const s = readFileSync('src/components/RestaurantMiniMap.tsx', 'utf8')
    const at = s.indexOf('const kakaoMapUrl = normalizedPlaceUrl')
    const seg = s.slice(at, at + 400)
    expect(seg).toMatch(/\?\s*normalizedPlaceUrl\s*:\s*pinLink && resolvedCoord\s*\?\s*kakaoPinUrl\(/)
    expect(s).toMatch(/pinLink = false/)
  })
  it('④ 숙소 상세는 pinLink 를 켜고, 이용권 상세(식당)는 안 켠다', () => {
    const stay = readFileSync('src/pages/StayDetailPage.tsx', 'utf8')
    const m = stay.slice(stay.indexOf('<RestaurantMiniMap'), stay.indexOf('<RestaurantMiniMap') + 400)
    expect(m).toMatch(/\bpinLink\b/)
    const gb = readFileSync('src/pages/GroupBuyDetailPage.tsx', 'utf8')
    const g = gb.slice(gb.indexOf('<RestaurantMiniMap'), gb.indexOf('<RestaurantMiniMap') + 300)
    expect(g).not.toMatch(/\bpinLink\b/)
  })
})
