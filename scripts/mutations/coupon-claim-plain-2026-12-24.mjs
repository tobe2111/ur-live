/** 🧬 주입 — 쿠폰 받기 화면 (2026-12-24) */
export default [
  { name: 'coupon-claim: 이미 받은 사람을 다시 홈으로 보낸다', file: 'src/pages/CouponClaimPage.tsx',
    find: "navigate('/my-coupons', { replace: true })", replace: "navigate('/coupon/AAA')",
    test: 'src/tests/unit/coupon-claim-plain-2026-12-24.test.tsx', why: '이미 받은 쿠폰이 어디 있는지 모른 채 홈으로 간다.' },
  { name: 'coupon-claim: 받은 쿠폰을 못 쓰는 목록으로 보낸다', file: 'src/pages/CouponClaimPage.tsx',
    find: "navigate('/my-coupons')}", replace: "navigate('/browse')}",
    test: 'src/tests/unit/coupon-claim-plain-2026-12-24.test.tsx', why: '/browse 는 교환권 목록으로 넘어가고 교환권에는 쿠폰을 못 쓴다.' },
]
