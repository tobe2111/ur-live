/**
 * 📦🤝 택배 주문 소개비 — 이용권·숙소와 **같은 장부·같은 규칙** (2026-12-13 대표 *"모두 해줘. 기존 유어딜 시스템에서 가져올 수 있는 것들 다 해줘"*)
 *
 * ## 왜 필요한가
 * 인플루언서가 택배 상품(배송 공구 포함)을 유어샵에 담아 링크로 팔아도, 주문에는 "누가 데려왔는지"만 남고
 * 소개비는 **0원**이었다. 택배 주문의 소개 적립 길(`creditAffiliateFromIntent` → 어필리에이트 2%)은
 * 2026-08-22 대표 *"어필리에이트 전략은 빼려고 해"* 로 꺼져 있고, 살아 있는 소개비 축(매장이 소개자와 맺은
 * 딜 N% — `seller_influencer_deals`)은 이용권·숙소 결제에만 붙어 있었다.
 *
 * ## 무엇을 하나 (규칙을 새로 쓰지 않는다)
 * - 적립 = `applyGroupBuyReferral`(이용권 SSOT) 그대로. 차단·마케팅 끔·상품 소개 끔·딜 % 판정·`influencer_attributions`
 *   ·`influencer_balances`·원장(`seller:N → influencer:X`, **매장 부담** — 2026-10-16 대표 "소개비는 매장이 설정했다면
 *   매장에서 부담") 이 전부 거기서 나온다. 숙소(`stay-referral.ts`)가 같은 이음매를 쓴다.
 * - 회수 = `clawbackStayReferral`(전액 비례 회수 + 원장 역전) 그대로.
 * - 소개자 = 주문 때 저장된 의도(`order_referrer_intents`) → 계정 기억(`preferAccountRef`, 다른 기기 결제 귀속 — 이용권과 같다).
 *
 * ## 이것만 다르다
 * - **택배 상품만 든 주문**에만 돈다(이용권·교환권·숙소가 섞이면 손대지 않는다 — 그쪽은 자기 경로가 이미 적립한다.
 *   여기서도 적립하면 소개자가 다를 때 **이중 지급**이 된다).
 * - 소개비 기준액 = 결제액 − 배송비(배송비는 상품 값이 아니다).
 * - 지급 대기 기간 ≥ 14일 — 택배는 배송(2~3일) 뒤 반품 창(7일)이 열리므로 이용권 기본(7일)보다 길게 묶는다.
 * - 멱등 = 주문당 선점 줄(`shipping_referral_claims` PRIMARY KEY + INSERT OR IGNORE, 머니 룰 ①③). 결제 확정이
 *   /confirm·웹훅·정합 cron 셋에서 올 수 있다.
 *
 * 가드: `src/tests/unit/shipping-referral-2026-12-13.test.ts`.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { isShippingDealProduct } from '../../shared/shipping-deals'

/** 택배는 배송 뒤 반품 창이 열린다 — 소개비가 지급 가능해지기까지 최소 이만큼 묶는다. */
export const SHIPPING_REFERRAL_MIN_HOLD_DAYS = 14
/** 결제가 잡힌 주문 상태(이 밖이면 적립하지 않는다). */
const CAPTURED = new Set(['PAID', 'DONE', 'PREPARING', 'SHIPPING', 'SHIPPED', 'DELIVERED', 'CONFIRMED'])
const REF_RE = /^[a-zA-Z0-9_\-:]{1,64}$/
/**
 * 🔌 스위치(`platform_settings.shipping_referral_enabled`, **없으면 꺼짐**) — 2026-12-13 실측 뒤 추가.
 * 매장 정산이 원장으로 돌 때(`SHOPPING_LEDGER_ENABLED`)만 소개비가 매장 몫에서 빠진다. 그 게이트가 꺼진 채
 * 적립하면 매장은 전액을 받고 소개자도 받아 **유어딜이 소개비를 대신 낸다**(라이브는 꺼져 있었다).
 * 그래서 적립 자체를 스위치 뒤에 둔다. 회수(clawback)는 선점 줄이 있을 때만 돌므로 스위치와 무관하다.
 */
export const SHIPPING_REFERRAL_SETTING = 'shipping_referral_enabled'
async function shippingReferralOn(DB: D1Database): Promise<boolean> {
  const r = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(SHIPPING_REFERRAL_SETTING)
    .first<{ value: string }>().catch(() => null)
  return String(r?.value ?? '').trim().toLowerCase() === 'true'
}

