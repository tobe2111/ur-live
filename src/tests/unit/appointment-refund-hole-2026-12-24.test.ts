/**
 * 🗓️ 시간 예약으로 환불받던 구멍 (2026-12-24) — 진짜 라우트를 라이브 구조의 sqlite 위에서 돌린다(카드사만 가짜).
 *  ① 예약은 내가 산, 아직 안 쓴, 그 상품의 주문으로만 잡힌다
 *  ② 이미 쓴 이용권 · 7일 지난 이용권은 예약을 취소해도 돈이 안 나간다
 *  ③ 환불되면 이용권도 같이 죽는다(종전엔 돈을 받고도 '미사용' 이용권이 남았다)
 *  ④ 이미 지난 시간은 보여 주지도, 받지도 않는다(한국 시각)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Hono } from 'hono'
import { appointmentsRoutes } from '@/features/appointments/api/appointments.routes'
import { kstNow, slotPassed } from '@/features/appointments/api/appointment-rules'
import { openDates } from '@/pages/my-appointments/BookingSheet'
import { canCancel } from '@/pages/MyAppointmentsPage'
import { stayYmd } from '@/shared/stays-early'
import { d1, insert, makeCtx, openLiveSchema, q1, SECRET, stubOutbound, userToken, type Raw } from '../helpers/live-d1'

const app = new Hono().route('/api', appointmentsRoutes)
let db: Raw
let out: ReturnType<typeof stubOutbound>
const day = kstNow(Date.now() + 3 * 86400000).date
const dow = new Date(`${day}T00:00:00Z`).getUTCDay()

async function call(method: string, path: string, user: number, body?: unknown) {
  const { ctx, drain } = makeCtx()
  const res = await app.request(`https://x.test/api${path}`, {
    method, headers: { Authorization: `Bearer ${await userToken(user)}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  }, { DB: d1(db), JWT_SECRET: SECRET, TOSS_SECRET_KEY: 'test_sk_x' }, ctx)
  await drain()
  return { status: res.status, body: await res.json() as { success: boolean; error?: string; data?: Record<string, any> } }
}
const book = (user: number, order_id: number | undefined, product_id = 1, start_time = '10:00', booking_date = day) =>
  call('POST', '/appointments/book', user, { product_id, order_id, booking_date, start_time, end_time: '11:00', user_name: '시험', user_phone: '01000000000' })

/** 주문 하나 + 이용권 한 장. */
function order(id: number, user: number, o: { status?: string; voucher?: string; ageDays?: number; product?: number } = {}) {
  insert(db, 'orders', { id, order_number: `UR${id}`, user_id: String(user), seller_id: 5, status: o.status ?? 'PAID', total_amount: 30000, payment_method: '카드', payment_key: `pk${id}`, payment_status: 'approved' })
  insert(db, 'order_items', { order_id: id, product_id: o.product ?? 1, quantity: 1 })
  insert(db, 'vouchers', { order_id: id, product_id: o.product ?? 1, user_id: String(user), code: `V${id}`, status: o.voucher ?? 'unused' })
  if (o.ageDays) db.exec(`UPDATE vouchers SET created_at = datetime('now', '-${o.ageDays} days') WHERE order_id = ${id}`)
}

beforeEach(() => {
  db = openLiveSchema(); out = stubOutbound()
  for (const u of [1, 2]) insert(db, 'users', { id: u, name: `u${u}`, email: `u${u}@x.test` })
  for (const p of [1, 2]) insert(db, 'products', { id: p, name: `p${p}`, seller_id: 5, booking_required: 1 })
  insert(db, 'product_booking_slots', { product_id: 1, seller_id: 5, day_of_week: dow, start_time: '10:00', end_time: '11:00', capacity: 5 })
})
afterEach(() => out.restore())

