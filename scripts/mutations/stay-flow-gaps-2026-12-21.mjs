/**
 * 🏡 숙소 한 바퀴 점검 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/stay-flow-gaps-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/stay-flow-gaps-2026-12-21.test.ts'

export default [
  {
    name: '[숙소 점검] 결제 확정이 에이전시 몫을 안 적립한다',
    file: 'src/features/group-buy/api/stay-sale-effects.ts',
    find: 'await creditBrokerShare(DB, {',
    replace: 'void ((_d: unknown, _x: unknown) => null)(DB, {',
    test: TEST,
    why: '에이전시가 맡은 숙소가 팔려도 에이전시 몫이 0 이다(플레이가비).',
  },
  {
    name: '[숙소 점검] 취소 수수료가 매장 정산에서 빠진다',
    file: 'src/features/group-buy/api/stay-sale-effects.ts',
    find: 'await recordVoucherUsedLedger(DB, { voucher_id: v.id, order_amount: kept, merchant_id: sellerId })',
    replace: 'void 0',
    test: TEST,
    why: '손님이 50%만 돌려받고 취소해도 매장은 나머지 50%를 못 받는다.',
  },
  {
    name: '[숙소 점검] 에이전시 몫을 취소해도 회수하지 않는다',
    file: 'src/features/group-buy/api/stay-referral.ts',
    find: 'await clawbackAgencyShare(DB, {',
    replace: 'void ((_d: unknown, _x: unknown) => null)(DB, {',
    test: TEST,
    why: '취소된 숙소의 에이전시 몫이 그대로 지급된다(머니 룰 ②).',
  },
  {
    name: '[숙소 점검] 남는 금액 계산이 환불액을 무시한다',
    file: 'src/features/group-buy/api/stay-sale-effects.ts',
    find: 'return Math.max(0, total - Math.max(0, refund))',
    replace: 'return Math.max(0, total)',
    test: TEST,
    why: '전액 환불한 취소에도 매장 정산이 적힌다(이중 지급).',
  },
  {
    name: '[숙소 점검] 지갑에 실패만 하는 버튼이 다시 뜬다',
    file: 'src/pages/my-vouchers/QRModal.tsx',
    find: "const canSelfCancel = !gifted && !isStay && voucher.status === 'unused'",
    replace: "const canSelfCancel = !gifted && voucher.status === 'unused'",
    test: TEST,
    why: '숙소 이용권에 누르면 늘 409 인 취소 버튼이 보인다.',
  },
  {
    name: '[숙소 점검] 숙소 이용권 선물이 서버에서 통과한다',
    file: 'src/features/group-buy/api/voucher-gift.routes.ts',
    find: "if (v.category === 'stay_voucher')",
    replace: 'if (false)',
    test: TEST,
    why: '예약은 산 사람 이름인데 QR 만 친구에게 넘어가 소유·환불이 꼬인다.',
  },
]
