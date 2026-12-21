/**
 * 🏡 숙소 점검 2차 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/stay-refund-core-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/stay-refund-core-2026-12-21.test.ts'

export default [
  {
    name: '[숙소 환불] 이용권을 먼저 잡지 않는다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: 'const hold = await unify.holdStayVoucherForCancel(DB, b.id)',
    replace: "const hold = 'none' as 'none' | 'held' | 'used' | 'gone'",
    test: TEST,
    why: '취소 순간 사장님이 QR 을 찍으면 환불도 되고 사용(정산)도 된다.',
  },
  {
    name: '[숙소 환불] 예약 CAS 가 상태를 고정하지 않는다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: "`UPDATE stay_bookings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status = ?`,\n  ).bind(b.id, b.status)",
    replace: "`UPDATE stay_bookings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND ? IS NOT NULL`,\n  ).bind(b.id, b.status)",
    test: TEST,
    why: '두 번 누르면 재고가 두 번 풀리고 회수가 두 번 돈다.',
  },
  {
    name: '[숙소 환불] 사장님이 남의 매장 예약을 취소할 수 있다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: "if (p.actor === 'seller' && Number(b.seller_id) !== Number(p.sellerId)) return",
    replace: "if (p.actor === 'seller' && Number(b.seller_id) === -1) return",
    test: TEST,
    why: 'IDOR — 다른 매장 예약을 취소·환불시킨다.',
  },
  {
    name: '[숙소 환불] 사장님 취소가 요청 금액을 믿는다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: "if (actor === 'seller' || requested == null",
    replace: "if (requested == null",
    test: TEST,
    why: '매장 사정 취소인데 손님이 일부만 돌려받는다.',
  },
  {
    name: '[숙소 환불] 이미 쓴 이용권을 환불해도 이용권이 사용 상태로 남는다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: `await DB.prepare("UPDATE vouchers SET status = 'refunded' WHERE id = ? AND status = 'used'").bind(v.id).run()`,
    replace: 'void 0',
    test: TEST,
    why: '돈을 돌려준 이용권이 매장 정산·지갑에 사용 완료로 남는다.',
  },
  {
    name: '[숙소 환불] 판매 수를 되돌리지 않는다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: 'return prevStatus !== \'pending\'',
    replace: 'return false',
    test: TEST,
    why: '취소된 숙소가 판매 수에 남는다.',
  },
  {
    name: '[숙소 이용권] 발급 메우기가 이미 있는 이용권도 고른다',
    file: 'src/features/group-buy/api/stay-voucher-unify.ts',
    find: '         AND NOT EXISTS (SELECT 1 FROM vouchers v WHERE v.stay_booking_id = sb.id)\n',
    replace: '',
    test: TEST,
    why: '매일 마감마다 쓸데없는 발급 시도 — 대상 판정이 틀린다.',
  },
  {
    name: '[숙소 이용권] 마감 cron 이 발급 실패분을 안 채운다',
    file: 'src/worker/cron/stay-no-show.ts',
    find: "  await (await import('../../features/group-buy/api/stay-voucher-unify')).backfillMissingStayVouchers(DB)\n",
    replace: '',
    test: TEST,
    why: '결제 때 이용권 발급이 실패한 숙소는 매장 정산 원장이 영영 안 남는다.',
  },
  {
    name: '[에이전시] 오늘 숫자가 숙소를 빼먹는다',
    file: 'src/features/agency-console/api/agency-store-today.ts',
    find: '  for (const r of stayToday.results || []) {',
    replace: '  for (const r of [] as typeof stayToday.results) {',
    test: TEST,
    why: '에이전시가 맡은 숙소가 팔려도 오늘 매출이 0 으로 보인다.',
  },
  {
    name: '[숙소 환불] 손님이 남의 예약을 취소할 수 있다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: "if (p.actor === 'user' && Number(b.user_id) !== Number(p.userId)) return",
    replace: "if (p.actor === 'user' && Number(b.user_id) === -1) return",
    test: TEST,
    why: 'IDOR — 다른 손님의 숙소 예약을 취소·환불시킨다.',
  },
  {
    name: '[숙소 환불] 손님 취소의 토스 멱등 키가 바뀐다',
    file: 'src/features/group-buy/api/stay-refund-core.ts',
    find: 'user: (id) => `stay-cancel-${id}`,',
    replace: 'user: (id) => `user-stay-cancel-${id}`,',
    test: TEST,
    why: '배포 직전에 들어간 취소 재시도가 새 키로 한 번 더 환불된다.',
  },
]
