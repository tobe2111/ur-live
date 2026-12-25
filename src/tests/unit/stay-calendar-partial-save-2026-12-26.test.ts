/**
 * 🗓️ 숙소 달력 저장: 바꾼 칸만 바뀐다 (2026-12-26).
 *
 * 종전 저장은 날짜마다 세 값(남은 객실 · 가격 · 막힘)을 늘 함께 보내고 통째로 덮었다. 그래서
 *   · 가격만 바꿔도 막아 둔 날이 풀리고, 막기만 해도 그날 가격이 지워지고,
 *   · 이미 예약된 날의 가격을 바꾸면 남은 객실이 다시 채워져 **같은 방이 두 번 팔릴 수 있었다.**
 * 못 보는 것: 진짜 브라우저의 터치 · 라이브 D1 의 동시 저장.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { Hono } from 'hono'
import { d1, openLiveSchema, insert, q1, sellerToken, makeCtx, SECRET, type Raw } from '../helpers/live-d1'
import { sellerStaysRoutes } from '@/features/seller/api/seller-stays.routes'
import { krHolidaysFrom, isKrHoliday } from '@/shared/kr-holidays'
import { dayPatchBody } from '@/pages/seller-product-edit/stay-calendar-edit'

type Row = { available_count: number; price_override: number | null; is_blocked: number }

describe('달력 저장', () => {
  let raw: Raw, DB: D1Database, STAY: number, ROOM: number, tok: string
  const D = '2027-03-06'
  const app = new Hono()
  app.route('/api/seller', sellerStaysRoutes)
  const put = async (dates: unknown[]) => {
    const { ctx, drain } = makeCtx()
    const r = await app.request(`https://urdeal.kr/api/seller/stays/${STAY}/calendar`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify({ room_id: ROOM, dates }),
    }, { DB, JWT_SECRET: SECRET, ENVIRONMENT: 'development' }, ctx)
    await drain()
    return { status: r.status, json: await r.json() as { success: boolean; data?: { updated: number; capped: number } } }
  }
  const row = (d = D) => q1(raw, `SELECT available_count, price_override, is_blocked FROM product_stay_calendar WHERE room_id = ${ROOM} AND stay_date = '${d}'`) as Row
  const seed = (r: Partial<Row>, d = D) => insert(raw, 'product_stay_calendar', { room_id: ROOM, product_id: STAY, stay_date: d, available_count: 1, is_blocked: 0, ...r })
  const booked = (a: string, b: string, status = 'confirmed') => insert(raw, 'stay_bookings', {
    order_id: `o${a}${status}`, product_id: STAY, room_id: ROOM, seller_id: 1, check_in_date: a, check_out_date: b, nights: 1, guest_count: 2, guest_name: '손님', guest_phone: '0', room_total: 1, total_amount: 1, status,
  })

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-20T03:00:00Z') })
    raw = openLiveSchema(); DB = d1(raw)
    const s = insert(raw, 'sellers', { username: 'a', password_hash: 'x', name: 'a', email: 'a@example.test', business_name: 'a', status: 'approved', seller_type: 'store_owner' })
    STAY = insert(raw, 'products', { name: '숙소', price: 100000, category: 'stay_voucher', seller_id: s, is_active: 1 })
    ROOM = insert(raw, 'product_stay_rooms', { product_id: STAY, name: '독채', base_price_weekday: 100000, base_price_weekend: 150000, total_inventory: 2, is_active: 1 })
    tok = await sellerToken(s)
  })
  afterEach(() => { vi.useRealTimers() })

  it('가격만 바꾸면 막힘과 남은 객실은 그대로다', async () => {
    seed({ available_count: 0, is_blocked: 1 })
    expect((await put([{ date: D, price_override: 200000 }])).json.success).toBe(true)
    expect(row()).toEqual({ available_count: 0, price_override: 200000, is_blocked: 1 })
  })
  it('막거나 풀기만 하면 그날 가격은 그대로다', async () => {
    seed({ price_override: 207000 })
    await put([{ date: D, is_blocked: true }])
    expect(row()).toEqual({ available_count: 1, price_override: 207000, is_blocked: 1 })
    await put([{ date: D, is_blocked: false }])
    expect(row()).toEqual({ available_count: 1, price_override: 207000, is_blocked: 0 })
  })
  it('가격을 비우면 기본 가격으로 돌아간다(다른 값은 그대로)', async () => {
    seed({ price_override: 207000, is_blocked: 1 })
    await put([{ date: D, price_override: null }])
    expect(row()).toEqual({ available_count: 1, price_override: null, is_blocked: 1 })
  })
  it('처음 고치는 날은 전체 객실 수에서 시작한다', async () => {
    await put([{ date: D, price_override: 200000 }])
    expect(row()).toEqual({ available_count: 2, price_override: 200000, is_blocked: 0 })
  })
  it('남은 객실은 예약된 방을 뺀 수를 넘지 못한다', async () => {
    seed({ available_count: 1 }); booked('2027-03-05', '2027-03-07'); booked(D, '2027-03-07', 'cancelled')
    const r = await put([{ date: D, available_count: 2 }, { date: '2027-03-07', available_count: 2 }])
    expect(row().available_count).toBe(1) // 3/6 밤은 한 방이 나갔다
    expect(row('2027-03-07').available_count).toBe(2) // 체크아웃 날은 비어 있다
    expect(r.json.data).toEqual({ updated: 2, capped: 1 })
  })
  it('줄이는 것은 언제나 된다 · 틀린 날짜와 빈 줄은 세지 않는다', async () => {
    seed({ available_count: 2 })
    const r = await put([{ date: D, available_count: 0 }, { date: '3월 1일', available_count: 1 }, { date: '2027-03-08' }])
    expect(row().available_count).toBe(0)
    expect(r.json.data).toEqual({ updated: 1, capped: 0 })
    expect((await put([{ date: '2027-03-08' }])).status).toBe(400)
  })
})

describe('화면이 보내는 값', () => {
  it('고친 칸만 싣는다', () => {
    expect(dayPatchBody('2027-03-06', { price_override: 1 })).toEqual({ date: '2027-03-06', price_override: 1 })
    expect(dayPatchBody('2027-03-06', { price_override: null })).toEqual({ date: '2027-03-06', price_override: null })
    expect(dayPatchBody('2027-03-06', { is_blocked: false })).toEqual({ date: '2027-03-06', is_blocked: false })
    expect(dayPatchBody('2027-03-06', { available_count: 0, is_blocked: undefined })).toEqual({ date: '2027-03-06', available_count: 0 })
  })
})

describe('공휴일', () => {
  // 2027년도 월력요항(우주항공청 2026-06-29): 대체공휴일 7일, 노동절·제헌절 포함.
  it('2027년 대체공휴일 일곱 날이 모두 있다', () => {
    for (const d of ['2027-02-09', '2027-05-03', '2027-07-19', '2027-08-16', '2027-10-04', '2027-10-11', '2027-12-27']) {
      expect(isKrHoliday(d), d).toBe(true)
      expect([1, 2]).toContain(new Date(`${d}T00:00:00Z`).getUTCDay()) // 월·화
    }
    expect(isKrHoliday('2027-06-07')).toBe(false) // 현충일은 대체공휴일이 없다
  })
  it('오늘부터의 날만, 순서대로 준다', () => {
    const l = krHolidaysFrom('2027-10-04')
    expect(l[0]).toBe('2027-10-04')
    expect([...l].sort()).toEqual(l)
    expect(new Set(krHolidaysFrom('2026-01-01')).size).toBe(krHolidaysFrom('2026-01-01').length)
  })
})
