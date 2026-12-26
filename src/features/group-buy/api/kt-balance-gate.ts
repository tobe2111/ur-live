/**
 * 🔋 KT 충전 잔액이 모자라면 교환권을 팔지 않는다 (2026-12-24 대표 "남은 것 둘 다 고쳐줘").
 *
 * 교환권은 KT 에 미리 충전해 둔 돈으로 보낸다. 잔액이 20원인데도 딜로 사는 두 길(`/join` · `/api/points/pay`)은 이를 안 봐서
 * **딜은 빠지고 쿠폰은 못 가는** 상태였다. 카드로 사는 길만 막고 있었다(`exchange-card.ts`).
 *
 * - 차감 **전에** KT 에 지금 잔액을 묻는다. 물은 값은 저장해 화면과 어드민이 같이 본다.
 * - 충전하면 스스로 다시 열린다: 살 때마다 새로 묻고, 멈춘 화면은 `/voucher-open/:id` 로 다시 묻는다. 켜고 끌 스위치가 없다.
 * - KT 가 답을 안 하면 마지막으로 안 잔액으로 판단하고, 그것도 없으면 팔지 않는다.
 *
 * ⚠️ 못 막는 것: 거의 같은 순간에 두 사람이 마지막 잔액을 나눠 쓰는 것. 늦은 쪽은 발송이 실패하고 되살리기 작업이 다시 보낸다.
 */
import type { D1Database } from '@cloudflare/workers-types'

const BALANCE_KEY = 'kt_alpha_biz_money_balance'
const CHECKED_KEY = 'kt_alpha_biz_money_check_at'
/** 멈춘 화면이 다시 물을 때 KT 를 부르는 최소 간격. */
export const KT_RECHECK_MS = 60_000
const KT_TIMEOUT_MS = 5_000

export const VOUCHER_PAUSED = { success: false, error: '지금은 이 교환권을 살 수 없어요. 딜은 빠지지 않았어요', code: 'VOUCHER_PAUSED' } as const

type Env = { DB: D1Database }
export interface KtLine { productId: number | string; qty: number }

/** 상품별로 한 장 보내는 데 드는 KT 잔액. KT 가 보내는 교환권만 담긴다. */
async function ktCosts(DB: D1Database, ids: ReadonlyArray<number>): Promise<Map<number, number>> {
  const { results } = await DB.prepare(
    `SELECT p.id, COALESCE((SELECT gc.real_price FROM gift_catalog gc WHERE gc.gift_code = p.kt_alpha_gift_code LIMIT 1), p.price) AS cost
       FROM products p WHERE p.id IN (SELECT value FROM json_each(?)) AND p.kt_alpha_gift_code IS NOT NULL AND p.auto_voucher_send = 1`,
  ).bind(JSON.stringify(ids)).all<{ id: number; cost: number }>()
  return new Map((results ?? []).map((r) => [Number(r.id), Number(r.cost)]))
}

/** 이 상품들을 보내는 데 KT 잔액이 얼마 드는가. KT 가 보내는 교환권이 아니면 0. */
export async function ktNeedKrw(DB: D1Database, lines: ReadonlyArray<KtLine>): Promise<number> {
  const qty = new Map<number, number>()
  for (const l of lines) qty.set(Number(l.productId), (qty.get(Number(l.productId)) ?? 0) + Number(l.qty))
  const ids = [...qty.keys()].filter(Number.isInteger)
  if (!ids.length) return 0
  return [...await ktCosts(DB, ids)].reduce((sum, [id, cost]) => sum + cost * (qty.get(id) ?? 0), 0)
}

async function saved(DB: D1Database): Promise<{ balance: number | null; checkedMs: number; userId: string }> {
  const { results } = await DB.prepare(
    `SELECT key, value FROM platform_settings WHERE key IN ('${BALANCE_KEY}', '${CHECKED_KEY}', 'kt_alpha_user_id')`,
  ).all<{ key: string; value: string }>()
  const m = new Map((results ?? []).map((r) => [r.key, String(r.value ?? '')]))
  const raw = m.get(BALANCE_KEY)
  const n = raw ? Number(raw) : NaN
  const at = Date.parse(`${(m.get(CHECKED_KEY) ?? '').replace(' ', 'T')}Z`)
  return { balance: Number.isFinite(n) ? n : null, checkedMs: Number.isFinite(at) ? at : 0, userId: m.get('kt_alpha_user_id') ?? '' }
}

