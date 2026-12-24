/** 🧬 주입 — 쿠폰 받기 화면의 타이머 (2026-12-24) */
export default [
  { name: '쿠폰타이머 — 화면을 떠나도 타이머가 남는다', file: 'src/pages/CouponClaimPage.tsx',
    find: '    return () => clearTimeout(t)\n', replace: '    void t\n',
    test: 'src/tests/unit/coupon-claim-timer-2026-12-24.test.tsx', why: '시험 환경이 닫힌 뒤 타이머가 터져 main 배포가 우연히 멎는다.' },
]
