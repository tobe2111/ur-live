/**
 * 💳 교환권(`deal_only=1`) 카드 구매 판정 — 2026-12-23 대표 *"교환권은 카드로도 살 수 있게 해줘"*.
 *
 * ## 왜 바로 안 열고 조건을 다는가
 * ① 라이브 교환권 2,260개 중 2,065개(91%)가 정가 그대로이고, 판매가 = KT 공급가 × (1 + 마진 0%)다.
 *    여기에 카드 수수료가 붙으면 **팔 때마다 손해**다. ⇒ 상품마다 남는 돈을 계산해 0 이상일 때만 판다.
 * ② 훔친 카드로 기프티콘을 사서 되파는 것이 가장 흔한 카드 사기다. ⇒ 한 번·하루 한도.
 * ③ 백화점·주유 상품권처럼 돈과 같은 것은 카드로 팔지 않는다.
 * ④ KT 선불 잔액이 모자라면 돈만 받고 못 보낸다. ⇒ 청구 **전에** 잔액과 휴대폰 번호를 본다.
 *
 * 모든 판정은 청구 전에만 한다(`/join` 과 `/confirm-toss` 가 같은 함수). 모르면 팔지 않는다(fail-closed).
 * 스위치 `exchange_voucher_card_enabled`(기본 OFF). 시험 계정은 스위치와 마진 조건만 건너뛴다.
 *
 * ⚠️ 못 막는 것: KT 와의 계약이 카드 직접 판매를 허용하는지(사람이 확인) · 실제 카드 승인.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { DEFAULT_PG_RESERVE_PCT } from '../../../worker/utils/commission-budget'

export const EXCHANGE_CARD_MAX_PER_ORDER = 50_000
export const EXCHANGE_CARD_MAX_PER_DAY = 100_000
/** 설정 행이 없을 때의 시험 계정 = 대표 본인 계정. */
export const EXCHANGE_CARD_TEST_USER_DEFAULT = '3'

const CASH_LIKE_CATEGORY = new Set(['백화점상품권', '마트상품권', '주유상품권', '기타상품권'])
/** 돈처럼 쓰거나 되팔 수 있는 것 — 분류가 빠져 있어도 이름으로 한 번 더 막는다. */
export function isCashLikeVoucher(p: { name?: string | null; category?: string | null }): boolean {
  return CASH_LIKE_CATEGORY.has(String(p.category ?? '').trim()) || /상품권|기프트\s*카드|e\s*카드|포인트|선불|충전/i.test(String(p.name ?? ''))
}

/** 한 장을 카드로 팔았을 때 남는 돈(원). 원가를 모르면 -Infinity(팔지 않는다). */
export function exchangeCardMarginKrw(o: { price: number; ktPrice: number; purchaseDiscountPct: number; pgPct: number }): number {
  if (!(o.price > 0) || !(o.ktPrice > 0)) return -Infinity
  const cost = Math.ceil(o.ktPrice * (1 - o.purchaseDiscountPct / 100))
  return o.price - cost - Math.ceil(o.price * (o.pgPct / 100))
}

