const test = 'src/tests/unit/appointment-refund-hole-2026-12-24.test.ts'
const ROUTE = 'src/features/appointments/api/appointments.routes.ts'
const RULES = 'src/features/appointments/api/appointment-rules.ts'
export default [
  { name: '[예약 환불] 아무 주문으로나 예약이 잡힌다', file: ROUTE, test,
    find: 'if (no) return c.json({ success: false, error: no }, 403) }', replace: 'void no }',
    why: '남의 주문·이미 쓴 이용권으로 예약을 잡고 취소하면 환불로 이어진다.' },
  { name: '[예약 환불] 쓴 이용권도 예약 취소로 환불된다', file: RULES, test,
    find: "  if (block) return { method: 'none', status: 'kept' }\n", replace: '',
    why: '밥을 먹고 나서 전액을 돌려받는다. 손해는 매장이 진다.' },
  { name: '[예약 환불] 주문 주인을 안 본다', file: RULES, test,
    find: 'WHERE o.id = ? AND o.user_id = ? AND UPPER', replace: "WHERE o.id = ? AND ? <> '' AND UPPER",
    why: '남의 주문 번호를 적어도 예약이 잡힌다.' },
  { name: '[예약 환불] 지난 시간을 세계 표준시로 본다', file: RULES, test,
    find: 'const KST = 9 * 3600_000', replace: 'const KST = 0',
    why: '자정부터 오전 9시 사이에는 어제 날짜로 예약이 잡힌다.' },
  { name: '[예약 화면] 닫는 요일도 날짜로 내민다', file: 'src/pages/my-appointments/BookingSheet.tsx', test,
    find: 'if (openDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay())) out.push(d)', replace: 'out.push(d)',
    why: '눌러 볼 때마다 자리가 없다고 나온다.' },
]
