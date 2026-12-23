/**
 * 지도는 **목록 첫 줄의 매장**에서 열린다 〔2026-12-23〕
 *
 * 목록은 '입점 매장 먼저' 인데 지도는 정렬만 한 목록의 첫 매장에서 열려, 지도가 서는 순간 읽던 목록이 통째로 바뀌었다(라이브 2.7초, 밀림 0.10).
 * 못 막는 것: 카카오 지도의 실제 화면 범위(브라우저 실측으로 본다).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { Restaurant } from '@/pages/restaurant-map/types'
import { pickViewportList } from '@/pages/restaurant-map/viewport-list'
import { firstViewBounds, splitByView } from '@/shared/map-first-view'
import { mapFirstRows } from '@/worker/utils/map-first-screen'
import { readCode } from '../helpers/source-text'

vi.mock('@/lib/kakao-sdk', async (orig) => ({ ...(await orig<object>()), ensureKakaoMapsCore: () => Promise.resolve() }))

const made: { center: { la: number; ln: number } }[] = []
const row = (id: number, lat: number, lng: number) => ({ id, name: `이용권${id}`, restaurant_name: `가게${id}`, price: 100, original_price: 200, restaurant_lat: lat, restaurant_lng: lng }) as unknown as Restaurant
const HAEUNDAE = row(1, 35.16, 129.16), JEONJU = row(2, 35.84, 127.12)

class LatLng { constructor(public la: number, public ln: number) {} getLat() { return this.la } getLng() { return this.ln } }
class KMap {
  center: LatLng
  constructor(_el: unknown, o: { center: LatLng }) { this.center = o.center; made.push(this as never) }
  setCenter(c: LatLng) { this.center = c }
  getCenter() { return this.center }
  getLevel() { return 7 }
  getBounds() { return null }
}
const noop = () => {}
const mapProxy = new Proxy(KMap, { construct: (T, a) => new Proxy(new T(a[0], a[1]), { get: (t, k) => (k in t ? (t as never)[k] : noop) }) })

beforeEach(() => {
  made.length = 0
  const any = class { constructor() { return new Proxy(this, { get: () => noop }) } }
  vi.stubGlobal('kakao', { maps: { LatLng, Map: mapProxy, LatLngBounds: any, CustomOverlay: any, Marker: any, Point: any, event: { addListener: noop, removeListener: noop } } })
})
afterEach(() => vi.unstubAllGlobals())

async function open(startAt: Restaurant | null | undefined, userLoc: { lat: number; lng: number } | null = null) {
  const { useKakaoMap } = await import('@/pages/restaurant-map/useKakaoMap')
  const fixed = { withCoords: [HAEUNDAE, JEONJU], coordGroupSize: new Map(), selected: null, setSelected: noop, kakaoPlaces: [], setSuggestionFor: noop, favorites: [] }
  renderHook(() => {
    const m = useKakaoMap({ kr: true, ...fixed, userLoc, startAt })
    ;(m.mapRef as { current: HTMLDivElement | null }).current ??= document.createElement('div')
    return m
  })
  await waitFor(() => expect(made.length).toBe(1))
  return made[0].center
}

describe('지도를 여는 자리', () => {
  it('목록 첫 줄의 매장이 가운데다', async () => {
    expect(await open(JEONJU)).toMatchObject({ la: 35.84, ln: 127.12 })
  })
  it('첫 줄을 모르면 종전대로 첫 핀', async () => {
    expect(await open(null)).toMatchObject({ la: 35.16, ln: 129.16 })
  })
  it('그 자리에서 열면 "보이는 지도의 매장을 위로" 가 첫 줄을 안 바꾼다', () => {
    const around = (r: Restaurant) => ({ swLat: r.restaurant_lat! - 0.03, neLat: r.restaurant_lat! + 0.03, swLng: r.restaurant_lng! - 0.03, neLng: r.restaurant_lng! + 0.03 })
    const shown = [JEONJU, HAEUNDAE]
    expect(pickViewportList(shown, around(JEONJU)).viewportList[0].id).toBe(2)
    expect(pickViewportList(shown, around(HAEUNDAE)).viewportList[0].id).toBe(1) // 종전 모습 — 읽던 첫 줄이 바뀐다
  })
  it('페이지는 화면에 그린 목록(displayList)의 첫 매장을 넘긴다', () => {
    const s = readCode('src/pages/RestaurantMapPage.tsx')
    expect(s).toMatch(/const startAt = useMemo\(\(\) => displayList\.find\(/)
    expect(s).toMatch(/\bstartAt, hiddenBottomPx/)
  })
})

describe('지도가 서기 전에도 목록 순서가 같다 (밀림 0.04 → 0)', () => {
  const NEAR = row(3, 35.86, 127.13), rows = [JEONJU, HAEUNDAE, NEAR]
  it('레벨 7 은 1픽셀 16m — 가로 390px 이면 약 6.2km', () => {
    const b = firstViewBounds({ lat: 35.84, lng: 127.12 }, 390, 640)
    expect((b.neLng - b.swLng) * 111_320 * Math.cos((35.84 * Math.PI) / 180)).toBeCloseTo(6240, 0)
    expect((b.neLat - b.swLat) * 111_000).toBeCloseTo(10240, 0)
  })
  it('처음 보일 영역의 매장이 둘째 줄이다', () => {
    const { inView, rest } = splitByView(rows, firstViewBounds({ lat: 35.84, lng: 127.12 }, 390, 640))
    expect([...inView, ...rest].map((r) => r.id)).toEqual([2, 3, 1])
  })
  it('서버가 그리는 첫 두 줄도 같은 순서다', () => {
    const at = (r: Restaurant, price: number) => ({ id: r.id, price, original_price: 100, restaurant_lat: r.restaurant_lat, restaurant_lng: r.restaurant_lng })
    const seed = JSON.stringify({ data: [at(JEONJU, 50), at(HAEUNDAE, 60), at(NEAR, 90)] })
    expect(mapFirstRows(seed).map((r) => r.id)).toEqual([2, 3])
  })
  it('페이지는 지도 범위를 모르는 동안 셈한 범위를 쓴다', () => {
    const s = readCode('src/pages/RestaurantMapPage.tsx')
    expect(s).toMatch(/if \(mapBounds \|\| userLoc \|\| !startAt\) return pickViewportList\(displayList, mapBounds\)/)
    expect(s).toMatch(/pickViewportList\(displayList, guess\)\.viewportList/)
  })
})
