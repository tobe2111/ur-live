/**
 * 온다(ONDA) 채널 API 응답 모양 — 공식 문서 그대로(2026-12-14 확인).
 *   https://developers.onda.me/docs/api/channel/channel-api/
 *   - GET {base}/gds/diglett/properties                         → { properties: OndaPropertySummary[] }
 *   - GET {base}/gds/diglett/properties/:id                     → { property: OndaProperty }
 *   - GET {base}/gds/diglett/properties/:id/lowest_price?from&to → { lowest_prices: OndaLowestPrice[] }
 * 인증: `Authorization: <키>` (Bearer 같은 접두어 없음) · `locale: ko-KR`.
 * 필드는 전부 optional 로 둔다 — 바깥 응답은 문서와 다를 수 있고, 빠진 필드로 동기화 전체가 죽으면 안 된다.
 */

export interface OndaPropertySummary {
  id?: string
  name?: string
  status?: string          // enabled | disabled | deleted
  updated_at?: string
}

export interface OndaImage {
  original?: string
  '250px'?: string
  '500px'?: string
  '1000px'?: string
  description?: string
  order?: number           // 0 = 대표 이미지
}

export interface OndaProperty {
  id?: string
  name?: string
  status?: string
  address?: {
    country_code?: string
    region?: string
    city?: string
    address1?: string
    address2?: string
    address_detail?: string
    postal_code?: string
    location?: { latitude?: number; longitude?: number }
  }
  classifications?: string[]
  phone?: string
  checkin?: string          // hh:mm:ss
  checkout?: string
  confirm_type?: string     // immediately | property_confirm
  descriptions?: {
    property?: string
    reservation?: string
    notice?: string
    refund?: string
  }
  tags?: {
    properties?: string[]
    facilities?: string[]
    services?: string[]
    attractions?: string[]
  }
  images?: OndaImage[]
  /** 키 = "Nd"(N일 전), 값 = 환불 비율 %. */
  property_refunds?: Record<string, number>
  updated_at?: string
}

export interface OndaLowestPrice {
  date?: string
  lowest_price?: number
}