const pct = (raw: string | undefined, fallback: number, max: number) => {
  if (raw == null || raw.trim() === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 && n <= max ? n : fallback
}

interface Row { id: number; name: string; category: string | null; price: number; deal_only: number | null; kt_code: string | null; auto_send: number | null; kt_price: number | null }

async function load(DB: D1Database, productId: number | string) {
  const p = await DB.prepare(
    `SELECT p.id, p.name, p.category, p.price, p.deal_only, p.kt_alpha_gift_code AS kt_code, p.auto_voucher_send AS auto_send,
            (SELECT gc.real_price FROM gift_catalog gc WHERE gc.gift_code = p.kt_alpha_gift_code LIMIT 1) AS kt_price
       FROM products p WHERE p.id = ? AND p.is_active = 1`,
  ).bind(Number(productId)).first<Row>()
  const { results } = await DB.prepare(
    "SELECT key, value FROM platform_settings WHERE key IN ('exchange_voucher_card_enabled','exchange_voucher_card_test_user','kt_alpha_purchase_discount_pct','pg_reserve_pct','kt_alpha_user_id')",
  ).all<{ key: string; value: string }>()
  const s = Object.fromEntries((results ?? []).map(r => [r.key, String(r.value ?? '')])) as Record<string, string | undefined>
  return { p, s }
}

function sellable(p: Row): boolean {
  return Number(p.deal_only) === 1 && !!p.kt_code && Number(p.auto_send) === 1 && !isCashLikeVoucher(p)
}
function marginOf(p: Row, s: Record<string, string | undefined>): number {
  return exchangeCardMarginKrw({
    price: Number(p.price), ktPrice: Number(p.kt_price),
    purchaseDiscountPct: pct(s.kt_alpha_purchase_discount_pct, 0, 50), pgPct: pct(s.pg_reserve_pct, DEFAULT_PG_RESERVE_PCT, 20),
  })
}

/** 상세 화면에 카드 버튼을 보일지(모두에게 같은 값 — 캐시되는 응답이라 사람별 판정을 넣지 않는다). */
export async function isExchangeCardOpen(DB: D1Database, productId: number | string): Promise<boolean> {
  try {
    const { p, s } = await load(DB, productId)
    return !!p && s.exchange_voucher_card_enabled === 'true' && sellable(p) && Number(p.price) <= EXCHANGE_CARD_MAX_PER_ORDER && marginOf(p, s) >= 0
  } catch { return false }
}

export type ExchangeCardBlock = { status: 400 | 403 | 503; error: string; code: string }
type BalanceFn = (ktUserId: string) => Promise<number>

/** 청구 전 판정. 교환권이 아니면 null(다른 상품은 이 규칙과 무관). 막아야 하면 사유. */
export async function checkExchangeCard(
  DB: D1Database, o: { productId: number | string; userId: string | number; qty: number; balance: BalanceFn; paymentKey?: string },
): Promise<ExchangeCardBlock | null> {
  const closed: ExchangeCardBlock = { status: 400, error: '이 교환권은 딜로만 살 수 있어요', code: 'EXCHANGE_CARD_CLOSED' }
  const later: ExchangeCardBlock = { status: 503, error: '지금은 카드로 살 수 없어요. 잠시 뒤 다시 시도해 주세요', code: 'EXCHANGE_CARD_UNAVAILABLE' }
  try {
    const { p, s } = await load(DB, o.productId)
    if (!p) return null
    if (Number(p.deal_only) !== 1) return null
    // 이미 결제가 끝난 건의 새로고침 — 여기서 막으면 돈을 낸 손님이 실패 화면을 본다. 뒤의 멱등 가드가 같은 주문을 돌려준다.
    if (o.paymentKey && await DB.prepare('SELECT 1 AS x FROM orders WHERE payment_key = ? AND user_id = ? LIMIT 1').bind(o.paymentKey, String(o.userId)).first()) return null
    if (!sellable(p)) return closed
    const testUser = s.exchange_voucher_card_test_user ?? EXCHANGE_CARD_TEST_USER_DEFAULT
    const isTester = testUser !== '' && String(o.userId) === testUser
    if (!isTester && !(s.exchange_voucher_card_enabled === 'true' && marginOf(p, s) >= 0)) return closed

    const amount = Number(p.price) * o.qty
    if (amount > EXCHANGE_CARD_MAX_PER_ORDER) return { status: 400, error: '교환권은 카드로 한 번에 5만원까지 살 수 있어요', code: 'EXCHANGE_CARD_LIMIT' }
    const day = await DB.prepare(
      `SELECT COALESCE(SUM(oi.subtotal), 0) AS n FROM orders o JOIN order_items oi ON oi.order_id = o.id JOIN products p ON p.id = oi.product_id
        WHERE o.user_id = ? AND o.payment_method = 'toss' AND p.deal_only = 1 AND o.created_at > datetime('now', '-1 day')`,
    ).bind(String(o.userId)).first<{ n: number }>()
    if (Number(day?.n ?? 0) + amount > EXCHANGE_CARD_MAX_PER_DAY) return { status: 400, error: '교환권은 카드로 하루 10만원까지 살 수 있어요', code: 'EXCHANGE_CARD_LIMIT' }

    const u = await DB.prepare('SELECT phone FROM users WHERE id = ?').bind(o.userId).first<{ phone: string | null }>()
    if (!/^01\d{8,9}$/.test(String(u?.phone ?? '').replace(/\D/g, ''))) {
      return { status: 400, error: '교환권을 받을 휴대폰 번호를 먼저 등록해 주세요', code: 'PHONE_REQUIRED' }
    }
    if (!s.kt_alpha_user_id) return later
    return (await o.balance(s.kt_alpha_user_id)) >= Number(p.kt_price || p.price) * o.qty ? null : later
  } catch (err) {
    console.error('[exchange-card] 판정 실패(팔지 않음)', String((err as Error)?.message).slice(0, 200))
    return later
  }
}
