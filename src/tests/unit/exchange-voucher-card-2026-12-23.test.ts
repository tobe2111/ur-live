/**
 * 💳 교환권 카드 구매 (2026-12-23 대표 "교환권은 카드로도 살 수 있게 해줘") — 실제 라우트 + 라이브 구조 DB + 가짜 카드사·발송사.
 * ⚠️ 못 보는 것: 진짜 카드 승인과 KT 발송(S-XCARD), KT 계약이 카드 판매를 허용하는지.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { Hono } from 'hono'
import { d1, openLiveSchema, insert, q, q1, userToken, makeCtx, stubOutbound, SECRET } from '../helpers/live-d1'
import { groupBuyRoutes } from '@/features/group-buy/api/group-buy.routes'
import { handleKtAlphaVoucherRetry } from '@/worker/cron/kt-alpha-voucher-retry'
import { exchangeCardMarginKrw, isCashLikeVoucher, isExchangeCardOpen } from '@/features/group-buy/api/exchange-card'
import { voucherShownTotal } from '@/pages/vouchers/voucher-count'
import { buildStayCurations, stayCellClass, STAYS_LIST } from '@/shared/stays-list'
import { buildStaysFirstScreen } from '@/worker/utils/stays-first-screen'

let restore: (() => void) | null = null
afterEach(() => { restore?.(); restore = null })

async function setup(settings: Record<string, string> = {}, product: Record<string, unknown> = {}) {
  const raw = openLiveSchema(), DB = d1(raw), out = stubOutbound()
  const kt = { balance: 1_000_000, sent: 0, fail: false }
  const inner = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.includes('giftishow') && url.endsWith('/bizmoney')) return new Response(JSON.stringify({ code: '0000', result: { balance: String(kt.balance) } }))
    if (url.includes('giftishow') && url.endsWith('/send')) {
      if (kt.fail) return new Response(JSON.stringify({ code: 'ERR', message: 'no' }))
      kt.sent++
    }
    return inner(input, init)
  }) as typeof fetch
  restore = out.restore
  for (const [key, value] of Object.entries({ kt_alpha_user_id: 'u', kt_alpha_callback_no: '0212345678', ...settings })) insert(raw, 'platform_settings', { key, value })
  const seller = insert(raw, 'sellers', { username: 'kt', password_hash: '', name: 'kt', email: 'kt@example.test', status: 'approved' })
  const pid = insert(raw, 'products', { name: '아메리카노', price: 1500, original_price: 1500, category: '커피/음료', seller_id: seller, stock: 100, is_active: 1, deal_only: 1, kt_alpha_gift_code: 'G1', auto_voucher_send: 1, ...product })
  insert(raw, 'gift_catalog', { gift_code: 'G1', name: '아메리카노', sale_price: 1500, discount_price: 1500, real_price: Number(product.price ?? 1500) })
  const user = async (phone: string | null = '01012345678') => { const id = insert(raw, 'users', { name: '손님', email: `${Math.random()}@example.test`, phone }); return { id, tok: await userToken(id) } }
  const env = { DB, JWT_SECRET: SECRET, TOSS_SECRET_KEY: 'test_sk_local', TOSS_CLIENT_KEY: 'test_ck_local', ENVIRONMENT: 'development', KT_ALPHA_AUTH_CODE: 'a', KT_ALPHA_AUTH_TOKEN: 't' } as Record<string, unknown>
  const app = new Hono(); app.route('/api/group-buy', groupBuyRoutes)
  const call = async (path: string, tok: string, body: unknown) => {
    const { ctx, drain } = makeCtx(); raw.exec('DELETE FROM rate_limit_attempts')
    const r = await app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify(body) }, env, ctx)
    const j = await r.json() as { code?: string; error?: string; data?: Record<string, unknown> }
    await drain()
    return { status: r.status, code: j.code, data: j.data ?? {}, error: j.error }
  }
  const join = (tok: string, qty = 1) => call(`/api/group-buy/join/${pid}`, tok, { quantity: qty, payment_method: 'toss', deal_use: 0 })
  const confirm = (tok: string, d: Record<string, unknown>, key: string, qty = 1) => call('/api/group-buy/confirm-toss', tok, { paymentKey: key, orderId: d.orderId, amount: d.amount, productId: pid, qty })
  return { raw, DB, env, out, kt, pid, user, join, confirm, call }
}
const OPEN = { exchange_voucher_card_enabled: 'true', kt_alpha_purchase_discount_pct: '6' }

describe('교환권 카드 구매', () => {
  it('열려 있으면: 카드 승인 → 주문 → 쿠폰 1장 발송. 새로고침해도 한 번만', async () => {
    const t = await setup(OPEN), u = await t.user()
    expect(await isExchangeCardOpen(t.DB, t.pid)).toBe(true)
    const j = await t.join(u.tok)
    expect(j.status, j.error).toBe(200)
    expect(j.data).toMatchObject({ amount: 1500, dealUsed: 0 })
    expect(String(j.data.orderName)).toContain('교환권')
    const c = await t.confirm(u.tok, j.data, 'pk1')
    expect(c.status, c.error).toBe(200)
    expect(t.kt.sent).toBe(1)
    expect(q(t.raw, "SELECT 1 FROM voucher_orders WHERE status = 'sent'").length).toBe(1)
    t.kt.balance = 0 // 결제 뒤 잔액이 비어도 이미 낸 사람은 성공 화면을 본다
    const again = await t.confirm(u.tok, j.data, 'pk1')
    expect(again.status, again.error).toBe(200)
    expect(t.kt.sent).toBe(1)
    expect(q(t.raw, 'SELECT 1 FROM orders').length).toBe(1)
  })

  it('스위치가 꺼져 있으면 청구하지 않는다 (/confirm-toss 를 직접 불러도)', async () => {
    const t = await setup(), u = await t.user()
    expect((await t.join(u.tok)).code).toBe('EXCHANGE_CARD_CLOSED')
    expect((await t.confirm(u.tok, { orderId: `GB-${u.id}-1`, amount: 1500 }, 'pk')).code).toBe('EXCHANGE_CARD_CLOSED')
    expect(t.out.toss.length).toBe(0)
  })

  it('켜져 있어도 팔수록 손해면 팔지 않는다', async () => {
    const t = await setup({ exchange_voucher_card_enabled: 'true' }), u = await t.user()
    expect(await isExchangeCardOpen(t.DB, t.pid)).toBe(false)
    expect((await t.join(u.tok)).code).toBe('EXCHANGE_CARD_CLOSED')
    expect(exchangeCardMarginKrw({ price: 1500, ktPrice: 1500, purchaseDiscountPct: 0, pgPct: 2.75 })).toBe(-42)
    expect(exchangeCardMarginKrw({ price: 1500, ktPrice: 1500, purchaseDiscountPct: 6, pgPct: 2.75 })).toBe(48)
    expect(exchangeCardMarginKrw({ price: 1500, ktPrice: 0, purchaseDiscountPct: 6, pgPct: 2.75 })).toBe(-Infinity)
  })

  it('번호 없음 · KT 잔액 부족 · 한도 초과는 청구 전에 막는다', async () => {
    const t = await setup(OPEN), u = await t.user(), noPhone = await t.user(null)
    expect((await t.join(noPhone.tok)).code).toBe('PHONE_REQUIRED')
    t.kt.balance = 100
    expect((await t.join(u.tok)).code).toBe('EXCHANGE_CARD_UNAVAILABLE')
    const big = await setup(OPEN, { price: 30000 }), b = await big.user()
    expect((await big.join(b.tok, 2)).code).toBe('EXCHANGE_CARD_LIMIT')
    for (const k of ['a', 'b', 'c']) { const j = await big.join(b.tok); expect((await big.confirm(b.tok, j.data, k)).status).toBe(200) }
    expect((await big.join(b.tok)).code, '하루 10만원').toBe('EXCHANGE_CARD_LIMIT')
  })

  it('시험 계정(기본 3번)은 스위치 전에도 살 수 있고, 다른 사람은 못 산다', async () => {
    const t = await setup(); await t.user(); const u2 = await t.user(), u3 = await t.user()
    expect(u3.id).toBe(3)
    expect((await t.join(u3.tok)).status).toBe(200)
    expect((await t.join(u2.tok)).code).toBe('EXCHANGE_CARD_CLOSED')
  })

  it('상품권·포인트류는 카드로 팔지 않는다', async () => {
    expect(isCashLikeVoucher({ name: '신세계 5만원권', category: '백화점상품권' })).toBe(true)
    expect(isCashLikeVoucher({ name: '네이버페이 포인트 500원', category: '커피/음료' })).toBe(true)
    expect(isCashLikeVoucher({ name: '스타벅스 e카드 5만원', category: '커피/음료' })).toBe(true)
    expect(isCashLikeVoucher({ name: '(HOT)아메리카노', category: '커피/음료' })).toBe(false)
    const t = await setup(OPEN, { name: '모바일 상품권' }), u = await t.user()
    expect((await t.join(u.tok)).code).toBe('EXCHANGE_CARD_CLOSED')
  })

  it('발송 실패 → 환불받은 주문에는 다시 보내지 않는다(공짜 쿠폰)', async () => {
    const t = await setup(OPEN), u = await t.user()
    const buy = async (key: string) => { const j = await t.join(u.tok); expect((await t.confirm(u.tok, j.data, key)).status).toBe(200) }
    t.kt.fail = true
    await buy('p1'); await buy('p2')
    expect(q(t.raw, "SELECT 1 FROM voucher_orders WHERE status = 'failed'").length).toBe(2)
    const first = q1<{ id: number }>(t.raw, 'SELECT id FROM orders ORDER BY id LIMIT 1')!
    t.raw.exec(`UPDATE orders SET refunded_amount = 1500, status = 'REFUNDED' WHERE id = ${first.id}`)
    t.kt.fail = false
    await handleKtAlphaVoucherRetry(t.env as never)
    expect(t.kt.sent, '환불 안 된 주문만 다시 나간다').toBe(1)
  })
})

describe('같은 날 고친 화면', () => {
  it('교환권 개수 = 왼쪽 메뉴와 같은 수. 모르면 빈칸', () => {
    const sections = [{ category: '커피/음료', count: 775, brands: [{ brand_name: '컴포즈커피', cnt: 31 }] }, { category: '치킨', count: 278, brands: [] }]
    const o = { sections, category: '커피/음료', brand: '', loaded: 20, hasMore: true }
    expect(voucherShownTotal(o)).toBe('775')
    expect(voucherShownTotal({ ...o, brand: '컴포즈커피' })).toBe('31')
    expect(voucherShownTotal({ ...o, category: '' })).toBe('1,053')
    expect(voucherShownTotal({ ...o, sections: [] })).toBe('')
    expect(voucherShownTotal({ ...o, hasMore: false, loaded: 7 })).toBe('7')
  })
  it('한 곳뿐인 숙소 줄은 넓은 칸 — 화면과 서버가 같다', () => {
    const s = (id: number, bookable = 0) => ({ id, name: `숙소${id}`, image_url: 'https://media.ur-team.com/a.jpg', price_from: 90000, region_sido: '강원', bookable })
    const items = [s(1, 1), s(2), s(3), s(4)]
    expect(buildStayCurations(items)[0].items.length).toBe(1)
    expect(stayCellClass(1)).toBe(STAYS_LIST.cellSolo)
    const html = buildStaysFirstScreen(JSON.stringify({ success: true, data: items }), '<div></div>', '2026-12-23', '2026-12-24')
    expect(html.split(`class="${STAYS_LIST.cellSolo}"`).length).toBe(2)
  })
})
