/**
 * 🎟️ 결제 화면이 고르는 쿠폰은 서버가 반드시 받아 준다 (2026-12-24).
 * 종전엔 가장 큰 `value` 를 조건 없이 넣어, 안 맞는 쿠폰이 결제를 계속 취소시켰다.
 */
import { describe, it, expect } from 'vitest'
import { Hono } from 'hono'
import { couponTarget, pickCheckoutCoupon, type CheckoutCoupon } from '@/shared/coupon-pick'
import { computeCouponDiscount } from '@/features/coupons/coupon-discount'
import { couponAppliesToOrder } from '@/shared/coupon-scope'
import { couponRoutes } from '@/features/coupons/api/coupons.routes'
import { d1, openLiveSchema, insert, userToken, makeCtx, SECRET } from '../helpers/live-d1'
import { readCode } from '../helpers/source-text'

const NOW = Date.UTC(2026, 11, 24, 3)
const c = (o: Partial<CheckoutCoupon>): CheckoutCoupon => ({ id: 1, code: 'A', type: 'fixed', value: 3000, ...o })
const item = (price: number, seller_id = 1, quantity = 1, deal_only = 0) => ({ price, seller_id, quantity, deal_only })
const pick = (cs: CheckoutCoupon[], items: ReturnType<typeof item>[]) => pickCheckoutCoupon(cs, items, NOW)

describe('자동으로 넣는 쿠폰', () => {
  it('최소 주문금액이 모자라면 안 넣고, 배송비를 더해 맞추지도 않는다', () => {
    expect(pick([c({ min_order_amount: 10_000 })], [item(9_000)])).toBeNull()
    expect(pick([c({ min_order_amount: 10_000 })], [item(10_000)])?.discount).toBe(3000)
  })
  it('큰 쿠폰이 안 맞으면 맞는 작은 쿠폰을 넣는다', () => {
    const r = pick([c({ id: 1, value: 5000, min_order_amount: 50_000 }), c({ id: 2, value: 1000 })], [item(20_000)])
    expect([r?.coupon.id, r?.discount]).toEqual([2, 1000])
  })
  it('숫자 크기가 아니라 실제로 깎이는 돈으로 고른다', () => {
    expect(pick([c({ id: 1, value: 3000 }), c({ id: 2, type: 'percent', value: 10 })], [item(100_000)])?.coupon.id).toBe(2)
  })
  it('남의 매장·시작 전·끝난·다 쓴 쿠폰은 안 넣는다', () => {
    for (const bad of [{ seller_id: 9 }, { starts_at: '2026-12-24 05:00:00' }, { expires_at: '2026-12-24 02:59:00' }, { total_count: 5, used_count: 5 }]) expect(pick([c(bad)], [item(20_000)])).toBeNull()
    expect(pick([c({ seller_id: 1, starts_at: '2026-12-24 02:00:00', expires_at: '2026-12-24 04:00:00', total_count: 5, used_count: 4 })], [item(20_000)])?.discount).toBe(3000)
  })
  it('교환권 값은 안 깎고, 여러 매장이면 가장 큰 매장 하나로 센다', () => {
    expect(couponTarget([item(5_000, 1), item(9_000, 2), item(1_000, 2)])).toEqual({ amount: 10_000, sellerIds: [1, 2] })
    expect(pick([c({})], [item(5_000, 1, 1, 1)])).toBeNull()
    expect(pick([c({ value: 9_000 })], [item(5_000, 1, 1, 1), item(2_000, 1)])?.discount).toBe(2_000)
    expect(pick([c({ seller_id: 2 })], [item(5_000, 1), item(9_000, 2)])).toBeNull()
  })
  it('고른 쿠폰은 서버 규칙으로 다시 재도 한 푼도 안 달라진다', () => {
    let seed = 7; const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
    let picked = 0
    for (let i = 0; i < 3000; i++) {
      const items = Array.from({ length: 1 + rnd(3) }, () => item(500 + rnd(40) * 500, 1 + rnd(2), 1 + rnd(3)))
      const cs = Array.from({ length: 1 + rnd(4) }, (_, id) => c({ id, type: rnd(2) ? 'percent' : 'fixed', value: rnd(2) ? 1 + rnd(90) : 1000 * (1 + rnd(20)), max_discount: rnd(3) ? null : 1000 * rnd(5), min_order_amount: 5000 * rnd(6), seller_id: rnd(2) ? null : 1 + rnd(2) }))
      const r = pick(cs, items); if (!r) continue
      picked++
      const { amount, sellerIds } = couponTarget(items), ship = 3000 * rnd(2)
      expect(couponAppliesToOrder(r.coupon, sellerIds, NOW)).toBe(true)
      expect(amount + ship).toBeGreaterThanOrEqual(Number(r.coupon.min_order_amount))
      expect(Math.min(r.discount, computeCouponDiscount({ ...r.coupon, max_discount: r.coupon.max_discount ?? null }, amount + ship))).toBe(r.discount)
    }
    expect(picked).toBeGreaterThan(500)
  })
})

describe('쿠폰 번호를 직접 넣을 때', () => {
  it('다른 매장 쿠폰은 적용됐다고 하지 않고, 상품값보다 많이 깎지 않는다', async () => {
    const raw = openLiveSchema(), DB = d1(raw), app = new Hono(); app.route('/api/coupons', couponRoutes)
    insert(raw, 'coupons', { code: 'SHOP9', name: '9번 매장', type: 'fixed', value: 3000, seller_id: 9, is_active: 1 })
    insert(raw, 'coupons', { code: 'ALL', name: '전체', type: 'fixed', value: 3000, is_active: 1 })
    const uid = insert(raw, 'users', { name: 'g', email: 'g@example.test' }), tok = await userToken(uid)
    const apply = async (body: unknown) => {
      raw.exec('DELETE FROM rate_limit_attempts')
      const r = await app.request('/api/coupons/apply', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify(body) }, { DB, JWT_SECRET: SECRET }, makeCtx().ctx)
      return await r.json() as { success: boolean; error?: string; data?: { discount: number } }
    }
    expect((await apply({ code: 'SHOP9', order_amount: 20_000, seller_ids: [1] })).error).toBe('이 주문에는 쓸 수 없는 쿠폰입니다')
    expect((await apply({ code: 'SHOP9', order_amount: 20_000, seller_ids: [9] })).data?.discount).toBe(3000)
    expect((await apply({ code: 'ALL', order_amount: 2_000, seller_ids: [1] })).data?.discount).toBe(2000)
  })
  it('결제 화면은 이 규칙을 쓰고, 손님이 직접 넣은 쿠폰은 덮지 않는다', () => {
    const page = readCode('src/pages/CheckoutPage.tsx')
    expect(page).toContain('if (manualCouponRef.current || cartItems.length === 0) return')
    expect(page).toContain('pickCheckoutCoupon(myCoupons, cartItems)')
    expect(readCode('src/pages/checkout/CouponSection.tsx')).toContain('order_amount: target.amount, seller_ids: target.sellerIds')
  })
})
