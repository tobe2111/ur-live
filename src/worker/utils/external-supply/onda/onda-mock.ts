/**
 * 🧪 온다 가짜 데이터 — 계약·키 발급 전 개발용 (2026-12-14).
 *
 * **온다 응답 모양 그대로** 만든다(`onda-types.ts`). 그래야 키를 받는 날 바뀌는 것이 '어디서 받느냐' 뿐이고,
 * 변환(`onda-map.ts`)·저장·어드민 화면은 가짜로 이미 검증된 그대로 돈다.
 *
 * - 이름 앞에 `[샘플]` 을 붙인다 — 어디에 새어 나가도 진짜 숙소로 오인되지 않게.
 * - 이미지는 넣지 않는다 — 실재하지 않는 숙소 사진 주소를 만들지 않는다.
 * - 최저가는 날짜로 결정되는 값(금·토 +30%)이라 실행할 때마다 같다(시험 가능).
 */
import type { OndaLowestPrice, OndaProperty, OndaPropertySummary } from './onda-types'

interface MockSeed {
  id: string
  name: string
  kind: string
  region: string
  city: string
  street: string
  lat: number
  lng: number
  basePrice: number
}

const SEEDS: MockSeed[] = [
  { id: 'mock-1001', name: '[샘플] 바다 앞 펜션', kind: '펜션', region: '강원', city: '강릉시', street: '해안로 1', lat: 37.79, lng: 128.92, basePrice: 89000 },
  { id: 'mock-1002', name: '[샘플] 시내 비즈니스 호텔', kind: '호텔', region: '부산', city: '해운대구', street: '중앙대로 2', lat: 35.16, lng: 129.16, basePrice: 72000 },
  { id: 'mock-1003', name: '[샘플] 숲속 글램핑', kind: '글램핑', region: '경기', city: '가평군', street: '청평로 3', lat: 37.73, lng: 127.42, basePrice: 129000 },
  { id: 'mock-1004', name: '[샘플] 한옥 스테이', kind: '한옥', region: '전북', city: '전주시', street: '한옥마을길 4', lat: 35.81, lng: 127.15, basePrice: 110000 },
]

const UPDATED_AT = '2026-12-14T00:00:00+09:00'

/** 지워진 숙소 한 곳 — 동기화가 'enabled' 만 받는지 시험하려고 넣는다. */
const DELETED: OndaPropertySummary = { id: 'mock-9999', name: '[샘플] 영업 종료 숙소', status: 'deleted', updated_at: UPDATED_AT }

export function mockOndaPropertyList(): { properties: OndaPropertySummary[] } {
  return {
    properties: [
      ...SEEDS.map((s) => ({ id: s.id, name: s.name, status: 'enabled', updated_at: UPDATED_AT })),
      DELETED,
    ],
  }
}

export function mockOndaPropertyDetail(id: string): { property: OndaProperty } | null {
  const s = SEEDS.find((x) => x.id === id)
  if (!s) return null
  return {
    property: {
      id: s.id,
      name: s.name,
      status: 'enabled',
      address: {
        country_code: 'KR',
        region: s.region,
        city: s.city,
        address1: `${s.region} ${s.city}`,
        address2: s.street,
        location: { latitude: s.lat, longitude: s.lng },
      },
      classifications: [s.kind],
      checkin: '15:00:00',
      checkout: '11:00:00',
      confirm_type: 'immediately',
      descriptions: {
        property: `${s.name} — 계약 전 개발용 가짜 숙소입니다. 실제로 예약할 수 없습니다.`,
        refund: '[취소 규정]\n- 이용 10일 전까지 취소 - 전액 환불\n- 이용 3일 전까지 취소 - 50% 환불\n- 이용 1일 전부터 - 환불 불가',
      },
      images: [],
      property_refunds: { '0d': 0, '1d': 0, '3d': 50, '5d': 50, '10d': 100 },
      updated_at: UPDATED_AT,
    },
  }
}

/** from~to(둘 다 포함) 날짜별 최저가. 날짜가 잘못됐거나 숙소가 없으면 빈 배열. 최대 92일. */
export function mockOndaLowestPrices(id: string, from: string, to: string): { lowest_prices: OndaLowestPrice[] } {
  const s = SEEDS.find((x) => x.id === id)
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  if (!s || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return { lowest_prices: [] }
  const out: OndaLowestPrice[] = []
  for (let t = start, i = 0; t <= end && i < 92; t += 86400000, i++) {
    const d = new Date(t)
    const dow = d.getUTCDay() // 날짜 문자열 기준이라 UTC 요일 = 그 날짜의 요일
    const weekend = dow === 5 || dow === 6
    out.push({ date: d.toISOString().slice(0, 10), lowest_price: weekend ? Math.round(s.basePrice * 1.3 / 1000) * 1000 : s.basePrice })
  }
  return { lowest_prices: out }
}
