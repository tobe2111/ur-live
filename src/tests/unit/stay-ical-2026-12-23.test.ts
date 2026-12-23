/**
 * 🔗 숙소 달력 연결: 다른 예약 앱(iCal)과 주고받기 (2026-12-23 대표 "응 순서대로 모두 진행해줘").
 *
 * 지키는 것
 *  1. .ics 읽기: 체크아웃 날은 비어 있고, UTC 시각은 한국 날짜로, 취소 일정은 빼고, 끊긴 파일은 읽지 않는다.
 *  2. 다른 앱에서 찬 밤은 검색·가용 조회·단건·여러 객실 예약에서 막히고, 카드 승인 **전에** 멈춘다.
 *  3. 못 읽으면 전에 읽은 막힘을 그대로 둔다. 다시 읽어 풀린 날은 풀린다. 사장님이 손으로 막은 날은 안 건드린다.
 *  4. 내보내기에는 우리 쪽에서 막힌 날만. 다른 앱에서 온 막힘은 되비추지 않고, 손님 정보도 없다.
 *  5. 주소는 https 공개 도메인만. 넘어간 주소도 같은 검사를 받는다. 남의 숙소에는 연결할 수 없다.
 * 못 막는 것: 진짜 에어비앤비가 우리 링크를 언제 다시 읽는지(보통 몇 시간) · 실제 카드사.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { Hono } from 'hono'
import { d1, openLiveSchema, insert, q, q1, userToken, sellerToken, makeCtx, SECRET, type Raw } from '../helpers/live-d1'
import { sellerStaysRoutes } from '@/features/seller/api/seller-stays.routes'
import { staysPublicRoutes } from '@/features/group-buy/api/stays-public.routes'
import { stayIcalExportRoutes } from '@/features/group-buy/api/stay-ical-export.routes'
import { AUX_TABLE_REPAIRS } from '@/worker/routes/repair-schema/aux-tables'
import { buildIcal, parseIcalNights } from '@/shared/ical'
import { checkIcalUrl, runStayIcalSync, STAY_ICAL_ALERT_FAILS, STAY_ICAL_TABLES } from '@/worker/utils/stay-ical'
import { agencyScopeDecision } from '@/worker/utils/agency-product-scope'

const cal = (...ev: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...ev.map((e) => `BEGIN:VEVENT\n${e}\nEND:VEVENT`), 'END:VCALENDAR', ''].join('\n')
const stayEv = (a: string, b: string, extra = '') => `UID:x${a}\nDTSTART;VALUE=DATE:${a}\nDTEND;VALUE=DATE:${b}\nSUMMARY:Reserved${extra}`
const nights = (t: string) => { const r = parseIcalNights(t, '2027-01-01', '2028-01-01'); return r.ok ? r.nights : r.error }

describe('.ics 읽기·쓰기', () => {
  it('체크아웃 날은 비어 있다 · 겹친 밤은 한 번만', () => {
    expect(nights(cal(stayEv('20270301', '20270303'), stayEv('20270302', '20270304')))).toEqual(['2027-03-01', '2027-03-02', '2027-03-03'])
  })
  it('시각이 있는 일정: UTC 는 한국 날짜로, 현지 시각은 그 날짜로', () => {
    expect(nights(cal('DTSTART:20270301T160000Z\nDTEND:20270303T020000Z'))).toEqual(['2027-03-02']) // 3/2 01시 → 3/3 11시(KST)
    expect(nights(cal('DTSTART;TZID=Asia/Seoul:20270301T150000\nDTEND;TZID=Asia/Seoul:20270302T110000'))).toEqual(['2027-03-01'])
    expect(nights(cal('DTSTART;X-A="a:b;c":20270305'))).toEqual(['2027-03-05']) // 끝이 없으면 하룻밤
    expect(nights(cal('DTSTART;VALUE=DATE:20270305\nDURATION:P2D'))).toEqual(['2027-03-05', '2027-03-06'])
  })
  it('취소 일정은 빼고, 알림 묶음의 값에 속지 않고, 접힌 줄을 편다', () => {
    expect(nights(cal(stayEv('20270301', '20270302', '\nSTATUS:CANCELLED')))).toEqual([])
    expect(nights(cal('DTSTART;VALUE=DATE:20270301\nBEGIN:VALARM\nDTEND;VALUE=DATE:20270320\nEND:VALARM\nDTEND;VALUE=DATE:202703\n 02'))).toEqual(['2027-03-01'])
  })
  it('달력이 아니거나 끊긴 파일은 읽지 않는다(빈 달력으로 치지 않는다)', () => {
    for (const bad of ['<html>login</html>', '', cal(stayEv('20270301', '20270302')).replace('END:VCALENDAR', '')]) expect(nights(bad)).toBe('NOT_CALENDAR')
    expect(nights(cal())).toEqual([]) // 진짜 빈 달력은 빈 달력이다
  })
  it('쓴 것을 다시 읽으면 같다', () => {
    const src = ['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-05']
    const t = buildIcal({ nights: src, uid: 'room1', stamp: new Date('2027-01-01T00:00:00Z') })
    expect(nights(t)).toEqual(src)
    expect(t.match(/BEGIN:VEVENT/g)).toHaveLength(2)
  })
})

describe('연결 주소 검사', () => {
  it('https 공개 도메인만', () => {
    for (const bad of ['', 'http://airbnb.com/a.ics', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://2130706433/', 'https://localhost/a', 'https://printer.local/a', 'https://u:p@a.com/x', 'https://a.com:8443/x', 'https://urdeal.kr/api/stay-ical/x.ics', 'https://live.ur-team.com./x', 'file:///etc/passwd']) expect(checkIcalUrl(bad).ok, bad).toBe(false)
    expect(checkIcalUrl('webcal://www.airbnb.co.kr/calendar/ical/1.ics?s=2')).toEqual({ ok: true, url: 'https://www.airbnb.co.kr/calendar/ical/1.ics?s=2' })
  })
})

describe('예약까지', () => {
  let raw: Raw, DB: D1Database, SELLER: number, STAY: number, ROOM: number, sTok: string, oTok: string, uTok: string
  let ics: (url: string) => Response
  let toss: string[]
  let asked: string[]
  const realFetch = globalThis.fetch
  const app = new Hono()
  app.route('/api/seller', sellerStaysRoutes)
  app.route('/api/group-buy', staysPublicRoutes)
  app.route('/api/stay-ical', stayIcalExportRoutes)
  const env = () => ({ DB, JWT_SECRET: SECRET, ENVIRONMENT: 'development', TOSS_SECRET_KEY: 'test_sk_x' })

  async function raws(method: string, path: string, token: string | null, body?: unknown) {
    const { ctx, drain } = makeCtx()
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', 'User-Agent': 'Mozilla/5.0 t' }
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await app.request(`https://urdeal.kr${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env(), ctx)
    await drain()
    return res
  }
  const call = async (method: string, path: string, token: string | null, body?: unknown) => {
    const r = await raws(method, path, token, body)
    return { status: r.status, json: await r.json() as { success: boolean; code?: string; error?: string; data?: any } }
  }
  const URL1 = 'https://www.airbnb.co.kr/calendar/ical/1.ics?s=secret'
  const link = (url = URL1, tok = sTok) => call('POST', `/api/seller/stays/${STAY}/ical`, tok, { room_id: ROOM, label: '에어비앤비', url })
  const book = (a = '2027-03-01', b = '2027-03-02') => call('POST', '/api/group-buy/stays/bookings/create', uTok, { product_id: STAY, room_id: ROOM, check_in_date: a, check_out_date: b, guest_name: '손님', guest_phone: '010-0000-0000' })
  const confirm = (b: { json: { data?: any } }, key = 'pk1') => call('POST', '/api/group-buy/stays/bookings/confirm', uTok, { paymentKey: key, orderId: b.json.data.order_id, amount: b.json.data.total_amount })
  const search = async (a: string, b: string) => ((await call('GET', `/api/group-buy/stays/search?check_in=${a}&check_out=${b}`, null)).json.data as unknown[]).length
  const age = (min: number) => raw.exec(`UPDATE stay_ical_feeds SET last_checked_at = datetime('now', '-${min} minutes')`)

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-20T03:00:00Z') })
    raw = openLiveSchema(); DB = d1(raw)
    const USER = insert(raw, 'users', { name: '손님', email: 'g@example.test' })
    const mk = (u: string) => insert(raw, 'sellers', { username: u, password_hash: 'x', name: u, email: `${u}@example.test`, business_name: u, status: 'approved', seller_type: 'store_owner' })
    SELLER = mk('a'); const OTHER = mk('b')
    STAY = insert(raw, 'products', { name: '숙소', price: 100000, category: 'stay_voucher', seller_id: SELLER, is_active: 1, created_at: '2026-12-01 00:00:00' })
    insert(raw, 'product_stay_info', { product_id: STAY })
    ROOM = insert(raw, 'product_stay_rooms', { product_id: STAY, name: '독채', base_guests: 2, max_guests: 4, extra_guest_fee: 0, base_price_weekday: 100000, base_price_weekend: 100000, total_inventory: 1, is_active: 1 })
    sTok = await sellerToken(SELLER); oTok = await sellerToken(OTHER); uTok = await userToken(USER)
    toss = []; asked = []
    ics = () => new Response(cal(stayEv('20270301', '20270303')))
    vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined, delete: async () => false } })
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      asked.push(url)
      if (url.includes('api.tosspayments.com')) {
        toss.push(url)
        const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>
        return new Response(JSON.stringify({ paymentKey: body.paymentKey, orderId: body.orderId, status: 'DONE', totalAmount: body.amount, method: '카드' }), { status: 200 })
      }
      if (/airbnb|redirect|yanolja/.test(url)) return ics(url)
      return new Response('{}')
    }) as typeof fetch
  })
  afterEach(() => { globalThis.fetch = realFetch; vi.useRealTimers(); vi.unstubAllGlobals() })

  it('연결하면 다른 앱에서 찬 밤이 모든 길에서 막힌다. 체크아웃 날은 팔린다', async () => {
    expect(await search('2027-03-01', '2027-03-02')).toBe(1)
    expect((await link()).json.data).toEqual({ nights: 2 })
    expect(await search('2027-03-01', '2027-03-02')).toBe(0)
    expect(await search('2027-03-03', '2027-03-04')).toBe(1)
    const av = await call('GET', `/api/group-buy/stays/${STAY}/availability?check_in=2027-03-02&check_out=2027-03-04`, null)
    const rooms = (av.json.data.rooms ?? av.json.data) as Array<{ available: boolean }>
    expect(rooms[0].available).toBe(false)
    expect((await book()).status).toBe(400)
    const multi = await call('POST', '/api/group-buy/stays/bookings/create-multi', uTok, { product_id: STAY, guest_name: 'a', guest_phone: '1', items: [{ room_id: ROOM, check_in_date: '2027-03-01', check_out_date: '2027-03-02' }] })
    expect([multi.status, multi.json.error]).toEqual([400, expect.stringContaining('매진')])
    expect((await book('2027-03-03', '2027-03-04')).status).toBe(200)
    expect(q(raw, 'SELECT * FROM product_stay_calendar')).toHaveLength(0) // 우리 달력에는 섞이지 않는다
  })

  it('방이 둘이면 하나만 줄어든다', async () => {
    raw.exec(`UPDATE product_stay_rooms SET total_inventory = 2`)
    await link()
    expect(await search('2027-03-01', '2027-03-02')).toBe(1)
    const a = await book(), b = await book()
    expect((await confirm(a, 'k1')).status).toBe(200)
    const second = await confirm(b, 'k2')
    expect([second.status, second.json.code]).toEqual([409, 'STAY_DATE_CLOSED'])
    expect(toss).toHaveLength(1)
  })

  it('예약을 만든 뒤 다른 앱에서 먼저 팔리면 카드 승인 전에 멈춘다', async () => {
    ics = () => new Response(cal())
    await link()
    const b = await book()
    expect(b.status).toBe(200)
    ics = () => new Response(cal(stayEv('20270301', '20270302')))
    age(3)
    const r = await confirm(b)
    expect([r.status, r.json.code]).toEqual([409, 'STAY_DATE_CLOSED'])
    expect(toss).toHaveLength(0)
  })

  it('승인까지 갔던 재시도는 앞에서 멈추지 않고 자동 환불 길로 간다', async () => {
    const b = await book()
    raw.exec(`CREATE TABLE IF NOT EXISTS payment_key_claims (payment_key TEXT PRIMARY KEY, scope TEXT NOT NULL, ref TEXT NOT NULL, created_at TEXT)`)
    insert(raw, 'payment_key_claims', { payment_key: 'pk1', scope: 'stay', ref: `STAY-${b.json.data.order_id}` })
    await link()
    await confirm(b)
    expect(toss.map((u) => u.split('/').pop())).toEqual(['confirm', 'cancel'])
    expect(q1<{ status: string }>(raw, `SELECT status FROM orders WHERE id = ${b.json.data.order_id}`)!.status).toBe('REFUNDED')
  })

  it('못 읽으면 막힘을 그대로 둔다. 다시 읽혀 풀리면 풀린다. 손으로 막은 날은 남는다', async () => {
    await link()
    insert(raw, 'product_stay_calendar', { room_id: ROOM, product_id: STAY, stay_date: '2027-03-10', available_count: 1, is_blocked: 1 })
    for (const bad of [() => new Response('no', { status: 500 }), () => new Response('<html>'), () => { throw new Error('net') }]) {
      ics = bad; age(20)
      expect(await runStayIcalSync(DB)).toEqual({ checked: 1, failed: 1 })
      expect(await search('2027-03-01', '2027-03-02')).toBe(0)
    }
    const shown = (await call('GET', `/api/seller/stays/${STAY}/ical`, sTok)).json.data
    expect(shown.rooms[0].feeds[0].error).toBeTruthy()
    ics = () => new Response(cal()); age(20)
    expect(await runStayIcalSync(DB)).toEqual({ checked: 1, failed: 0 })
    expect(await search('2027-03-01', '2027-03-02')).toBe(1)
    expect(await search('2027-03-10', '2027-03-11')).toBe(0)
    expect(await runStayIcalSync(DB)).toEqual({ checked: 0, failed: 0 }) // 방금 읽었으면 다시 안 읽는다
  })

  it('오래 못 읽으면 사장님에게 한 번만 알린다', async () => {
    await link()
    ics = () => new Response('no', { status: 404 })
    raw.exec(`UPDATE stay_ical_feeds SET fail_count = ${STAY_ICAL_ALERT_FAILS - 1}`)
    age(20); await runStayIcalSync(DB); age(20); await runStayIcalSync(DB)
    expect(q(raw, `SELECT * FROM dashboard_notifications WHERE type = 'stay_ical_failed'`)).toHaveLength(1)
  })

  it('내보내기: 우리 쪽에서 막힌 날만, 되비추지 않고, 손님 정보 없이', async () => {
    await link()
    const b = await book('2027-03-05', '2027-03-07')
    expect((await confirm(b)).status).toBe(200)
    insert(raw, 'product_stay_calendar', { room_id: ROOM, product_id: STAY, stay_date: '2027-03-20', available_count: 1, is_blocked: 1 })
    const view = (await call('GET', `/api/seller/stays/${STAY}/ical`, sTok)).json.data
    const res = await raws('GET', new URL(view.rooms[0].export_url).pathname, null)
    const text = await res.text()
    expect([res.status, res.headers.get('content-type'), res.headers.get('cache-control')]).toEqual([200, 'text/calendar; charset=utf-8', 'no-store'])
    expect(nights(text)).toEqual(['2027-03-05', '2027-03-06', '2027-03-20'])
    expect(text).not.toMatch(/손님|010|숙소/)
    expect(view.blocks.map((x: any) => x.stay_date)).toEqual(['2027-03-01', '2027-03-02'])
    expect(JSON.stringify(view)).not.toContain('secret') // 연결 주소는 다시 보여 주지 않는다
    expect((await raws('GET', '/api/stay-ical/' + '0'.repeat(40) + '.ics', null)).status).toBe(404)
  })

  it('넘어간 주소도 검사하고, 남의 숙소·겹친 연결은 거절하고, 끊으면 풀린다', async () => {
    ics = (u) => u.includes('redirect') ? new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/latest' } }) : new Response(cal(stayEv('20270301', '20270302')))
    expect((await link('https://redirect.example.com/a.ics')).status).toBe(400)
    expect(asked).toEqual(['https://redirect.example.com/a.ics']) // 내부 주소로는 요청조차 나가지 않는다
    ics = () => new Response('<html>')
    expect((await link()).status).toBe(400)
    expect(q(raw, 'SELECT * FROM stay_ical_feeds')).toHaveLength(0) // 못 읽은 링크는 저장하지 않는다
    ics = () => new Response(cal(stayEv('20270301', '20270302')))
    expect((await link(URL1, oTok)).status).toBe(404)
    expect((await link()).status).toBe(200)
    expect((await link()).status).toBe(400)
    const id = q1<{ id: number }>(raw, 'SELECT id FROM stay_ical_feeds')!.id
    expect((await call('DELETE', `/api/seller/stays/${STAY}/ical/${id}`, oTok)).status).toBe(404)
    const theirs = insert(raw, 'products', { name: 'b', price: 1, category: 'stay_voucher', seller_id: SELLER + 1, is_active: 1, created_at: '2026-12-01 00:00:00' })
    expect((await call('DELETE', `/api/seller/stays/${theirs}/ical/${id}`, oTok)).status).toBe(404) // 자기 숙소 주소에 남의 연결 번호
    expect((await call('DELETE', `/api/seller/stays/${STAY}/ical/${id}`, sTok)).status).toBe(200)
    expect(await search('2027-03-01', '2027-03-02')).toBe(1)
  })

  it('표 정의가 두 벌에서 같다 · 에이전시는 자기 숙소만', () => {
    for (const t of STAY_ICAL_TABLES) expect(AUX_TABLE_REPAIRS.find((x) => x.name === t.name)?.sql.replace(/\s+/g, ' ')).toBe(t.sql.replace(/\s+/g, ' '))
    expect(agencyScopeDecision('DELETE', '/api/seller/stays/12/ical/3')).toEqual({ allow: true, productId: 12 })
    expect(agencyScopeDecision('DELETE', '/api/seller/stays/12/ical')).toEqual({ allow: false })
  })
})