const _ensured = new WeakSet<object>()
async function ensureClaims(DB: D1Database): Promise<void> {
  if (_ensured.has(DB)) return
  _ensured.add(DB)
  await DB.prepare(`CREATE TABLE IF NOT EXISTS shipping_referral_claims (
    order_id INTEGER PRIMARY KEY,
    referrer_id TEXT NOT NULL,
    amount INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  )`).run().catch(() => null)
}

type OrderRow = {
  id: number; order_number: string | null; user_id: string | number | null; seller_id: number | null
  total_amount: number | null; shipping_fee: number | null; extra_shipping_fee: number | null; status: string | null
}
type ItemRow = { product_id: number; name: string | null; category: string | null; deal_only: number | null; is_supply_product: number | null; referral_disabled: number | null }

/** 소개비 기준액 — 결제액에서 배송비를 뺀 상품 값. 음수는 0. */
export function shippingReferralBase(o: Pick<OrderRow, 'total_amount' | 'shipping_fee' | 'extra_shipping_fee'>): number {
  return Math.max(0, Math.floor(Number(o.total_amount || 0) - Number(o.shipping_fee || 0) - Number(o.extra_shipping_fee || 0)))
}

/** 이 주문이 택배 상품만으로 된 주문인가(하나라도 이용권·교환권·숙소·도매면 false). 빈 주문도 false. */
export function isShippingOnlyOrder(items: Pick<ItemRow, 'category' | 'deal_only' | 'is_supply_product'>[]): boolean {
  return items.length > 0 && items.every((i) => isShippingDealProduct(i))
}

/**
 * 결제 확정된 택배 주문에 소개비 적립. 몇 번 불려도 한 번만 적립된다.
 * @returns 적립액(0 이면 skipped 에 이유).
 */
export async function creditShippingReferral(DB: D1Database, orderId: number): Promise<{ amount: number; skipped?: string }> {
  if (!(orderId > 0)) return { amount: 0, skipped: 'no_order' }
  if (!(await shippingReferralOn(DB))) return { amount: 0, skipped: 'switch_off' }
  const o = await DB.prepare(
    `SELECT id, order_number, user_id, seller_id, total_amount, shipping_fee, extra_shipping_fee, status FROM orders WHERE id = ?`,
  ).bind(orderId).first<OrderRow>().catch(() => null)
  if (!o || !o.seller_id || !o.user_id) return { amount: 0, skipped: 'no_order' }
  if (!CAPTURED.has(String(o.status || '').toUpperCase())) return { amount: 0, skipped: 'not_paid' }

  const { results: items = [] } = await DB.prepare(
    `SELECT oi.product_id, p.name, p.category, p.deal_only, p.is_supply_product, p.referral_disabled
       FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`,
  ).bind(orderId).all<ItemRow>().catch(() => ({ results: [] as ItemRow[] }))
  if (!isShippingOnlyOrder(items)) return { amount: 0, skipped: 'not_shipping' }

  // 소개자: 주문 때 저장한 의도 → 계정 기억(다른 기기에서 누른 링크가 더 늦으면 그것).
  const intent = await DB.prepare('SELECT referrer_id FROM order_referrer_intents WHERE order_id = ?')
    .bind(orderId).first<{ referrer_id: string }>().catch(() => null)
  const { preferAccountRef } = await import('./account-ref')
  const ref = (await preferAccountRef(DB, String(o.user_id), String(intent?.referrer_id || '')).catch(() => String(intent?.referrer_id || ''))).trim()
  if (!ref || !REF_RE.test(ref)) return { amount: 0, skipped: 'no_ref' }
  const { isSelfReferral } = await import('../../features/group-buy/api/gb-purchase-guards')
  if (await isSelfReferral(DB, ref, o.user_id)) return { amount: 0, skipped: 'self' }
  const exists = await DB.prepare('SELECT id FROM users WHERE id = ?').bind(ref).first().catch(() => null)
  if (!exists) return { amount: 0, skipped: 'unknown_ref' }

  const base = shippingReferralBase(o)
  if (!(base > 0)) return { amount: 0, skipped: 'zero_base' }

  // 선점(머니 룰 ①) — 같은 주문이 동시에 두 번 와도 한쪽만 통과한다.
  await ensureClaims(DB)
  const claim = await DB.prepare('INSERT OR IGNORE INTO shipping_referral_claims (order_id, referrer_id) VALUES (?, ?)')
    .bind(orderId, ref).run().catch(() => null)
  if (!claim || Number(claim.meta?.changes ?? 0) === 0) return { amount: 0, skipped: 'already' }

  const { getCommissionRates } = await import('../../features/group-buy/api/commission-rates')
  const { applyGroupBuyReferral } = await import('../../features/group-buy/api/helpers')
  const rates = await getCommissionRates(DB)
  const first = items[0]
  const r = await applyGroupBuyReferral(
    DB,
    { ...rates, refund_window_days: Math.max(Number(rates.refund_window_days) || 0, SHIPPING_REFERRAL_MIN_HOLD_DAYS) },
    {
      referralInfluencerId: ref,
      sellerId: Number(o.seller_id),
      productId: Number(first.product_id),
      productName: items.length > 1 ? `${first.name || '상품'} 외 ${items.length - 1}건` : String(first.name || '상품'),
      totalAmount: base,
      orderNumber: String(o.order_number || ''),
      orderId,
      userId: String(o.user_id),
      productReferralDisabled: items.some((i) => Number(i.referral_disabled) === 1),
    },
  )
  await DB.prepare('UPDATE shipping_referral_claims SET amount = ? WHERE order_id = ?').bind(r.influencerAmount, orderId).run().catch(() => null)
  return r.influencerAmount > 0 ? { amount: r.influencerAmount } : { amount: 0, skipped: 'no_deal' }
}