describe('① 예약할 수 있는 주문', () => {
  it('내가 산 안 쓴 이용권이면 잡히고, 같은 주문으로 두 번은 안 된다', async () => {
    order(10, 1)
    expect((await book(1, 10)).status).toBe(200)
    expect((await book(1, 10)).status).toBe(403)
  })
  it('주문이 없거나, 남의 것이거나, 다른 상품이거나, 결제 전이거나, 다 쓴 것이면 안 된다', async () => {
    order(11, 2); order(12, 1, { product: 2 }); order(13, 1, { status: 'PENDING' }); order(14, 1, { voucher: 'used' })
    for (const id of [undefined, 11, 12, 13, 14]) expect((await book(1, id)).status, String(id)).toBe(403)
    expect(q1(db, 'SELECT COUNT(*) n FROM appointment_bookings')).toEqual({ n: 0 })
  })
  it("다 쓴 이용권은 '예약을 잡아주세요' 에 안 뜬다", async () => {
    order(15, 1); order(16, 1, { voucher: 'used' })
    const r = await call('GET', '/appointments/bookable', 1)
    expect((r.body.data as unknown as Array<{ order_id: number }>).map((x) => x.order_id)).toEqual([15])
  })
})

describe('②③ 취소와 환불', () => {
  const cancel = async (orderId: number, before: string) => {
    order(orderId, 1); expect((await book(1, orderId)).status).toBe(200)
    if (before) db.exec(before)
    const { id } = q1<{ id: number }>(db, 'SELECT id FROM appointment_bookings')!
    return call('PATCH', `/appointments/${id}/cancel`, 1, {})
  }
  it('안 쓴 이용권이면 카드로 전액 돌려주고 이용권도 같이 죽는다', async () => {
    const r = await cancel(20, '')
    expect(r.body.data?.refund).toMatchObject({ method: 'toss', amount: 30000, status: 'refunded' })
    expect(out.toss.map((t) => [t.kind, t.amount])).toEqual([['cancel', 30000]])
    expect(q1(db, 'SELECT status FROM vouchers WHERE order_id = 20')).toEqual({ status: 'refunded' })
    expect(q1(db, 'SELECT status, refunded_amount FROM orders WHERE id = 20')).toEqual({ status: 'REFUNDED', refunded_amount: 30000 })
  })
  it.each([
    ['예약한 뒤 써 버린 이용권', "UPDATE vouchers SET status = 'used' WHERE order_id = 21"],
    ['산 지 7일이 지난 이용권', "UPDATE vouchers SET created_at = datetime('now', '-8 days') WHERE order_id = 21"],
  ])('%s — 예약만 풀리고 돈은 안 나간다', async (_n, before) => {
    const r = await cancel(21, before)
    expect(r.status).toBe(200)
    expect(r.body.data?.refund).toMatchObject({ method: 'none', status: 'kept' })
    expect(out.toss).toEqual([])
    expect(q1(db, 'SELECT status FROM orders WHERE id = 21')).toEqual({ status: 'PAID' })
    expect(q1(db, 'SELECT status FROM appointment_bookings')).toEqual({ status: 'cancelled' })
  })
})

describe('④ 지난 시간', () => {
  it('한국 시각으로 판정한다', () => {
    const at = Date.parse('2026-12-24T00:30:00+09:00') // 세계 표준시로는 아직 23일
    expect(slotPassed('2026-12-23', '23:00', at)).toBe(true)
    expect(slotPassed('2026-12-24', '00:30', at)).toBe(true)
    expect(slotPassed('2026-12-24', '10:00', at)).toBe(false)
  })
  it('지난 날짜는 받지 않고, 여는 요일을 알려 준다', async () => {
    order(30, 1)
    expect((await book(1, 30, 1, '10:00', kstNow(Date.now() - 86400000).date)).status).toBe(400)
    const r = await call('GET', `/products/1/available-slots?date=${day}`, 1)
    expect(r.body.data?.open_days).toEqual([dow]); expect(r.body.data?.slots).toHaveLength(1)
  })
})

describe('⑤ 화면', () => {
  it('여는 요일만 날짜로 늘어놓는다', () => {
    const now = Date.parse('2026-12-24T10:00:00+09:00') // 목요일
    expect(openDates([1, 6], (i) => stayYmd(i, now), 8)).toEqual(['2026-12-26', '2026-12-28'])
    expect(openDates([], (i) => stayYmd(i, now))).toEqual([])
  })
  it('시작 12시간 전부터는 취소 버튼을 안 그린다(서버가 받지 않는다)', () => {
    const now = Date.parse('2026-12-24T10:00:00+09:00')
    expect(canCancel({ booking_date: '2026-12-24', start_time: '22:00' }, now)).toBe(true)
    expect(canCancel({ booking_date: '2026-12-24', start_time: '21:59' }, now)).toBe(false)
  })
})
