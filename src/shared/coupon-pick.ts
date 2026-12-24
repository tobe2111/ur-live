/**
 * 🎟️ 결제 화면이 쿠폰을 **자동으로 고르는 규칙** (2026-12-24 대표 "남은 것 둘 다 고쳐줘").
 *
 * 종전: 가진 쿠폰 중 `value` 가 가장 큰 것을 조건도 안 보고 넣었다. 최소 주문금액이나 매장이 안 맞으면 서버가 할인을
 *   거절 → 화면 금액과 서버 금액이 달라 결제 직전에 주문이 취소됐다. 새로고침해도 같은 쿠폰이 다시 들어가
 *   **그 손님은 영영 결제할 수 없었다.** 또 `10%` 쿠폰(value 10)이 `3,000원` 쿠폰(value 3000)을 절대 못 이겼다.
 *
 * 규칙: 서버 두 경로(`/api/orders` 카드 · `/api/points/pay` 딜)가 **둘 다 받아 줄** 쿠폰만, 실제로 가장 많이 깎이는 것으로.
 *   - 쿠폰은 주문이 여러 매장으로 나뉘면 소계가 가장 큰 매장 한 곳에만 붙는다(`useBeforePayment` 와 같은 고르기).
 *   - 최소 주문금액과 할인은 그 매장의 상품값으로 센다. 배송비와 교환권(deal_only)은 뺀다.
 *
 * ⚠️ 못 막는 것: 화면을 연 뒤 쿠폰이 소진·만료되는 것. 그때는 서버가 막고, 새로고침하면 그 쿠폰은 빠진다.
 */
import { computeCouponDiscount } from '../features/coupons/coupon-discount'
import { couponAppliesToOrder } from './coupon-scope'
import { parseUTCDate } from '../utils/date'

export interface CheckoutCoupon {
  id: number; code: string; type: string; value: number
  max_discount?: number | null; min_order_amount?: number | null
  total_count?: number | null; used_count?: number | null
  seller_id?: number | string | null; starts_at?: string | null; expires_at?: string | null
}
export interface CouponCartItem {
  seller_id?: number | string | null; quantity: number
  price_snapshot?: number | null; price?: number | null; deal_only?: number | null
}

/** 쿠폰이 붙는 매장의 상품값과, 장바구니에 든 매장 전부. */
export function couponTarget(items: ReadonlyArray<CouponCartItem>): { amount: number; sellerIds: number[] } {
  // 숫자 키 객체 = `sellerGroups` 와 같은 순서(작은 매장 번호부터). 소계가 같으면 앞의 것이다.
  const groups: Record<number, { subtotal: number; couponable: number }> = {}
  for (const i of items) {
    const g = (groups[Number(i.seller_id) || 0] ??= { subtotal: 0, couponable: 0 })
    const line = (i.price_snapshot ?? i.price ?? 0) * i.quantity
    g.subtotal += line
    if (Number(i.deal_only) !== 1) g.couponable += line
  }
  const list = Object.values(groups)
  const top = list.reduce((a, b) => (b.subtotal > a.subtotal ? b : a), list[0] ?? { subtotal: 0, couponable: 0 })
  return { amount: top.couponable, sellerIds: Object.keys(groups).map(Number) }
}

/** 이 장바구니에 쓸 수 있는 쿠폰 중 가장 많이 깎이는 것. 없으면 null. */
export function pickCheckoutCoupon(
  coupons: ReadonlyArray<CheckoutCoupon>, items: ReadonlyArray<CouponCartItem>, nowMs: number = Date.now(),
): { coupon: CheckoutCoupon; discount: number } | null {
  const { amount, sellerIds } = couponTarget(items)
  let best: { coupon: CheckoutCoupon; discount: number } | null = null
  for (const c of coupons) {
    // DB 시각은 표시 없는 UTC 다. 그대로 읽으면 한국 브라우저에서 9시간 어긋난다.
    if (c.starts_at && parseUTCDate(c.starts_at).getTime() > nowMs) continue
    if (!couponAppliesToOrder({ seller_id: c.seller_id }, sellerIds, nowMs)) continue
    if (c.expires_at && parseUTCDate(c.expires_at).getTime() < nowMs) continue
    if (Number(c.total_count) > 0 && Number(c.used_count) >= Number(c.total_count)) continue
    if (amount < (Number(c.min_order_amount) || 0)) continue
    const discount = computeCouponDiscount({ type: c.type, value: c.value, max_discount: c.max_discount ?? null }, amount)
    if (discount > (best?.discount ?? 0)) best = { coupon: c, discount }
  }
  return best
}
