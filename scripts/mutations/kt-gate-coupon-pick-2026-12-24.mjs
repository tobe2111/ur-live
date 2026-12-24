/** 🧬 주입 — KT 잔액 문과 결제 쿠폰 고르기 (2026-12-24) */
const KT = 'src/tests/unit/kt-balance-gate-2026-12-24.test.tsx', CP = 'src/tests/unit/coupon-pick-2026-12-24.test.ts'
export default [
  { name: 'kt-gate: 딜 교환(/join)이 잔액을 안 본다', file: 'src/features/group-buy/api/group-buy.routes.ts',
    find: '!(await canSendKt(c.env, [{ productId, qty }]))', replace: 'false', test: KT, why: '딜만 빠지고 쿠폰은 못 간다.' },
  { name: 'kt-gate: 딜 결제(/points/pay)가 잔액을 안 본다', file: 'src/features/points/api/points.routes.ts',
    find: 'if (normalizedItems.some(i => i.deal_only)) {', replace: 'if (false) {', test: KT, why: '결제 화면으로 사면 문이 뚫린다.' },
  { name: 'kt-gate: 카드 주문이 잔액을 안 본다', file: 'src/worker/routes/order.routes.ts',
    find: "if (!(await kt.canSendKt(c.env, request.items", replace: "if (!(await kt.anySendKt(c.env, request.items", test: KT, why: '돈만 받고 못 보낸다.' },
  { name: 'kt-gate: 장 수를 안 센다', file: 'src/features/group-buy/api/kt-balance-gate.ts',
    find: 'Number(r.cost) * (qty.get(Number(r.id)) ?? 0)', replace: 'Number(r.cost)', test: KT, why: '한 장 값으로 열 장을 판다.' },
  { name: 'kt-gate: 잔액을 모르면 판다', file: 'src/features/group-buy/api/kt-balance-gate.ts',
    find: 'balance != null && balance >= need', replace: 'balance == null || balance >= need', test: KT, why: 'KT 가 죽어 있을 때 딜만 빠진다.' },
  { name: 'kt-gate: 충전해도 화면이 안 풀린다', file: 'src/pages/vouchers/useVoucherPaused.ts',
    find: 'setPaused(false)', replace: 'setPaused(true)', test: KT, why: '충전한 뒤에도 품절로 남는다.' },
  { name: 'coupon-pick: 최소 주문금액을 안 본다', file: 'src/shared/coupon-pick.ts',
    find: 'if (amount < (Number(c.min_order_amount) || 0)) continue', replace: '', test: CP, why: '서버가 거절해 결제가 계속 취소된다.' },
  { name: 'coupon-pick: 매장 범위를 안 본다', file: 'src/shared/coupon-pick.ts',
    find: 'if (!couponAppliesToOrder({ seller_id: c.seller_id }, sellerIds, nowMs)) continue', replace: '', test: CP, why: '남의 매장 쿠폰이 결제를 막는다.' },
  { name: 'coupon-pick: 직접 넣은 쿠폰을 덮는다', file: 'src/pages/CheckoutPage.tsx',
    find: 'manualCouponRef.current || cartItems.length === 0', replace: 'cartItems.length === 0', test: CP, why: '손님이 고른 쿠폰이 사라진다.' },
  { name: 'coupon-pick: 번호 입력이 매장 범위를 안 본다', file: 'src/features/coupons/api/coupons.routes.ts',
    find: 'Array.isArray(seller_ids) && !couponAppliesToOrder', replace: 'false && !couponAppliesToOrder', test: CP, why: '적용됐다고 하고 결제 직전에 취소된다.' },
]
