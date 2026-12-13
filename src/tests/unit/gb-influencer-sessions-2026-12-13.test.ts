/**
 * 👤 인플루언서별 전용 특가 가드 (2026-12-13 대표 "이것도 인플루언서마다 되게끔" → "모두 해줘")
 *
 * 지키는 것:
 *  1) 검증 = 공구와 같은 `validateGbSession` — 특가 < 상시가, 마감 필수. 소개자 id 필수.
 *  2) 청구 단가(`loadGbOrderPricing`)가 소개자 id 를 받으면 그 사람 전용가를 쓴다 — **낮추는 방향만**
 *     (상시가·일반 공구가보다 낮을 때만). 다른 소개자·소개자 없음·마감 지남은 상시가.
 *  3) 주문·견적·배송 공구 화면 셋이 같은 소개자 id 를 넘긴다(보이는 가격 = 청구 가격).
 *  4) 매장 API 는 소유권을 쿼리에서 보고(`ownedProduct`), 딜 맺은 소개자에게만 건다.
 *
 * 못 막는 것: 실제 결제 금액(staging 실결제 — STAGING_CHECKLIST), 클라이언트 표시.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { validateInfluencerSession, isInfluencerSessionLive } from '@/worker/utils/gb-influencer-sessions'
import { loadGbOrderPricing } from '@/worker/utils/gb-order-pricing'

const NOW = Date.parse('2026-12-13T03:00:00Z')
const FUTURE = '2026-12-20T00:00:00Z'
const PAST = '2026-12-01T00:00:00Z'

type Row = { product_id: number; influencer_id: string; price: number; start_at: string | null; deadline: string }
/** 필요한 SQL 만 흉내 내는 가짜 D1 — 전용 특가 표만 돌려준다(공구 세션·설정은 비어 있음). */
function fakeDb(rows: Row[]) {
  const stmt = (sql: string) => {
    let args: unknown[] = []
    const api = {
      bind(...a: unknown[]) { args = a; return api },
      async first() { return null },
      async run() { return { meta: { changes: 0 } } },
      async all() {
        if (/FROM gb_influencer_sessions WHERE influencer_id = \?/.test(sql)) {
          const [ref, ...ids] = args
          return { results: rows.filter((r) => r.influencer_id === ref && ids.includes(r.product_id)) }
        }
        return { results: [] }
      },
    }
    return api
  }
  return { prepare: stmt } as unknown as D1Database
}

describe('전용 특가 — 검증', () => {
  it('특가 < 상시가, 마감 필수, 소개자 필수', () => {
    expect(validateInfluencerSession({ influencerId: '42', price: 19900, startAt: null, deadline: FUTURE }, 25000).ok).toBe(true)
    expect(validateInfluencerSession({ influencerId: '42', price: 25000, startAt: null, deadline: FUTURE }, 25000).ok).toBe(false)
    expect(validateInfluencerSession({ influencerId: '42', price: 19900, startAt: null, deadline: '' }, 25000).ok).toBe(false)
    expect(validateInfluencerSession({ influencerId: '', price: 19900, startAt: null, deadline: FUTURE }, 25000).ok).toBe(false)
    expect(validateInfluencerSession({ influencerId: "1' OR 1=1", price: 19900, startAt: null, deadline: FUTURE }, 25000).ok).toBe(false)
  })
  it('살아 있음 = 시작 ≤ 지금 ≤ 마감', () => {
    expect(isInfluencerSessionLive({ price: 1, startAt: null, deadline: FUTURE }, NOW)).toBe(true)
    expect(isInfluencerSessionLive({ price: 1, startAt: null, deadline: PAST }, NOW)).toBe(false)
    expect(isInfluencerSessionLive({ price: 1, startAt: FUTURE, deadline: '2026-12-30T00:00:00Z' }, NOW)).toBe(false)
  })
})

describe('전용 특가 — 청구 단가', () => {
  const rows: Row[] = [
    { product_id: 7, influencer_id: 'A', price: 19900, start_at: null, deadline: FUTURE },
    { product_id: 7, influencer_id: 'B', price: 21900, start_at: null, deadline: PAST },
    { product_id: 7, influencer_id: 'C', price: 30000, start_at: null, deadline: FUTURE }, // 상시가보다 비쌈(저장 우회 가정) — 무시해야 한다
  ]
  it('그 소개자 링크로 오면 전용가', async () => {
    const p = await loadGbOrderPricing(fakeDb(rows), [7], true, NOW, 'A')
    expect(p.basePrice(7, 25000)).toBe(19900)
    expect(p.applied.has(7)).toBe(true)
  })
  it('소개자 없음·다른 소개자·마감 지남·더 비싼 값 → 상시가', async () => {
    for (const ref of [null, 'Z', 'B', 'C']) {
      const p = await loadGbOrderPricing(fakeDb(rows), [7], Boolean(ref), NOW, ref)
      expect(p.basePrice(7, 25000), `ref=${ref}`).toBe(25000)
    }
  })
})

describe('전용 특가 — 배선', () => {
  const ORDER = readFileSync('src/worker/routes/order.routes.ts', 'utf8')
  const SHIP = readFileSync('src/features/shipping-deals/api/shipping-deals.routes.ts', 'utf8')
  const SELLER = readFileSync('src/features/seller/api/seller-gb.routes.ts', 'utf8')
  it('주문·견적이 소개자 id 를 넘긴다(주문은 자기 링크 제외)', () => {
    expect(ORDER).toMatch(/loadGbOrderPricing\(c\.env\.DB, productIds\.map\(Number\), Boolean\(gbRefRaw\), Date\.now\(\), gbRefRaw && gbRefRaw !== String\(userId\) \? gbRefRaw : null\)/)
    expect(ORDER).toMatch(/loadGbOrderPricing\(c\.env\.DB, qIds, Boolean\(quoteRef\), Date\.now\(\), quoteRef\)/)
  })
  it('배송 공구 상세가 같은 판정으로 전용가를 보여 준다', () => {
    expect(SHIP).toMatch(/loadGbOrderPricing\(db, \[id\], Boolean\(ref\), nowMs, ref\)/)
  })
  it('매장 API: 소유권·검증·딜 맺은 소개자만', () => {
    const put = SELLER.slice(SELLER.indexOf("app.put('/:id/influencers'"), SELLER.indexOf("app.delete('/:id/influencers"))
    expect(put).toMatch(/ownedProduct\(c\.env\.DB, id, seat\.sellerId\)/)
    expect(put).toMatch(/validateInfluencerSession\(s, Number\(p\.price\)\)/)
    expect(put).toMatch(/deals\.some\(\(d\) => d\.influencerId === s\.influencerId\)/)
    const del = SELLER.slice(SELLER.indexOf("app.delete('/:id/influencers"))
    expect(del).toMatch(/ownedProduct\(c\.env\.DB, id, seat\.sellerId\)/)
  })
})

describe('자기 링크 — 화면과 청구가 같아야 한다 (2026-12-13 라이브 점검)', () => {
  it('상세 배너는 자기 user_id 와 같은 ref 를 소개로 보내지 않는다(주문이 자기 링크를 소개로 안 치므로)', () => {
    const BANNER = readFileSync('src/pages/product-detail/ShippingDealBanner.tsx', 'utf8')
    expect(BANNER).toMatch(/raw !== \(typeof localStorage !== 'undefined' \? localStorage\.getItem\('user_id'\) : null\)/)
    const ORDER = readFileSync('src/worker/routes/order.routes.ts', 'utf8')
    expect(ORDER).toMatch(/gbRefRaw && gbRefRaw !== String\(userId\) \? gbRefRaw : null/)
  })
})
