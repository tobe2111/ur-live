/**
 * 🔋 KT 충전 잔액이 모자라면 교환권을 팔지 않는다 — 실제 라우트 + 라이브 구조 DB + 가짜 KT.
 * ⚠️ 못 보는 것: 진짜 KT 발송, 같은 순간에 두 사람이 마지막 잔액을 나눠 쓰는 것.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { Hono } from 'hono'
import { d1, openLiveSchema, insert, q1, userToken, makeCtx, stubOutbound, SECRET } from '../helpers/live-d1'
import { groupBuyRoutes } from '@/features/group-buy/api/group-buy.routes'
import { pointsRoutes } from '@/features/points/api/points.routes'
import { isKtPaused } from '@/features/group-buy/api/kt-balance-gate'
import { readCode } from '../helpers/source-text'

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }))
// 쇼핑 결제 창구는 지금 통째로 닫혀 있다(410). 다시 열었을 때도 막히는지 보려고 여기서만 연다.
vi.mock('@/shared/feature-flags', async (orig) => ({ ...(await orig<Record<string, unknown>>()), SHOPPING_TAB_HIDDEN: false }))
vi.mock('@/lib/api', () => ({ default: { get: apiGet } }))
import { useVoucherPaused } from '@/pages/vouchers/useVoucherPaused'

let restore: (() => void) | null = null
afterEach(() => { restore?.(); restore = null })

async function setup(balance: number, settings: Record<string, string> = {}) {
  const raw = openLiveSchema(), DB = d1(raw), out = stubOutbound(), inner = globalThis.fetch
  const kt = { balance, down: false, asked: 0 }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.includes('giftishow') && url.endsWith('/bizmoney')) {
      kt.asked++
      if (kt.down) throw new Error('down')
      return new Response(JSON.stringify({ code: '0000', result: { balance: String(kt.balance) } }))
    }
    return inner(input, init)
  }) as typeof fetch
  restore = out.restore
  for (const [key, value] of Object.entries({ kt_alpha_user_id: 'u', kt_alpha_callback_no: '0212345678', ...settings })) insert(raw, 'platform_settings', { key, value })
  const seller = insert(raw, 'sellers', { username: 'kt', password_hash: '', name: 'kt', email: 'kt@example.test', status: 'approved' })
  const pid = insert(raw, 'products', { name: '아메리카노', price: 1500, original_price: 1500, category: '커피/음료', seller_id: seller, stock: 100, is_active: 1, deal_only: 1, kt_alpha_gift_code: 'G1', auto_voucher_send: 1 })
  insert(raw, 'gift_catalog', { gift_code: 'G1', name: '아메리카노', sale_price: 1500, discount_price: 1500, real_price: 1500 })
  const uid = insert(raw, 'users', { name: '손님', email: 'g@example.test', phone: '01012345678' }), tok = await userToken(uid)
  insert(raw, 'user_points', { user_id: String(uid), balance: 10_000 })
  const env = { DB, JWT_SECRET: SECRET, ENVIRONMENT: 'development', KT_ALPHA_AUTH_CODE: 'a', KT_ALPHA_AUTH_TOKEN: 't' } as Record<string, unknown>
  const app = new Hono(); app.route('/api/group-buy', groupBuyRoutes); app.route('/api/points', pointsRoutes)
  const call = async (method: string, path: string, body?: unknown) => {
    const { ctx, drain } = makeCtx(); raw.exec('DELETE FROM rate_limit_attempts')
    const r = await app.request(path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, 'CF-Connecting-IP': '203.0.113.9' }, body: body ? JSON.stringify(body) : undefined }, env, ctx)
    const j = await r.json() as { code?: string; error?: string; data?: Record<string, unknown> }
    await drain()
    return { status: r.status, code: j.code, error: j.error, data: j.data ?? {} }
  }
  const state = () => ({
    deal: Number((q1(raw, 'SELECT balance AS n FROM user_points WHERE user_id = ?', String(uid)) as { n: number }).n),
    stock: Number((q1(raw, 'SELECT stock AS n FROM products WHERE id = ?', pid) as { n: number }).n),
    orders: Number((q1(raw, 'SELECT COUNT(*) AS n FROM orders') as { n: number }).n),
  })
  const join = (qty = 1) => call('POST', `/api/group-buy/join/${pid}`, { quantity: qty, payment_method: 'deal' })
  const pay = (qty = 1) => call('POST', '/api/points/pay', { order_number: `ORD-${Math.random()}`, items: [{ product_id: pid, quantity: qty }], shipping: { name: 'x', phone: '', postal_code: '', address1: 'x' } })
  return { raw, DB, kt, pid, call, state, join, pay }
}
const UNTOUCHED = { deal: 10_000, stock: 100, orders: 0 }

describe('KT 잔액이 모자라면', () => {
  it('딜로 사는 두 길 모두 아무것도 빼지 않고 멈춘다', async () => {
    const t = await setup(20)
    for (const buy of [t.join, t.pay]) {
      expect(await buy()).toMatchObject({ status: 409, code: 'VOUCHER_PAUSED' })
      expect(t.state()).toEqual(UNTOUCHED)
    }
  })

  it('장 수만큼 센다. 한 장 값만 남았으면 두 장은 안 판다', async () => {
    const t = await setup(1500)
    expect((await t.join(2)).code).toBe('VOUCHER_PAUSED')
    expect((await t.pay(2)).code).toBe('VOUCHER_PAUSED')
    expect(t.state()).toEqual(UNTOUCHED)
    const ok = await t.join(1)
    expect(ok.status, ok.error).toBe(200)
    expect(t.state().deal).toBe(8_500)
  })

  it('충전하면 스위치 없이 다시 팔리고, 저장된 잔액도 새 값이 된다', async () => {
    const t = await setup(20)
    await t.join()
    expect(await isKtPaused(t.DB, t.pid)).toBe(true)
    t.kt.balance = 100_000
    const ok = await t.pay()
    expect(ok.status, ok.error).toBe(200)
    expect(await isKtPaused(t.DB, t.pid)).toBe(false)
  })

  it('KT 가 답을 안 하면 마지막 잔액으로 판단하고, 그것도 없으면 안 판다', async () => {
    const t = await setup(0); t.kt.down = true
    expect((await t.join()).code).toBe('VOUCHER_PAUSED')
    expect(await isKtPaused(t.DB, t.pid)).toBe(false) // 모르는 것을 화면에 품절이라고 적지 않는다
    insert(t.raw, 'platform_settings', { key: 'kt_alpha_biz_money_balance', value: '50000' })
    const ok = await t.join()
    expect(ok.status, ok.error).toBe(200)
  })

  it('화면이 다시 묻는 창구는 KT 를 1분에 한 번만 부른다', async () => {
    const t = await setup(20)
    const ask = async () => (await t.call('GET', `/api/group-buy/voucher-open/${t.pid}`)).data.open
    expect([await ask(), await ask(), await ask()]).toEqual([false, false, false])
    expect(t.kt.asked).toBe(1)
    t.raw.exec("UPDATE platform_settings SET value = '2026-01-01 00:00:00' WHERE key = 'kt_alpha_biz_money_check_at'")
    t.kt.balance = 100_000
    expect(await ask()).toBe(true)
  })

  it('카드 주문을 만드는 길도 같은 검사를 지난다', () => {
    expect(readCode('src/worker/routes/order.routes.ts')).toMatch(/deal_only\) === 1\)\) \{ const kt = await import\([^)]*kt-balance-gate'\); if \(!\(await kt\.canSendKt\(/)
  })
})

describe('교환권 상세 버튼', () => {
  it('멈췄다고 오면 한 번 다시 묻고, 열렸으면 풀린다. 사는 순간 멈추면 바로 품절이 된다', async () => {
    apiGet.mockResolvedValueOnce({ data: { data: { open: true } } })
    const { result } = renderHook(() => useVoucherPaused(1, true))
    expect(result.current[0]).toBe(true)
    await waitFor(() => expect(result.current[0]).toBe(false))
    act(() => result.current[1]())
    expect(result.current[0]).toBe(true)
  })
  it('안 멈춘 상품은 묻지 않는다', () => {
    apiGet.mockClear()
    expect(renderHook(() => useVoucherPaused(1, false)).result.current[0]).toBe(false)
    expect(apiGet).not.toHaveBeenCalled()
  })
  it('화면은 그 값으로 버튼을 막는다', () => {
    const page = readCode('src/pages/VoucherDetailPage.tsx')
    expect(page).toContain('disabled={exchanging || paused}')
    expect(page).toContain("if (code === 'VOUCHER_PAUSED') markPaused()")
  })
})
