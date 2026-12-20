/**
 * 🏨 `product_stay_info` 에서 사장님(·에이전시)이 고칠 수 있는 칸 — 셀러 수정(`PUT /api/seller/stays/:id`)과
 * 어드민 대리 입력(`PUT /api/admin/stays/:id/info`, 2026-12-20)이 **같은 목록**을 쓴다(두 벌이면 한쪽만 늘어난다).
 * JSON 배열 칸은 문자열이 아니면 서버가 직렬화한다.
 */
export const STAY_INFO_EDIT_FIELDS = [
  'property_type','star_rating','total_rooms','check_in_time','check_out_time',
  'address','address_detail','postal_code','region_sido','region_sigungu',
  'latitude','longitude','amenities','room_amenities',
  'cancellation_policy','custom_cancellation_text','house_rules','check_in_instructions',
  'description_full','nearby_attractions','min_nights','max_nights','advance_booking_days',
  // 🛡️ 2026-05-18: sale_mode + voucher + referral.
  'sale_mode','voucher_validity_days','voucher_weekday_only','voucher_weekend_only',
  'referral_enabled','influencer_discount_pct','influencer_commission_pct',
] as const

export const STAY_INFO_JSON_FIELDS: ReadonlySet<string> = new Set(['amenities', 'room_amenities', 'nearby_attractions'])
