/**
 * 🎟️👤 인플루언서별 전용 특가 — 상품 하나에 소개자마다 다른 특가·기간 (2026-12-13 대표 *"이것도 인플루언서마다 되게끔
 * 해야하지 않을까?"* → *"모두 해줘. 기존 유어딜 시스템에서 가져올 수 있는 것들 다 해줘"*)
 *
 * ## 왜 필요한가
 * 공구 세션(`gb-session.ts`)은 **상품당 하나**다. 매장이 "A 인플루언서 팔로워에겐 19,900원, B 에겐 21,900원" 처럼
 * 사람마다 다른 특가를 줄 방법이 없었다(링크 전용 세션도 *모든* 소개 링크에 같은 가격).
 *
 * ## 무엇을 하나 (규칙을 새로 쓰지 않는다)
 * - 검증 = `validateGbSession`(어드민 조종석·셀러 공구와 **같은 함수**) — 특가 < 상시가, 마감 필수, 마감 > 시작.
 * - 상태 = `resolveGbStatus`(같은 시각 판정).
 * - 적용 = `loadGbOrderPricing`(주문·견적·배송 공구 화면이 쓰는 한 자리)이 소개자 id 를 받아 **일반 공구가와 전용가 중
 *   낮은 값**을 쓴다. 가격을 **낮추기만** 한다(상시가보다 낮을 때만 적용) — 올리는 방향은 구조적으로 없다.
 * - 소개자 = 주문의 소개 링크(`?ref` · `affiliate_ref` 쿠키)와 같은 값. 자기 자신 링크는 적용하지 않는다(호출부).
 *
 * ⚠️ 머니 경로: 청구 단가를 바꾼다(낮추는 방향만). 저장은 매장(소유권 확인)·어드민만.
 * 가드: `src/tests/unit/gb-influencer-sessions-2026-12-13.test.ts`.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { validateGbSession, resolveGbStatus, type GbSession } from '../../shared/gb-session'
import { chunkForBinds } from '../../shared/db/d1-binds'

export interface InfluencerSession {
  productId: number
  influencerId: string
  price: number
  startAt: string | null
  deadline: string
}

/** 소개자 id 모양 — users.id 는 숫자·문자 섞여 있다(카카오 등). */
export const INFLUENCER_REF_RE = /^[a-zA-Z0-9_\-:]{1,64}$/
/** 한 상품에 걸 수 있는 전용 특가 수(조회 비용·실수 방지). */
export const MAX_INFLUENCER_SESSIONS_PER_PRODUCT = 50

const _ensured = new WeakSet<object>()
export async function ensureInfluencerSessions(DB: D1Database): Promise<void> {
  if (_ensured.has(DB)) return
  _ensured.add(DB)
  await DB.prepare(`CREATE TABLE IF NOT EXISTS gb_influencer_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    influencer_id TEXT NOT NULL,
    price INTEGER NOT NULL,
    start_at TEXT,
    deadline TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(product_id, influencer_id)
  )`).run().catch(() => null)
  await DB.prepare('CREATE INDEX IF NOT EXISTS idx_gb_inf_sessions_inf ON gb_influencer_sessions(influencer_id)').run().catch(() => null)
}

/** 전용 특가를 공구 세션 모양으로 — 검증·상태 판정을 공구와 같은 함수로 하기 위해. 링크 전용(소개 링크로만). */
export function toGbSession(s: Pick<InfluencerSession, 'price' | 'startAt' | 'deadline'>): GbSession {
  return { mode: s.startAt ? 'scheduled' : 'live', price: s.price, startAt: s.startAt, deadline: s.deadline, linkOnly: true, promoPct: null }
}

export function validateInfluencerSession(s: Pick<InfluencerSession, 'influencerId' | 'price' | 'startAt' | 'deadline'>, listPrice: number): { ok: boolean; error?: string } {
  if (!s.influencerId || !INFLUENCER_REF_RE.test(s.influencerId)) return { ok: false, error: '인플루언서를 골라주세요.' }
  return validateGbSession(toGbSession(s), listPrice)
}

/** 지금 이 전용 특가가 살아 있는가(시작 ≤ 지금 ≤ 마감). */
export function isInfluencerSessionLive(s: Pick<InfluencerSession, 'price' | 'startAt' | 'deadline'>, nowMs: number): boolean {
  return resolveGbStatus(toGbSession(s), nowMs) === 'live'
}

type Row = { product_id: number; influencer_id: string; price: number; start_at: string | null; deadline: string }
const toSession = (r: Row): InfluencerSession => ({
  productId: Number(r.product_id), influencerId: String(r.influencer_id), price: Number(r.price), startAt: r.start_at || null, deadline: String(r.deadline),
})

