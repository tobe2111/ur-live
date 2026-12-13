/**
 * 📦🤝 택배 주문 소개비 — 적립·회수·성숙 배선 가드 (2026-12-13 대표 "모두 해줘. 기존 유어딜 시스템에서 가져올 수 있는 것들 다 해줘")
 *
 * 지키는 것:
 *  1) 기준액·택배전용 판정(순수 함수).
 *  2) 적립: 결제 확정 오케스트레이터(`creditOrderCommissions`)가 'store_deal' 축에서 부른다(/confirm·웹훅·정합 cron 공통 길).
 *  3) 회수: 전액 환불(`reverseOrderAncillaryOnRefund`)과 반품 환불(`returns.routes`) 양쪽 — 머니 룰 ②.
 *  4) 멱등: 주문당 선점 줄(PRIMARY KEY + INSERT OR IGNORE + meta.changes) — 머니 룰 ①③.
 *  5) 성숙: 소개비 cron 이 택배 소개비를 배송 완료 + 반품 창 뒤에만 익힌다.
 *  6) 적립 규칙은 이용권 SSOT(`applyGroupBuyReferral`) 재사용 — 새 INSERT 를 쓰지 않는다(매장 부담 원장 그대로).
 *
 * 못 막는 것: 실제 D1 에서 돈이 맞게 움직이는지(staging 실결제 — STAGING_CHECKLIST), 택배 판매자 정산이
 *   소개비만큼 줄어드는지(SHOPPING_LEDGER_ENABLED 가 켜져 있어야 한다 — 결재 기록의 전제 조건).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { shippingReferralBase, isShippingOnlyOrder, creditShippingReferral, SHIPPING_REFERRAL_MIN_HOLD_DAYS, SHIPPING_RETURN_WINDOW_DAYS } from '@/worker/utils/shipping-referral'

const read = (p: string) => readFileSync(p, 'utf8')
const SRC = read('src/worker/utils/shipping-referral.ts')
const ORCH = read('src/worker/utils/order-commissions.ts')
const REFUND = read('src/worker/utils/order-refund.ts')
const RETURNS = read('src/features/returns/api/returns.routes.ts')
const CRON = read('src/worker/cron/influencer-payout.ts')

describe('택배 소개비 — 순수 함수', () => {
  it('기준액 = 결제액 − 배송비 − 추가배송비, 음수는 0', () => {
    expect(shippingReferralBase({ total_amount: 33000, shipping_fee: 3000, extra_shipping_fee: 0 })).toBe(30000)
    expect(shippingReferralBase({ total_amount: 33000, shipping_fee: 3000, extra_shipping_fee: 3000 })).toBe(27000)
    expect(shippingReferralBase({ total_amount: 1000, shipping_fee: 3000, extra_shipping_fee: null })).toBe(0)
    expect(shippingReferralBase({ total_amount: null, shipping_fee: null, extra_shipping_fee: null })).toBe(0)
  })
  it('택배 상품만 든 주문만 true — 이용권·교환권·도매가 하나라도 섞이면 false(이중 지급 방지)', () => {
    const ship = { category: 'food', deal_only: 0, is_supply_product: 0 }
    expect(isShippingOnlyOrder([ship, ship])).toBe(true)
    expect(isShippingOnlyOrder([])).toBe(false)
    expect(isShippingOnlyOrder([ship, { category: 'meal_voucher', deal_only: 0, is_supply_product: 0 }])).toBe(false)
    expect(isShippingOnlyOrder([ship, { category: 'food', deal_only: 1, is_supply_product: 0 }])).toBe(false)
    expect(isShippingOnlyOrder([ship, { category: 'food', deal_only: 0, is_supply_product: 1 }])).toBe(false)
  })
  it('지급 대기 ≥ 14일, 반품 창 7일', () => {
    expect(SHIPPING_REFERRAL_MIN_HOLD_DAYS).toBeGreaterThanOrEqual(14)
    expect(SHIPPING_RETURN_WINDOW_DAYS).toBe(7)
  })
})

describe('택배 소개비 — 배선', () => {
  it('결제 확정 오케스트레이터가 store_deal 축에서 적립한다', () => {
    expect(ORCH).toMatch(/axisOn\(opts, 'store_deal'\)[\s\S]{0,300}creditShippingReferral\(DB/)
  })
  it('전액 환불·반품 환불 양쪽에서 회수한다(머니 룰 ②)', () => {
    expect(REFUND).toMatch(/clawbackShippingReferral\(DB, orderId/)
    expect(RETURNS).toMatch(/clawbackShippingReferral\(DB, Number\(returnRecord\.order_id\)/)
  })
  it('주문당 선점 줄로 한 번만 적립한다(머니 룰 ①③)', () => {
    expect(SRC).toMatch(/order_id INTEGER PRIMARY KEY/)
    expect(SRC).toMatch(/INSERT OR IGNORE INTO shipping_referral_claims/)
    expect(SRC).toMatch(/claim\.meta\?\.changes \?\? 0\) === 0\) return \{ amount: 0, skipped: 'already' \}/)
  })
  it('적립은 이용권 SSOT 재사용 — 직접 INSERT 금지', () => {
    expect(SRC).toMatch(/applyGroupBuyReferral\(/)
    expect(SRC).not.toMatch(/INSERT INTO influencer_attributions/)
  })
  it('소개비 cron 이 택배 게이트를 성숙 UPDATE 에 붙인다', () => {
    expect(CRON).toMatch(/shippingDeliveredGateSql\(DB\)/)
    expect(CRON).toMatch(/\$\{shipGate\}\s*\n\s*\$\{useGate\.sql\}/)
  })
})

describe('택배 소개비 — 스위치(shipping_referral_enabled, 없으면 꺼짐)', () => {
  // 가짜 D1: platform_settings 조회만 답하고, 그 뒤 주문 조회가 오면 기록한다.
  function fakeDB(value: string | null) {
    const seen: string[] = []
    const DB = {
      prepare(sql: string) {
        seen.push(sql)
        const stmt = {
          bind: () => stmt,
          first: async () => (/platform_settings/.test(sql) ? (value === null ? null : { value }) : null),
          all: async () => ({ results: [] }),
          run: async () => ({ meta: { changes: 0 } }),
        }
        return stmt
      },
    }
    return { DB: DB as unknown as Parameters<typeof creditShippingReferral>[0], seen }
  }
  it('설정이 없으면 꺼짐 — 주문을 읽지도 않고 switch_off', async () => {
    const { DB, seen } = fakeDB(null)
    expect(await creditShippingReferral(DB, 1)).toEqual({ amount: 0, skipped: 'switch_off' })
    expect(seen.some((s) => /FROM orders/.test(s))).toBe(false)
  })
  it("'false' 도 꺼짐", async () => {
    const { DB } = fakeDB('false')
    expect((await creditShippingReferral(DB, 1)).skipped).toBe('switch_off')
  })
  it("'true' 면 다음 단계로 간다(주문을 읽는다)", async () => {
    const { DB, seen } = fakeDB('true')
    expect((await creditShippingReferral(DB, 1)).skipped).toBe('no_order')
    expect(seen.some((s) => /FROM orders/.test(s))).toBe(true)
  })
})
