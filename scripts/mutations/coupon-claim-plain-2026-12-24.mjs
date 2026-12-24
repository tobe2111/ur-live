/** 🧬 주입 — 쿠폰 받기 화면 (2026-12-24) */
export default [
  { name: 'coupon-claim: 이미 받은 사람을 다시 홈으로 보낸다', file: 'src/pages/CouponClaimPage.tsx',
    find: "active:opacity-90\">{t('myCoupons.title')}</button>", replace: "active:opacity-90\">{t('couponClaim.goHome')}</button>",
    test: 'src/tests/unit/coupon-claim-plain-2026-12-24.test.tsx', why: '이미 받은 쿠폰이 어디 있는지 모른 채 홈으로 간다.' },
]
