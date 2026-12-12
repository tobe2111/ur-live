/**
 * 🏨 온다(ONDA) 판매처(Channel) API 타입 — 2026-12-12 연동 뼈대.
 *
 * 근거: 온다 개발자센터 Channel API 문서(대표가 올린 ONDA-CHANNEL-CLAUDE.md, 2026-12-12 기준).
 * 문서에 적힌 필드만 옮겼다. 실제 키를 받은 뒤 개발 환경 응답과 다시 맞춰 볼 것(문서 ≠ 실측일 수 있다).
 *
 * 설계 문서: docs/design/onda-channel-integration-2026-12.md
 */

export type OndaLocale = 'ko-KR' | 'en-US' | 'zh-CN' | 'ja-JP' | 'vn-VN' | 'th-TH' | 'zh-TW'

/** GET /inventories · webhook inventory_updated 의 하루치 재고·요금. */
export interface OndaInventory {
  rateplan_id: string
  date: string            // 투숙일 yyyy-mm-dd
  vacancy: number         // 0 이면 예약 불가
  currency?: string
  basic_price: number
  sale_price: number      // basic_price 이하
  promotion_type?: string | null
  extra_adult?: number
  extra_child?: number
  extra_infant?: number
  checkin?: string
  checkout?: string
  length_of_stay?: { min: number; max: number }
}

/** GET .../checkavail */
export interface OndaCheckAvail {
  checkin: string
  checkout: string
  property_id: string
  roomtype_id: string
  rateplan_id: string
  availability: boolean
  dates: Array<{ date: string; vacancy: number }>
}

/** 취소·환불 정책 한 구간 — `until` 시각까지 취소하면 refund_amount 를 돌려준다. */
export interface OndaRefundStep {
  until: string           // ISO8601
  percent: number
  refund_amount: number
  charge_amount: number
}

/** GET .../refund_policy (Dynamic Policy — 실제 취소 때 적용되는 정책) */
export interface OndaRefundPolicy {
  checkin: string
  checkout: string
  refund_type?: 'nights'
  type?: 'nights'
  refund_policy: OndaRefundStep[]
}

export interface OndaGuest {
  name?: string
  email?: string
  phone?: string
  nationality?: string
}

/** POST /properties/{property_id}/bookings 요청 본문 */
export interface OndaCreateBookingBody {
  currency: string
  channel_booking_number: string
  checkin: string
  checkout: string
  rateplans: Array<{
    rateplan_id: string
    amount: number
    number_of_guest: { adult?: number; child_age?: number[] }
    guests: OndaGuest[]
  }>
  booker: {
    name: string
    email: string
    phone: string
    nationality: string   // ISO 3166-1 alpha-2
    timezone: string      // TZ database name
  }
}

export type OndaBookingStatus = 'pending' | 'confirmed' | 'canceled'

/** 예약 생성·조회 응답 (필요한 필드만) */
export interface OndaBooking {
  property_id: string
  property_name?: string
  booking_number: string
  channel_booking_number: string
  status: OndaBookingStatus
  checkin: string
  checkout: string
  currency: string
  total_amount: number
  rateplans: Array<{
    rateplan_id: string
    roomtype_id?: string
    amount: number
    refundable?: boolean
    refund_policy?: OndaRefundStep[]
  }>
}

/** PUT .../bookings/{booking_number}/cancel */
export interface OndaCancelBody {
  canceled_by?: 'user' | 'system'
  reason?: string
  currency?: string
  total_amount?: number
  refund_amount?: number
}

export interface OndaCancelResult {
  booking_number: string
  channel_booking_number: string
  currency: string
  total_amount: number
  refund_amount: number
}

// ─── Webhook (온다 → 유어딜, 기본 메서드 PUT) ───────────────────────────────

export type OndaWebhookTarget = 'property' | 'roomtype' | 'rateplan'

export interface OndaContentsUpdated {
  event_type: 'contents_updated'
  event_detail: { target: OndaWebhookTarget; property_id: number | string; roomtype_id?: number | string; rateplan_id?: number | string }
  timestamp: string
}

export interface OndaStatusUpdated {
  event_type: 'status_updated'
  event_detail: {
    target: OndaWebhookTarget
    property_id: number | string
    roomtype_id?: number | string
    rateplan_id?: number | string
    status: 'enabled' | 'disabled' | 'deleted'
  }
  timestamp: string
}

export interface OndaInventoryUpdated {
  event_type: 'inventory_updated'
  event_details: Array<Omit<OndaInventory, 'rateplan_id'> & {
    property_id: number | string
    roomtype_id: number | string
    rateplan_id: number | string
  }>
  timestamp: string
}

export type OndaWebhookEvent = OndaContentsUpdated | OndaStatusUpdated | OndaInventoryUpdated

// ─── 유어딜 쪽 연결 정보 ────────────────────────────────────────────────────

/** 유어딜 객실(product_stay_rooms) 1개 ↔ 온다 요금제 1개. 표: onda_room_links */
export interface OndaRoomLink {
  room_id: number
  product_id: number
  onda_property_id: string
  onda_roomtype_id: string
  onda_rateplan_id: string
  is_active: number        // 1 = 동기화·예약 대상
}