/**
 * 택배 주문 환불·반품 → 소개비 회수(전액 환불이면 전액, 부분 반품이면 비율)(머니 룰 ②, 적립과 같은 커밋). 이 경로로 적립된 주문(선점 줄 있음)만 건드린다 —
 * 이용권·숙소 주문의 소개비는 자기 회수 경로가 있다. 이미 송금된(`paid_at`) 줄은 건드리지 않는다(이용권과 같다).
 */
export async function clawbackShippingReferral(DB: D1Database, orderId: number, reason: string, refundAmount?: number): Promise<number> {
  if (!(orderId > 0)) return 0
  await ensureClaims(DB)
  const c = await DB.prepare('SELECT order_id FROM shipping_referral_claims WHERE order_id = ?').bind(orderId).first().catch(() => null)
  if (!c) return 0
  const { clawbackStayReferral } = await import('../../features/group-buy/api/stay-referral')
  // 숙소 회수 함수가 주문 단위 일반형이다(예약 id 는 원장 중복 방지 키로만 쓴다 — 택배는 0).
  // 부분 반품(refundAmount)이면 환불액 ÷ 주문 총액만큼만, 아니면 전액.
  const partial = Number(refundAmount) > 0
  return clawbackStayReferral(DB, { orderId, bookingId: 0, full: !partial, refundAmount: partial ? Number(refundAmount) : undefined, reason })
}

/** 택배는 배송 완료 뒤 이 기간이 지나야(또는 손님이 구매 확정하면) 소개비가 지급 가능해진다 — 반품 창. */
export const SHIPPING_RETURN_WINDOW_DAYS = 7

/**
 * 소개비 성숙 cron(`influencer-payout`) 의 WHERE 에 붙이는 조각 — **택배 소개비는 배송 완료 + 반품 창 뒤에 익는다.**
 * 이용권은 "손님이 쓴 뒤"(`payout-use-gate.ts`)인데, 택배에서 같은 자리는 "물건이 도착하고 반품 기간이 지난 뒤"다.
 * 종전 규칙(결제 + N일)만 두면 배송이 늦거나 반품되는 주문의 소개비가 먼저 송금 대기에 오른다.
 * 이 경로로 적립된 주문(선점 줄 있음)에만 걸린다 — 이용권·숙소 소개비는 그대로.
 * 표를 못 만들면 빈 문자열(종전 동작) — 없는 표를 참조해 **성숙 전체가 멈추는** 것보다 낫다.
 */
export async function shippingDeliveredGateSql(DB: D1Database, table = 'influencer_attributions'): Promise<string> {
  try {
    await ensureClaims(DB)
    const ok = await DB.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'shipping_referral_claims'").first()
    if (!ok) return ''
  } catch { return '' }
  return `AND NOT EXISTS (SELECT 1 FROM shipping_referral_claims sc JOIN orders so ON so.id = sc.order_id
      WHERE sc.order_id = ${table}.order_id
        AND NOT (UPPER(COALESCE(so.status, '')) IN ('DONE', 'CONFIRMED')
                 OR (so.delivered_at IS NOT NULL AND datetime(so.delivered_at, '+${SHIPPING_RETURN_WINDOW_DAYS} days') <= datetime('now'))))`
}