/** 지금 잔액. `maxAgeMs` 안에 물은 값이 있으면 그것을 쓴다. 모르면 null. */
async function currentBalance(env: Env, maxAgeMs: number): Promise<number | null> {
  const s = await saved(env.DB)
  if (s.balance != null && Date.now() - s.checkedMs < maxAgeMs) return s.balance
  if (!s.userId) return null
  try {
    const { getBizMoneyBalance } = await import('../../../worker/utils/giftishow-api')
    let timer: ReturnType<typeof setTimeout> | undefined
    const { balance } = await Promise.race([
      getBizMoneyBalance(env as never, s.userId),
      new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('KT 잔액 조회 시간 초과')), KT_TIMEOUT_MS) }),
    ]).finally(() => { if (timer) clearTimeout(timer) })
    const put = "INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    await env.DB.batch([
      env.DB.prepare(put).bind(BALANCE_KEY, String(balance)),
      env.DB.prepare(put).bind(CHECKED_KEY, new Date().toISOString().slice(0, 19).replace('T', ' ')),
    ]).catch((e) => console.error('[kt-balance] 저장 실패', String(e).slice(0, 200)))
    return balance
  } catch (e) {
    console.error('[kt-balance] 조회 실패', String((e as Error)?.message).slice(0, 200))
    return s.balance
  }
}

/** 이 상품들을 지금 보낼 수 있는가. 돈이나 딜을 빼기 **전에** 부른다. */
export async function canSendKt(env: Env, lines: ReadonlyArray<KtLine>, maxAgeMs = 0): Promise<boolean> {
  const need = await ktNeedKrw(env.DB, lines)
  if (need <= 0) return true
  const balance = await currentBalance(env, maxAgeMs)
  return balance != null && balance >= need
}

/** 상세 응답에 실을 표시 — 마지막으로 안 잔액만 본다(캐시되는 응답이라 KT 를 부르지 않는다). 모르면 멈췄다고 하지 않는다. */
export async function isKtPaused(DB: D1Database, productId: number | string): Promise<boolean> {
  try {
    const [need, s] = await Promise.all([ktNeedKrw(DB, [{ productId, qty: 1 }]), saved(DB)])
    return need > 0 && s.balance != null && s.balance < need
  } catch { return false }
}

/**
 * 목록의 줄마다 지금 못 사는 교환권에 `kt_paused` 를 붙인다 (2026-12-26). 종전엔 상세의 버튼까지 가야 품절인 줄 알았다.
 * `isKtPaused` 와 같은 기준이고 KT 를 부르지 않는다. 못 읽으면 표시 없이 그대로 준다.
 */
export async function markKtPaused<T extends { id: number | string }>(DB: D1Database, rows: T[]): Promise<T[]> {
  if (!rows.length) return rows
  try {
    const { balance } = await saved(DB)
    if (balance == null) return rows
    const costs = await ktCosts(DB, rows.map((r) => Number(r.id)).filter(Number.isInteger))
    return rows.map((r) => (costs.get(Number(r.id)) ?? 0) > balance ? { ...r, kt_paused: true } : r)
  } catch { return rows }
}

/** 운영 메일에 넣을 한 줄. 가장 싼 교환권도 못 보낼 만큼 비었을 때만 말한다. */
export async function ktStoppedLine(DB: D1Database): Promise<string | null> {
  const [{ balance }, r] = await Promise.all([saved(DB), DB.prepare(
    `SELECT COUNT(*) AS n, MIN(price) AS low FROM products WHERE is_active = 1 AND deal_only = 1 AND kt_alpha_gift_code IS NOT NULL AND auto_voucher_send = 1`,
  ).first<{ n: number; low: number }>()])
  if (balance == null || !r?.n || balance >= Number(r.low)) return null
  return `🔴 교환권 판매 멈춤: KT 충전 잔액 ${balance.toLocaleString()}원 — 기프티쇼에서 충전하면 저절로 다시 팔려요`
}
