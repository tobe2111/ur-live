const test = 'src/tests/unit/stay-form-simple-2026-12-24.test.tsx'
const file = 'src/pages/seller-meal-voucher/StayRoomsFields.tsx'
export default [
  {
    name: '[숙소 칸] 쉼표 친 요금을 0 으로 읽는다',
    file,
    find: "Number(v.replace(/\\D/g, '')) || 0",
    replace: 'Number(v) || 0',
    test,
    why: '"120,000" 이라고 친 사장님이 요금이 비었다는 말을 듣는다.',
  },
  {
    name: '[숙소 칸] 기준 인원이 최대를 넘어간다',
    file,
    find: 'max_guests: Math.max(n, r.max_guests)',
    replace: 'max_guests: r.max_guests',
    test,
    why: '기준 4명 · 최대 2명인 객실이 저장된다.',
  },
]
