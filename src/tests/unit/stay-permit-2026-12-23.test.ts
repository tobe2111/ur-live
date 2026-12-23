/**
 * 🏨 숙소 영업신고 확인 + 예시 숙박권 내리기 (2026-12-23 대표 "응 순서대로 모두 진행해줘").
 *
 * 지키는 것
 *  1. 확인 전 새 숙소는 목록 SQL·상세·검색에서 빠지고 예약도 403 이다. 확인하면 전부 열린다.
 *  2. 규칙 전부터 팔던 입점 숙소는 그대로 팔린다. 반려하면 멈춘다.
 *  3. 서류 없이 확인할 수 없고, 남의 숙소에는 서류를 못 낸다. 서류 정보는 손님 응답에 안 실린다.
 *  4. 예시 숙박권만 내리고 무엇을 내렸는지 남긴다. 입점 숙소·다른 예시 이용권은 그대로다.
 * 못 막는 것: 서류가 진짜인지(사람이 본다) · 실제 카드사 응답.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Hono } from 'hono'
import { d1, openLiveSchema, insert, q, q1, userToken, sellerToken, makeCtx, SECRET, type Raw } from '../helpers/live-d1'
import { sellerStaysRoutes } from '@/features/seller/api/seller-stays.routes'
import { staysPublicRoutes } from '@/features/group-buy/api/stays-public.routes'
import { adminStayPermitRoutes } from '@/features/admin/api/admin-stays/stay-permits'
import { approvedSellerProductSql } from '@/shared/db/consumer-visible-product'
import { stayPermitOk, stayPermitOkSql, STAY_PERMIT_GATE_SINCE, STAY_PERMIT_KEY, isStayPermitUrl } from '@/shared/stay-permit'
import { hideDemoStays } from '@/worker/utils/hide-demo-stays'
import { checkFcfsPurchasable } from '@/worker/utils/fcfs-gate'
import { agencyScopeDecision } from '@/worker/utils/agency-product-scope'

const OLD = '2026-12-18 09:13:45'
const NEW = '2026-12-24 01:00:00'
let raw: Raw, DB: D1Database, SELLER: number, OTHER: number, USER: number
let sTok: string, oTok: string, uTok: string

const app = new Hono()
app.route('/api/seller', sellerStaysRoutes)
app.route('/api/group-buy', staysPublicRoutes)
app.route('/api/admin', adminStayPermitRoutes) // 인증은 실제 배선에서 adminApp 이 한다

async function call(method: string, path: string, token: string | null, body?: unknown) {
  const { ctx, drain } = makeCtx()
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', 'User-Agent': 'Mozilla/5.0 t' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, { DB, JWT_SECRET: SECRET, ENVIRONMENT: 'development' }, ctx)
  await drain()
  return { status: res.status, json: await res.json() as { success: boolean; code?: string; data?: any } }
}
function stay(o: { seller: number | null; created: string; slug?: string; category?: string }) {
  const id = insert(raw, 'products', { name: '숙소', price: 100000, category: o.category ?? 'stay_voucher', seller_id: o.seller, is_active: 1, created_at: o.created, slug: o.slug ?? null })
  let room = 0
  if ((o.category ?? 'stay_voucher') === 'stay_voucher') {
    insert(raw, 'product_stay_info', { product_id: id })
    room = insert(raw, 'product_stay_rooms', { product_id: id, name: '독채', base_guests: 2, max_guests: 4, extra_guest_fee: 0, base_price_weekday: 100000, base_price_weekend: 100000, total_inventory: 1, is_active: 1 })
  }
  return { id, room }
}
const listed = (id: number) => !!q1(raw, `SELECT p.id FROM products p WHERE p.id = ${id} AND ${approvedSellerProductSql('p')}`)
const book = (s: { id: number; room: number }) => call('POST', '/api/group-buy/stays/bookings/create', uTok, { product_id: s.id, room_id: s.room, check_in_date: '2027-03-02', check_out_date: '2027-03-03', guest_name: '손님', guest_phone: '010-0000-0000' })
const DOC = { kind: 'lodging', permit_no: '제2026-12호', url: '/api/media/certs/a.webp' }

// 상세는 CDN 캐시를 거친다. 시험에는 늘 빈 캐시를 준다(캐시가 판정을 가리지 않게).
vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined, delete: async () => false } })

beforeEach(async () => {
  raw = openLiveSchema(); DB = d1(raw)
  USER = insert(raw, 'users', { name: '손님', email: 'g@example.test' })
  const mk = (u: string) => insert(raw, 'sellers', { username: u, password_hash: 'x', name: u, email: `${u}@example.test`, business_name: u, status: 'approved', seller_type: 'store_owner' })
  SELLER = mk('a'); OTHER = mk('b')
  sTok = await sellerToken(SELLER); oTok = await sellerToken(OTHER); uTok = await userToken(USER)
})

describe('영업신고 확인 문', () => {
  it('새 숙소: 확인 전엔 안 보이고 못 산다 → 서류 → 확인 → 열린다', async () => {
    const s = stay({ seller: SELLER, created: NEW })
    expect(listed(s.id)).toBe(false)
    expect((await call('GET', `/api/group-buy/stays/${s.id}`, null)).status).toBe(404)
    expect((await call('GET', '/api/group-buy/stays/search', null)).json.data).toHaveLength(0)
    const blocked = await book(s)
    expect([blocked.status, blocked.json.code]).toEqual([403, 'STAY_PERMIT_REQUIRED'])
    const multi = await call('POST', '/api/group-buy/stays/bookings/create-multi', uTok, { product_id: s.id, guest_name: 'a', guest_phone: '1', items: [{ room_id: s.room, check_in_date: '2027-03-02', check_out_date: '2027-03-03' }] })
    expect(multi.status).toBe(403)
    expect((await checkFcfsPurchasable(DB, s.id, USER)).ok).toBe(false)

    expect((await call('PATCH', `/api/admin/stays/${s.id}/permit`, null, { action: 'verify' })).status).toBe(400) // 서류 없음
    expect((await call('POST', `/api/seller/stays/${s.id}/permit`, oTok, DOC)).status).toBe(404) // 남의 숙소
    expect((await call('POST', `/api/seller/stays/${s.id}/permit`, sTok, { ...DOC, url: 'https://evil.test/a.png' })).status).toBe(400)
    expect((await call('POST', `/api/seller/stays/${s.id}/permit`, sTok, DOC)).json.data.status).toBe('pending')
    expect(listed(s.id)).toBe(false)
    expect((await call('GET', '/api/admin/stays/permits', null)).json.data[0]).toMatchObject({ id: s.id, status: 'pending', on_sale: false })

    expect((await call('PATCH', `/api/admin/stays/${s.id}/permit`, null, { action: 'verify' })).status).toBe(200)
    expect(listed(s.id)).toBe(true)
    const detail = await call('GET', `/api/group-buy/stays/${s.id}`, null)
    expect(detail.status).toBe(200)
    expect(JSON.stringify(detail.json)).not.toContain('stay_permit')
    expect(JSON.stringify(detail.json)).not.toContain('certs/a.webp')
    expect((await book(s)).status).toBe(200)
  })

  it('규칙 전부터 팔던 숙소는 그대로, 반려하면 멈춘다', async () => {
    const s = stay({ seller: SELLER, created: OLD })
    expect(listed(s.id)).toBe(true)
    expect((await book(s)).status).toBe(200)
    expect((await call('PATCH', `/api/admin/stays/${s.id}/permit`, null, { action: 'reject' })).status).toBe(400) // 이유 필수
    expect((await call('PATCH', `/api/admin/stays/${s.id}/permit`, null, { action: 'reject', reason: '서류 확인 불가' })).status).toBe(200)
    expect(listed(s.id)).toBe(false)
    expect((await book(s)).status).toBe(403)
  })

  it('결제 직전에도 다시 본다: 예약을 만든 뒤 반려되면 카드 승인 전에 막는다', async () => {
    const s = stay({ seller: SELLER, created: OLD })
    const b = await book(s)
    await call('PATCH', `/api/admin/stays/${s.id}/permit`, null, { action: 'reject', reason: 'x' })
    const r = await call('POST', '/api/group-buy/stays/bookings/confirm', uTok, { paymentKey: 'pk', orderId: b.json.data.order_id, amount: b.json.data.total_amount })
    expect([r.status, r.json.code]).toEqual([403, 'STAY_PERMIT_REQUIRED'])
  })

  it('숙소가 아닌 이용권은 영향이 없고, SQL 과 화면 판정이 같다', () => {
    const meal = stay({ seller: SELLER, created: NEW, category: 'meal_voucher' })
    expect(listed(meal.id)).toBe(true)
    for (const created of [OLD, NEW]) for (const status of [null, 'pending', 'verified', 'rejected']) for (const seller of [SELLER, null]) {
      const s = stay({ seller, created })
      if (status) insert(raw, 'product_supply_meta', { product_id: s.id, key: STAY_PERMIT_KEY.status, value: status })
      const sql = q1<{ ok: number }>(raw, `SELECT ${stayPermitOkSql('p')} AS ok FROM products p WHERE p.id = ${s.id}`)!.ok === 1
      expect(sql, `${created} ${status} ${seller}`).toBe(stayPermitOk({ status, created_at: created, seller_id: seller }))
    }
    expect(OLD < STAY_PERMIT_GATE_SINCE && STAY_PERMIT_GATE_SINCE < NEW).toBe(true)
  })

  it('업로드 주소만 받는다 · 에이전시는 자기 숙소 서류만', () => {
    for (const bad of ['', 'https://x.test/a', '/api/media/../x', '//x', null]) expect(isStayPermitUrl(bad)).toBe(false)
    expect(agencyScopeDecision('POST', '/api/seller/stays/12/permit')).toEqual({ allow: true, productId: 12 })
    expect(agencyScopeDecision('DELETE', '/api/seller/stays/12/permit')).toEqual({ allow: false })
  })
})

describe('예시 숙박권 내리기', () => {
  it('예시 숙소만 내리고 목록을 남긴다. 두 번 돌려도 같다', async () => {
    const a = stay({ seller: null, created: OLD, slug: 'demo-stay-1' }), b = stay({ seller: null, created: OLD, slug: 'demo-stay-2' })
    const real = stay({ seller: SELLER, created: OLD }), meal = stay({ seller: null, created: OLD, slug: 'demo-deal-1', category: 'meal_voucher' })
    expect(await hideDemoStays(DB)).toBe(2)
    expect(await hideDemoStays(DB)).toBe(0)
    expect(q(raw, 'SELECT id FROM products WHERE is_active = 1 ORDER BY id').map((r: any) => r.id)).toEqual([real.id, meal.id])
    expect(JSON.parse(q1<{ value: string }>(raw, `SELECT value FROM platform_settings WHERE key = 'demo_stays_hidden_ids'`)!.value)).toEqual([a.id, b.id])
  })
})
