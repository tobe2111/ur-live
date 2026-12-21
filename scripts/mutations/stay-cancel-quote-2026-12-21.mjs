/**
 * 💬 숙소 취소 확인창 환불액 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/stay-cancel-quote-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/stay-cancel-quote-2026-12-21.test.ts'

export default [
  {
    name: '[숙소 취소 확인창] 화면 금액과 실제 환불 계산이 갈라진다',
    file: 'src/features/group-buy/api/stay-cancel-amount.ts',
    find: "return { policy, hoursUntil, rate, amount: Math.floor(Number(b.total_amount) * rate), expired: stayVoucherExpiredUnused(b, now) }",
    replace: "return { policy, hoursUntil, rate, amount: Math.ceil(Number(b.total_amount) * rate), expired: stayVoucherExpiredUnused(b, now) }",
    test: TEST,
    why: '확인창에 보인 금액과 실제로 돌아간 금액이 다르면 손님 항의가 된다.',
  },
  {
    name: '[숙소 취소 확인창] 누르는 순간 다시 받지 않는다',
    file: 'src/pages/MyStaysPage.tsx',
    find: 'const fresh = (await refetch().catch(() => null))?.data?.find((x) => x.id === b.id) ?? b',
    replace: 'const fresh = b',
    test: TEST,
    why: '페이지를 오래 열어 두면 환불 구간이 바뀌어도 옛 금액(예: 100%)을 보여 주고 실제론 0원이 된다.',
  },
  {
    name: '[숙소 취소 확인창] 환불 0원을 말하지 않는다',
    file: 'src/pages/my-stays/cancel-quote.ts',
    find: "if (q.rate <= 0) return '지금 취소하면 환불금이 없어요. 취소 규정에 따라 결제 금액이 돌아가지 않아요.'",
    replace: 'if (q.rate <= 0) return null',
    test: TEST,
    why: '손님이 0원인 줄 모르고 취소한다 — 이 개선의 본래 목적.',
  },
]
