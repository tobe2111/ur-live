/**
 * 🏨 온다(ONDA) 판매처 연동 뼈대 — 2026-12-12 대표 *"온다 연결 해줄래?"*
 *
 * 지키는 것(전부 가짜 응답 — 실 키·라이브 호출 없음):
 *   ① 인증 헤더는 Bearer 없이 키 그대로 · https 주소만 · 에러 메시지에 응답 본문(개인정보) 안 섞음
 *   ② 같은 판매처 예약번호 400 → 조회로 기존 예약을 성공 처리(온다 지정 절차)
 *   ③ 재고 → 달력: 연결 요금제만 · 음수 재고 0 · 사장님이 막은 날(is_blocked)은 동기화가 풀지 않음
 *   ④ 웹훅: 키 비교 · 모르는 이벤트 무시 · 판매 중지(disabled/deleted) → 연결 끄기
 *   ⑤ 예약 보내기: 같은 예약을 두 번 불러도 온다 호출은 한 번(선점 행 UNIQUE)
 *   ⑥ 취소 정책: 아직 안 지난 첫 구간 · 다 지나면 0 · 정책 없으면 null(자동 환불 안 함)
 *   ⑦ 스위치: 행 없음·키 없음 = 꺼짐
 * ⚠️ 못 보는 것: 실제 온다 응답 형식(계약 뒤 개발 키로 맞춰 볼 것) · 결제/환불 경로 배선(아직 안 붙임 — 설계 §4)
 */
import { describe, it, expect } from 'vitest'
import type { D1Database } from '@cloudflare/workers-types'
const { DatabaseSync } = await import(/* @vite-ignore */ ('node:' + 'sqlite')) as { DatabaseSync: new (p: string) => { exec: (s: string) => void; prepare: (sql: string) => { run: (...a: never[]) => { changes: number | bigint }; get: (...a: never[]) => unknown; all: (...a: never[]) => unknown[] } } }
import { createOndaChannelClient, OndaApiError } from '@/worker/integrations/onda/client'
import {
  ondaChannelBookingNumber, stayNights, inventoriesToCalendarRows, allNightsAvailable,
  sumNightlySalePrice, ondaRefundAt, buildOndaBookingBody, saleModeSupportsOnda,
} from '@/worker/integrations/onda/mapping'
import { verifyOndaWebhookKey, parseOndaWebhook, planOndaWebhook } from '@/worker/integrations/onda/webhook'
import { upsertCalendarRows, ensureOndaTables } from '@/worker/integrations/onda/store'
import { reserveOnOndaAfterPayment } from '@/worker/integrations/onda/booking-flow'
import { isOndaChannelEnabled } from '@/worker/integrations/onda/flag'

const BASE = 'https://onda.example.test'
type Call = { url: string; init?: RequestInit }
function fakeFetch(handler: (url: string, init?: RequestInit) => { status: number; body: unknown }) {
  const calls: Call[] = []
  const f = async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const r = handler(url, init)
    return new Response(JSON.stringify(r.body), { status: r.status })
  }
  return { f, calls }
}