/** 한 상품의 전용 특가 목록(이름 포함) — 매장·어드민 화면용. */
export async function listInfluencerSessions(DB: D1Database, productId: number): Promise<Array<InfluencerSession & { name: string | null; live: boolean }>> {
  await ensureInfluencerSessions(DB)
  const { results = [] } = await DB.prepare(
    `SELECT s.product_id, s.influencer_id, s.price, s.start_at, s.deadline, u.name AS name
       FROM gb_influencer_sessions s LEFT JOIN users u ON CAST(u.id AS TEXT) = s.influencer_id
      WHERE s.product_id = ? ORDER BY s.deadline DESC LIMIT ?`,
  ).bind(productId, MAX_INFLUENCER_SESSIONS_PER_PRODUCT).all<Row & { name: string | null }>().catch(() => ({ results: [] as Array<Row & { name: string | null }> }))
  const now = Date.now()
  return results.map((r) => { const s = toSession(r); return { ...s, name: r.name ?? null, live: isInfluencerSessionLive(s, now) } })
}

/** 저장(같은 상품·같은 인플루언서면 덮어쓴다). 검증은 호출 전에 `validateInfluencerSession`. */
export async function upsertInfluencerSession(DB: D1Database, s: InfluencerSession, createdBy: string): Promise<{ ok: boolean; error?: string }> {
  await ensureInfluencerSessions(DB)
  const cnt = await DB.prepare('SELECT COUNT(*) AS n FROM gb_influencer_sessions WHERE product_id = ? AND influencer_id != ?')
    .bind(s.productId, s.influencerId).first<{ n: number }>().catch(() => ({ n: 0 }))
  if (Number(cnt?.n || 0) >= MAX_INFLUENCER_SESSIONS_PER_PRODUCT) return { ok: false, error: `한 상품에 전용 특가는 ${MAX_INFLUENCER_SESSIONS_PER_PRODUCT}개까지입니다.` }
  await DB.prepare(
    `INSERT INTO gb_influencer_sessions (product_id, influencer_id, price, start_at, deadline, created_by)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(product_id, influencer_id) DO UPDATE SET price = excluded.price, start_at = excluded.start_at,
       deadline = excluded.deadline, created_by = excluded.created_by, updated_at = datetime('now')`,
  ).bind(s.productId, s.influencerId, Math.floor(s.price), s.startAt, s.deadline, createdBy).run()
  return { ok: true }
}

export async function deleteInfluencerSession(DB: D1Database, productId: number, influencerId: string): Promise<boolean> {
  await ensureInfluencerSessions(DB)
  const r = await DB.prepare('DELETE FROM gb_influencer_sessions WHERE product_id = ? AND influencer_id = ?')
    .bind(productId, influencerId).run().catch(() => null)
  return Number(r?.meta?.changes ?? 0) > 0
}

/**
 * 주문 상품들 × 이 소개자 → **지금 살아 있는** 전용 특가(상품 id → 가격). 배치 1회.
 * 소개자가 없거나 모양이 틀리면 빈 Map(조회 0). 조회 실패도 빈 Map(상시가 — 과금 보호 방향).
 */
export async function getLiveInfluencerPrices(DB: D1Database, productIds: number[], refId: string | null | undefined, nowMs: number = Date.now()): Promise<Map<number, number>> {
  const out = new Map<number, number>()
  const ref = String(refId || '').trim()
  const ids = [...new Set(productIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))]
  if (!ref || !INFLUENCER_REF_RE.test(ref) || ids.length === 0) return out
  try {
    await ensureInfluencerSessions(DB)
    // D1 바인딩 한도(100) — 소개자 id 1개를 뺀 크기로 나눠 묻는다.
    for (const part of chunkForBinds(ids, 1)) {
      const { results = [] } = await DB.prepare(
        `SELECT product_id, influencer_id, price, start_at, deadline FROM gb_influencer_sessions WHERE influencer_id = ? AND product_id IN (${part.map(() => '?').join(',')})`,
      ).bind(ref, ...part).all<Row>()
      for (const r of results) {
        const s = toSession(r)
        if (s.price > 0 && isInfluencerSessionLive(s, nowMs)) out.set(s.productId, s.price)
      }
    }
  } catch { /* 상시가로 진행 */ }
  return out
}

/** 한 상품 × 한 소개자의 **지금 살아 있는** 전용 특가(없으면 null) — 상세 화면 배너의 마감 표시용. */
export async function getLiveInfluencerSession(DB: D1Database, productId: number, refId: string | null | undefined, nowMs: number = Date.now()): Promise<InfluencerSession | null> {
  const ref = String(refId || '').trim()
  if (!ref || !INFLUENCER_REF_RE.test(ref) || !(productId > 0)) return null
  try {
    await ensureInfluencerSessions(DB)
    const r = await DB.prepare('SELECT product_id, influencer_id, price, start_at, deadline FROM gb_influencer_sessions WHERE product_id = ? AND influencer_id = ?')
      .bind(productId, ref).first<Row>()
    if (!r) return null
    const s = toSession(r)
    return s.price > 0 && isInfluencerSessionLive(s, nowMs) ? s : null
  } catch { return null }
}