function makeD1() {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE product_stay_calendar (id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL, product_id INTEGER NOT NULL,
    stay_date TEXT NOT NULL, available_count INTEGER NOT NULL, price_override INTEGER, is_blocked INTEGER NOT NULL DEFAULT 0, blocked_reason TEXT,
    UNIQUE(room_id, stay_date));
    CREATE TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT);`)
  const wrap = (sql: string) => {
    let args: unknown[] = []
    const api = {
      bind: (...a: unknown[]) => { args = a; return api },
      run: async () => { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } } },
      first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    }
    return api
  }
  const D1 = {
    prepare: (s: string) => wrap(s),
    batch: async (stmts: Array<{ run: () => Promise<unknown> }>) => { const out = []; for (const s of stmts) out.push(await s.run()); return out },
  } as unknown as D1Database
  return { D1, db }
}

describe('① 클라이언트 기본', () => {
  it('Authorization 은 키 그대로(Bearer 없음) · 배열 쿼리는 반복 키', async () => {
    const { f, calls } = fakeFetch(() => ({ status: 200, body: { inventories: [] } }))
    const c = createOndaChannelClient({ baseUrl: BASE + '/', apiKey: 'test-key', fetchImpl: f })
    await c.getInventories(['11', '12'], '2027-01-01', '2027-01-03')
    const h = calls[0].init?.headers as Record<string, string>
    expect(h.Authorization).toBe('test-key')
    expect(calls[0].url).toBe(`${BASE}/inventories?rateplan_id=11&rateplan_id=12&from=2027-01-01&to=2027-01-03`)
  })
  it('http 주소·키 없음은 만들지 않는다 · 에러 메시지에 응답 본문이 안 들어간다', async () => {
    expect(() => createOndaChannelClient({ baseUrl: 'http://x.test', apiKey: 'k' })).toThrow()
    expect(() => createOndaChannelClient({ baseUrl: BASE, apiKey: '' })).toThrow()
    const { f } = fakeFetch(() => ({ status: 500, body: { guest: '홍길동 010-0000-0000' } }))
    const c = createOndaChannelClient({ baseUrl: BASE, apiKey: 'k', fetchImpl: f })
    const err = await c.getProperty('1').catch((e) => e)
    expect(err).toBeInstanceOf(OndaApiError)
    expect(String(err.message)).not.toContain('홍길동')
  })
})

describe('② 같은 판매처 예약번호 → 기존 예약 조회로 성공', () => {
  it('400 "channel booking number is exist already" 면 type=channel_booking_number 로 조회', async () => {
    const { f, calls } = fakeFetch((url, init) => {
      if (init?.method === 'POST') return { status: 400, body: { message: 'channel booking number is exist already' } }
      return { status: 200, body: { booking_number: 'B1', channel_booking_number: 'URDEAL-STAY-1-2', status: 'confirmed', total_amount: 100000 } }
    })
    const c = createOndaChannelClient({ baseUrl: BASE, apiKey: 'k', fetchImpl: f })
    const body = buildOndaBookingBody(
      { order_id: 1, stay_booking_id: 2, check_in_date: '2027-01-01', check_out_date: '2027-01-02', guest_count: 2, guest_name: '손님', guest_phone: '010', guest_email: 'a@b.test' },
      { onda_rateplan_id: '9' }, 100000)
    const b = await c.createBooking('117417', body)
    expect(b.booking_number).toBe('B1')
    expect(calls[1].url).toContain('/bookings/URDEAL-STAY-1-2?type=channel_booking_number')
  })
  it('다른 400 은 그대로 실패', async () => {
    const { f } = fakeFetch(() => ({ status: 400, body: { message: 'invalid rateplan' } }))
    const c = createOndaChannelClient({ baseUrl: BASE, apiKey: 'k', fetchImpl: f })
    await expect(c.createBooking('1', {} as never)).rejects.toBeInstanceOf(OndaApiError)
  })
})

describe('③ 재고 → 달력', () => {
  const link = { room_id: 7, product_id: 70, onda_rateplan_id: '9' }
  it('연결 요금제만 · 음수 재고는 0 · usePrice=false 면 가격 안 건드림', () => {
    const rows = inventoriesToCalendarRows(link, [
      { rateplan_id: '9', date: '2027-01-01', vacancy: 3, sale_price: 90000 },
      { rateplan_id: '9', date: '2027-01-02', vacancy: -1, sale_price: 90000 },
      { rateplan_id: '8', date: '2027-01-01', vacancy: 5, sale_price: 1 },
      { rateplan_id: '9', date: 'bad', vacancy: 5, sale_price: 1 },
    ], { usePrice: false })
    expect(rows).toEqual([
      { room_id: 7, product_id: 70, stay_date: '2027-01-01', available_count: 3, price_override: null },
      { room_id: 7, product_id: 70, stay_date: '2027-01-02', available_count: 0, price_override: null },
    ])
  })
  it('사장님이 막은 날은 재고가 와도 계속 막혀 있다 · 가격 null 은 기존 가격 유지', async () => {
    const { D1, db } = makeD1()
    db.exec(`INSERT INTO product_stay_calendar (room_id, product_id, stay_date, available_count, price_override, is_blocked) VALUES (7,70,'2027-01-01',0,120000,1)`)
    await upsertCalendarRows(D1, [
      { room_id: 7, product_id: 70, stay_date: '2027-01-01', available_count: 4, price_override: null },
      { room_id: 7, product_id: 70, stay_date: '2027-01-02', available_count: 2, price_override: 80000 },
    ])
    const all = db.prepare('SELECT stay_date, available_count, price_override, is_blocked FROM product_stay_calendar ORDER BY stay_date').all()
    expect(all).toEqual([
      { stay_date: '2027-01-01', available_count: 4, price_override: 120000, is_blocked: 1 },
      { stay_date: '2027-01-02', available_count: 2, price_override: 80000, is_blocked: 0 },
    ])
  })
  it('투숙일 · 전 날짜 재고 확인 · 요금 합계(하루라도 빠지면 null)', () => {
    expect(stayNights('2027-01-30', '2027-02-02')).toEqual(['2027-01-30', '2027-01-31', '2027-02-01'])
    expect(stayNights('2027-01-02', '2027-01-02')).toEqual([])
    const n = ['2027-01-01', '2027-01-02']
    expect(allNightsAvailable([{ date: '2027-01-01', vacancy: 1 }, { date: '2027-01-02', vacancy: 0 }], n)).toBe(false)
    expect(sumNightlySalePrice([{ date: '2027-01-01', sale_price: 50000 }, { date: '2027-01-02', sale_price: 60000 }], n)).toBe(110000)
    expect(sumNightlySalePrice([{ date: '2027-01-01', sale_price: 50000 }], n)).toBeNull()
  })
  it('먼저 판매(날짜 없는 이용권)는 온다로 보낼 수 없다', () => {
    expect(saleModeSupportsOnda('date')).toBe(true)
    expect(saleModeSupportsOnda('voucher')).toBe(false)
    expect(saleModeSupportsOnda('both')).toBe(false)
    expect(() => buildOndaBookingBody(
      { order_id: 1, stay_booking_id: 2, check_in_date: '', check_out_date: '', guest_count: 1, guest_name: 'a', guest_phone: '1', guest_email: 'a@b.test' },
      { onda_rateplan_id: '9' }, 1)).toThrow()
    expect(() => buildOndaBookingBody(
      { order_id: 1, stay_booking_id: 2, check_in_date: '2027-01-01', check_out_date: '2027-01-02', guest_count: 1, guest_name: 'a', guest_phone: '1', guest_email: null },
      { onda_rateplan_id: '9' }, 1)).toThrow() // 가짜 이메일을 만들지 않는다
  })
})

describe('④ 웹훅', () => {
  it('키 비교 — 같아야만 통과, 빈 값은 거부', () => {
    expect(verifyOndaWebhookKey('abc', 'abc')).toBe(true)
    expect(verifyOndaWebhookKey('abd', 'abc')).toBe(false)
    expect(verifyOndaWebhookKey('abc', 'abcd')).toBe(false)
    expect(verifyOndaWebhookKey('', '')).toBe(false)
    expect(verifyOndaWebhookKey('abc', undefined)).toBe(false)
  })
  const links = [{ room_id: 7, product_id: 70, onda_property_id: '100', onda_roomtype_id: '200', onda_rateplan_id: '9', is_active: 1 }]
  it('재고 변경 → 연결 객실 달력만', () => {
    const ev = parseOndaWebhook({ event_type: 'inventory_updated', timestamp: 't', event_details: [
      { property_id: 100, roomtype_id: 200, rateplan_id: 9, date: '2027-01-01', vacancy: 2, basic_price: 1, sale_price: 1 },
      { property_id: 101, roomtype_id: 201, rateplan_id: 10, date: '2027-01-01', vacancy: 2, basic_price: 1, sale_price: 1 },
    ] })
    expect(ev).not.toBeNull()
    const acts = planOndaWebhook(ev!, links, { usePrice: false })
    expect(acts).toEqual([{ kind: 'calendar_upsert', row: { room_id: 7, product_id: 70, stay_date: '2027-01-01', available_count: 2, price_override: null } }])
  })
  it('판매 중지 → 연결 끄기 · 다시 판매 → 켜기 · 모르는 이벤트·깨진 값은 무시', () => {
    const off = parseOndaWebhook({ event_type: 'status_updated', timestamp: 't', event_detail: { target: 'roomtype', property_id: 100, roomtype_id: 200, status: 'disabled' } })
    expect(planOndaWebhook(off!, links, { usePrice: false })).toEqual([{ kind: 'link_active', room_id: 7, active: false, reason: 'onda:roomtype:disabled' }])
    const on = parseOndaWebhook({ event_type: 'status_updated', timestamp: 't', event_detail: { target: 'property', property_id: '100', status: 'enabled' } })
    expect(planOndaWebhook(on!, links, { usePrice: false })[0]).toMatchObject({ active: true })
    expect(parseOndaWebhook({ event_type: 'booking_hacked' })).toBeNull()
    expect(parseOndaWebhook({ event_type: 'inventory_updated', event_details: [{ property_id: 1, roomtype_id: 2, rateplan_id: 3, date: '2027-1-1', vacancy: 1 }] })).toBeNull()
    expect(parseOndaWebhook(null)).toBeNull()
  })
})

describe('⑤ 예약 보내기 — 두 번 불러도 온다 호출은 한 번', () => {
  it('선점 행(UNIQUE) 덕분에 두 번째 호출은 온다를 부르지 않는다', async () => {
    const { D1 } = makeD1()
    await ensureOndaTables(D1)
    await D1.prepare(`INSERT INTO onda_room_links (room_id, product_id, onda_property_id, onda_roomtype_id, onda_rateplan_id) VALUES (7,70,'117417','200','9')`).run()
    const { f, calls } = fakeFetch((url, init) => {
      if (url.includes('/checkavail')) return { status: 200, body: { availability: true, dates: [{ date: '2027-01-01', vacancy: 1 }] } }
      if (url.includes('/inventories')) return { status: 200, body: { inventories: [{ rateplan_id: '9', date: '2027-01-01', vacancy: 1, basic_price: 90000, sale_price: 80000 }] } }
      if (init?.method === 'POST') return { status: 200, body: { booking_number: 'OB-1', channel_booking_number: 'URDEAL-STAY-5-6', status: 'confirmed', total_amount: 80000 } }
      return { status: 404, body: {} }
    })
    const c = createOndaChannelClient({ baseUrl: BASE, apiKey: 'k', fetchImpl: f })
    const booking = { room_id: 7, order_id: 5, stay_booking_id: 6, check_in_date: '2027-01-01', check_out_date: '2027-01-02', guest_count: 2, guest_name: '손님', guest_phone: '010', guest_email: 'a@b.test' }
    const r1 = await reserveOnOndaAfterPayment(D1, c, booking)
    expect(r1).toEqual({ ok: true, onda_booking_number: 'OB-1', onda_total_amount: 80000 })
    const posts1 = calls.filter((x) => x.init?.method === 'POST').length
    const r2 = await reserveOnOndaAfterPayment(D1, c, booking)
    expect(r2).toEqual({ ok: true, skipped: 'already_requested' })
    expect(calls.filter((x) => x.init?.method === 'POST').length).toBe(posts1)
    const sent = JSON.parse(String(calls.find((x) => x.init?.method === 'POST')!.init!.body))
    expect(sent.rateplans[0].amount).toBe(80000)          // 온다 요금 기준 금액
    expect(sent.channel_booking_number).toBe(ondaChannelBookingNumber(5, 6))
  })
  it('연결 안 된 객실은 건너뛴다 · 다 팔렸으면 sold_out(기존 초과예약 환불 길로)', async () => {
    const { D1 } = makeD1()
    await ensureOndaTables(D1)
    const { f } = fakeFetch(() => ({ status: 200, body: { availability: false, dates: [] } }))
    const c = createOndaChannelClient({ baseUrl: BASE, apiKey: 'k', fetchImpl: f })
    const b = { room_id: 8, order_id: 1, stay_booking_id: 1, check_in_date: '2027-01-01', check_out_date: '2027-01-02', guest_count: 1, guest_name: 'a', guest_phone: '1', guest_email: 'a@b.test' }
    expect(await reserveOnOndaAfterPayment(D1, c, b)).toEqual({ ok: true, skipped: 'not_linked' })
    await D1.prepare(`INSERT INTO onda_room_links (room_id, product_id, onda_property_id, onda_roomtype_id, onda_rateplan_id) VALUES (8,80,'1','2','3')`).run()
    expect(await reserveOnOndaAfterPayment(D1, c, b)).toEqual({ ok: false, reason: 'sold_out' })
  })
})

describe('⑥ 취소 정책', () => {
  const policy = [
    { until: '2027-01-10T00:00:00+09:00', percent: 0, refund_amount: 0, charge_amount: 100000 },
    { until: '2027-01-05T00:00:00+09:00', percent: 100, refund_amount: 100000, charge_amount: 0 },
    { until: '2027-01-08T00:00:00+09:00', percent: 50, refund_amount: 50000, charge_amount: 50000 },
  ]
  it('아직 안 지난 첫 구간 · 다 지나면 0 · 정책 없으면 null', () => {
    expect(ondaRefundAt(policy, new Date('2027-01-03T00:00:00+09:00'))?.refund).toBe(100000)
    expect(ondaRefundAt(policy, new Date('2027-01-06T00:00:00+09:00'))?.refund).toBe(50000)
    expect(ondaRefundAt(policy, new Date('2027-01-11T00:00:00+09:00'))?.refund).toBe(0)
    expect(ondaRefundAt([], new Date())).toBeNull()
  })
})

describe('⑦ 스위치 — 기본 꺼짐', () => {
  const env = { ONDA_CHANNEL_BASE_URL: BASE, ONDA_CHANNEL_API_KEY: 'k', ONDA_WEBHOOK_AUTH_KEY: 'w' }
  it('행 없음 = 꺼짐 · 키 하나라도 없으면 꺼짐 · true 일 때만 켜짐', async () => {
    const { D1, db } = makeD1()
    expect(await isOndaChannelEnabled(D1, env)).toBe(false)
    db.exec(`INSERT INTO platform_settings (key, value) VALUES ('onda_channel_enabled', 'true')`)
    expect(await isOndaChannelEnabled(D1, { ...env, ONDA_CHANNEL_API_KEY: '' })).toBe(false)
    expect(await isOndaChannelEnabled(D1, env)).toBe(true)
  })
})
