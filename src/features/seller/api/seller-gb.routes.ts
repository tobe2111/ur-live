/**
 * 🎟️ **운영자가 직접 공구를 연다** — 셀러용 공구 설정 (세션 ③-b, O5)
 *
 * `gb-cockpit`(공구 조종석)은 **어드민 전용**(`requireAdmin`)이라, 운영자가 자기 상품의
 * **공구가·마감을 스스로 못 정한다.** 3분 등록 폼을 만들어도 그 다음 칸이 막혀 있으면 소용없다.
 *
 * ## 🔴 이 파일이 지키는 것
 * ① **소유권** — `products.seller_id === 인증된 셀러` 인 상품만. 남의 상품 공구를 못 건드린다(IDOR).
 * ② **검증 SSOT 재사용** — `validateGbSession`(shared/gb-session) 그대로. 어드민 조종석과 **같은 규칙**이라
 *    경로에 따라 통과 기준이 갈리지 않는다. 특히 **공구가 < 상시가** 강제 — 가격을 올리는 방향은 막힌다.
 * ③ **저장도 SSOT** — `saveGbSession`(product_supply_meta upsert). 새 저장 경로를 만들지 않는다.
 *
 * ⚠️ **머니 무접촉**: 이 파일은 값 저장뿐이고 결제/정산/커미션 로직을 건드리지 않는다.
 *   🔴 **2026-08-11 정정** — 여기 오래 적혀 있던 *"적용은 `gb_engine_enabled` 게이트 뒤"* 는 **사실이 아니었다.**
 *   저장한 공구가는 `order.routes` 에서 **게이트 없이 곧바로 청구 단가**가 된다(2026-07-29 배선).
 *   되돌릴 손잡이는 별도 킬스위치 `platform_settings.gb_pricing_enabled`(기본 ON, `'false'` 로 끔) 다.
 */
import { Hono } from 'hono'
import { verifyLogin as verify } from '../../../worker/utils/login-token-policy'
import type { JWTPayload } from 'hono/utils/jwt/types'
import type { D1Database } from '@cloudflare/workers-types'
import type { Env } from '../../../worker/types/env'
import { intParam } from '../../../shared/pagination'
import { getGbSession, saveGbSession } from '../../../worker/utils/gb-session-store'
import { validateGbSession, resolveGbStatus, type GbSession, type GbMode } from '../../../shared/gb-session'
import { parsePickup, pickupToMeta, validatePickup, type PickupInfo } from '../../../shared/pickup'
import { getSupplyMeta, setSupplyMeta } from '../../../worker/utils/product-supply-meta'
import { safeError } from '../../../worker/utils/safe-error'
import { rateLimit } from '../../../worker/middleware/rate-limit'
import { isMallSlugCandidate } from '../../../shared/mall/resolve'
import { ensureMallApplications, pendingApplication } from '../../../worker/utils/mall-applications'
import { SELLER_PENDING_APPROVAL } from '../../../worker/utils/seller-approval-gate'
import { isSeatableStoreStatus } from '../../../shared/seller-status'
import { listInfluencerSessions, upsertInfluencerSession, deleteInfluencerSession, validateInfluencerSession } from '../../../worker/utils/gb-influencer-sessions'
import { findActiveDealsForSeller } from '../../../worker/utils/influencer-deal'
import { SEARCH_HIDDEN_META_KEY, isSearchHidden } from '../../../shared/search-visibility'
import { notShippingProductSql } from '../../../shared/shipping-deals-sql'

const app = new Hono<{ Bindings: Env }>()
const MODES: readonly GbMode[] = ['off', 'scheduled', 'live', 'ended']

/**
 * 인증 + **활성 셀러** 확인. 정지·반려된 셀러의 토큰은 여전히 서명이 유효하므로
 * DB status 를 함께 본다(`seller-orders.routes` 의 `getActiveSellerId` 와 같은 방침).
 *
 * 🪑 2026-10-10 (대표 *"전수조사 … 가장 이상적으로 모두 고쳐줘"*): 종전엔 승인 전 매장에도
 *   **401** 을 줬다. 클라 인터셉터는 셀러 화면에서 401 을 *"세션 만료"* 로 읽어 **좌석 토큰을 지우고
 *   셀러 로그인으로 내던진다** — 승인 대기 매장이 셀러 홈(`/seller`)에 들어가는 순간 첫 화면의
 *   '운영자 문의' 칸(`/support-contact`)이 이 401 을 받아 **로그아웃**됐다. 2026-10-07 에
 *   `/seller/orders` 에서 고친 것과 같은 클래스이고(`seller-approval-gate.ts` 머리말), 이 파일만 빠져 있었다.
 *   ⇒ 401 은 **"누구인지 모르겠다"** 일 때만. 토큰은 멀쩡한데 승인 전이면 **403 + `SELLER_PENDING_APPROVAL`**.
 *   권한은 넓히지 않는다 — 몰·공구 설정은 여전히 승인 매장만(문의처 안내만 좌석이면 연다).
 */
type GbSeat =
  | { ok: true; sellerId: number }
  | { ok: false; status: 401 | 403; body: Record<string, unknown> }

export async function gbSeat(
  DB: D1Database, auth: string | undefined, jwtSecret: string,
  opts: { allowUnapproved?: boolean } = {},
): Promise<GbSeat> {
  const unauth: GbSeat = { ok: false, status: 401, body: { success: false, error: 'Unauthorized' } }
  if (!auth || !auth.startsWith('Bearer ')) return unauth
  let raw: string | number | undefined
  try {
    const payload = await verify(auth.substring(7), jwtSecret, 'HS256') as JWTPayload & { seller_id?: number | string }
    raw = payload.seller_id
  } catch { return unauth }
  const id = Number(raw)
  if (!Number.isFinite(id) || id <= 0) return unauth
  const row = await DB.prepare(
    "SELECT status, CASE WHEN status IN ('approved', 'active') AND is_active = 1 THEN 1 ELSE 0 END AS approved FROM sellers WHERE id = ?"
  ).bind(id).first<{ status: string | null; approved: number }>().catch(() => null)
  if (!row) return unauth
  if (Number(row.approved) === 1) return { ok: true, sellerId: id }
  // 좌석에 앉을 수 있는 상태(대기·반려)면 안내성 조회는 연다. 정지·미지는 아니다.
  if (opts.allowUnapproved && isSeatableStoreStatus(row.status)) return { ok: true, sellerId: id }
  return { ok: false, status: 403, body: { ...SELLER_PENDING_APPROVAL } }
}

/**
 * 🔴 **소유권 확인** — 이 상품이 그 셀러의 것인가.
 * `WHERE id = ? AND seller_id = ?` 로 **쿼리에서** 거른다. 조회 후 애플리케이션에서 비교하면
 * 한 번만 빠뜨려도 남의 상품이 통과한다.
 */
async function ownedProduct(DB: D1Database, productId: number, sellerId: number, includePaused = false) {
  return DB.prepare(`SELECT id, price FROM products WHERE id = ? AND seller_id = ?${includePaused ? '' : ' AND is_active = 1'}`)
    .bind(productId, sellerId).first<{ id: number; price: number }>().catch(() => null)
}

// ── 🔴 정적 경로는 `/:id` **앞에** 둔다 ───────────────────────────────────────
//   Hono 는 **등록 순서대로** 매칭한다(실측: `/:id` 를 먼저 걸면 `/support-contact` 가
//   `id='support-contact'` 로 삼켜진다 → `intParam` 이 0 → 400). React Router 처럼
//   "더 구체적인 경로가 이긴다" 가 **아니다.** 아래 두 라우트가 여기 있는 이유다.

// ── GET /mall — 내 가게(운영자 몰) 주소 ───────────────────────────────────────
/**
 * 🏪 2026-08-12: 운영자가 **자기 링크를 몰랐다.** 상품을 올려도 `urdeal.kr/{슬러그}` 가 어디에도
 * 안 보여 카톡에 뿌릴 수가 없었다(운영자 화면 전체에 `mall_slug` 참조 0건이었다).
 * 그리고 몰 연결이 안 된 셀러의 상품은 **조용히 본진 몰(id 1)으로** 들어간다
 * (`mallIdForSeller` 기본값) — 운영자는 등록했는데 자기 가게에 안 뜨고, 왜인지 알 방법도 없었다.
 * ⇒ 연결됐으면 슬러그를, 아니면 `linked:false` 를 돌려준다. **모르는 채로 두지 않는다.**
 */
app.get('/mall', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const sellerId = seat.sellerId
    const row = await c.env.DB.prepare(
      `SELECT m.slug AS slug, COALESCE(NULLIF(TRIM(m.brand_name), ''), m.name) AS name
         FROM sellers s JOIN wholesale_malls m ON m.id = s.mall_id
        WHERE s.id = ? AND COALESCE(m.consumer_path, 0) = 1 AND COALESCE(m.active, 1) = 1`,
    ).bind(sellerId).first<{ slug: string; name: string }>().catch(() => null)
    // 🔴 본진 몰(id 1)·미연결·도매몰은 전부 `linked:false` — 소비자 경로로 열리는 몰만 "내 가게"다.
    const pending = row?.slug ? null : await pendingApplication(c.env.DB, sellerId)
    return c.json({
      success: true, linked: !!row?.slug, slug: row?.slug ?? null, name: row?.name ?? null,
      pending: pending ? { slug: pending.slug, name: pending.name, created_at: pending.created_at } : null,
    })
  } catch (err) {
    return safeError(c, err, '가게 정보를 불러오지 못했습니다', '[seller-gb]')
  }
})

// ── POST /mall/apply — 가게 개설 신청 ─────────────────────────────────────────
/**
 * 🏪 2026-08-12 최소안: 운영자가 **신청**하고 어드민이 **승인만** 한다.
 * 🔴 신청은 **아무것도 만들지 않는다** — 슬러그는 `urdeal.kr/{슬러그}` 라는 영구 주소이고,
 *   예약어와 충돌하면 소비자 라우트가 통째로 죽는다. 사람이 한 번 보는 단계를 남긴다.
 */
app.post('/mall/apply', rateLimit({ action: 'seller-mall-apply', max: 5, windowSec: 3600 }), async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const sellerId = seat.sellerId
    await ensureMallApplications(c.env.DB)

    const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>))
    const slug = String(b.slug ?? '').trim().toLowerCase()
    const name = String(b.name ?? '').trim().slice(0, 60)
    // 🔴 예약어·문법은 소비자 라우트와 **같은 SSOT** 로 본다. 여기서 갈리면 승인 시점에야 터진다.
    if (!isMallSlugCandidate(slug)) {
      return c.json({ success: false, error: '주소는 영문 소문자·숫자·하이픈 3~30자여야 하고, 예약된 주소는 쓸 수 없습니다' }, 400)
    }
    if (!name) return c.json({ success: false, error: '가게 이름을 입력해주세요' }, 400)

    // 이미 연결된 셀러는 신청 불가 — 가게가 둘이 되면 상품이 어디로 갈지 모호해진다.
    const linked = await c.env.DB.prepare(
      'SELECT 1 AS hit FROM sellers s JOIN wholesale_malls m ON m.id = s.mall_id WHERE s.id = ? AND COALESCE(m.consumer_path, 0) = 1',
    ).bind(sellerId).first().catch(() => null)
    if (linked) return c.json({ success: false, error: '이미 가게가 열려 있습니다' }, 409)

    // 슬러그 선점 확인(친절한 메시지 — 최종 판정은 승인 시점에 한 번 더 한다).
    const taken = await c.env.DB.prepare('SELECT 1 AS hit FROM wholesale_malls WHERE slug = ?').bind(slug).first().catch(() => null)
    if (taken) return c.json({ success: false, error: '이미 사용 중인 주소입니다' }, 409)

    // partial UNIQUE(seller_id WHERE status='pending')가 동시 신청을 막는다 — 실패는 곧 "이미 대기 중".
    const ins = await c.env.DB.prepare(
      "INSERT INTO mall_applications (seller_id, slug, name, status) VALUES (?, ?, ?, 'pending')",
    ).bind(sellerId, slug, name).run().catch(() => null)
    if (!ins?.meta?.last_row_id) return c.json({ success: false, error: '이미 심사 중인 신청이 있습니다' }, 409)
    return c.json({ success: true, id: Number(ins.meta.last_row_id) })
  } catch (err) {
    return safeError(c, err, '신청 처리 중 오류가 발생했습니다', '[seller-gb]')
  }
})

/**
 * ── GET /support-contact — ☎️ 운영자 문의처 (체크리스트 O9 · X8 확정 ⓒ) ──────────────
 *
 * 대표 확정은 *"파일럿은 대표 연락처"* 인데 **표시할 곳이 없어** O9 가 🔴 로 남아 있었다.
 * 🔴 값은 코드가 아니라 `platform_settings.operator_support_contact` 에 있다 —
 *   개인정보이고, 운영자가 늘면 **카톡 채널로 값만 바꿔** 승격한다(코드 변경 0).
 * 미설정이면 `null` → 화면이 **아무것도 안 그린다**(빈 껍데기 금지).
 *
 * ⚠️ 셀러 인증 뒤에 둔다 — 연락처가 공개 크롤에 노출되면 스팸 표적이 된다.
 */
app.get('/support-contact', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET, { allowUnapproved: true })
    if (!seat.ok) return c.json(seat.body, seat.status)
    const row = await c.env.DB.prepare(
      "SELECT value FROM platform_settings WHERE key = 'operator_support_contact'"
    ).first<{ value: string }>().catch(() => null)
    const contact = String(row?.value ?? '').trim().slice(0, 200)
    return c.json({ success: true, contact: contact || null })
  } catch (err) {
    return safeError(c, err, '문의처를 불러오지 못했습니다', '[seller-gb]')
  }
})

// ── 📦 2026-12-14 택배 상품 수 — 대시보드가 「택배 상품」 메뉴를 그 매장에만 보여 주려고 묻는다 ──
//   셀러 대시보드는 매장 전용(SELLER_STORE_ONLY_MODE)이라 상품 메뉴가 닫혀 있다. 택배 상품을 가진 매장
//   (브랜드)에게만 문을 연다 — 판정은 `isShippingDealProduct` 의 SQL 짝(`notShippingProductSql` 의 부정).
app.get('/shipping-summary', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET, { allowUnapproved: true })
    if (!seat.ok) return c.json(seat.body, seat.status)
    const row = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM products p WHERE p.seller_id = ? AND NOT ${notShippingProductSql('p')}`
    ).bind(seat.sellerId).first<{ n: number }>().catch(() => null)
    return c.json({ success: true, data: { count: Number(row?.n ?? 0) } })
  } catch (err) {
    return safeError(c, err, '택배 상품 수를 불러오지 못했습니다', '[seller-gb:shipping]')
  }
})

// ── GET /:id — 내 상품의 현재 공구 설정 ────────────────────────────────────────
/**
 * ⚠️ 2026-09-02: **정적 경로는 `/:id` 보다 먼저 등록해야 한다.** Hono 는 등록 순서로 매칭하므로
 *   `/:id` 가 위에 있으면 `/support-contact` 요청이 id="support-contact" 로 잡혀 `intParam(…,0)` → 0 →
 *   **400 '잘못된 상품 ID'** 가 난다(대표 신고: 셀러 대시보드 콘솔 400). 라우트 중복 가드는 경로 문자열이
 *   달라 이 그림자를 못 잡는다 — 순서로 지킨다.
 *
 * 🩸 2026-09-16: 이 문장이 원래 `seller-gb-route-order.test.ts` 를 가리켰는데 **그런 파일은 없다.**
 *   9-02 에 순서를 고치면서 가드 이름만 적어 두고 안 만든 것이다 — 즉 그날부터 이 불변식은
 *   **아무도 안 지키고 있었고**, 순서를 되돌려도 빨간불이 안 났다(이 레포가 반복해 만나는
 *   '조용한 부재'). 실제 가드는 `mall-surface-boundary.test.ts` 의
 *   *'정적 경로가 `/:id` 보다 앞에 등록된다'* 이고, `/mall` 까지 함께 본다.
 */
app.get('/:id', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const sellerId = seat.sellerId
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    const p = await ownedProduct(c.env.DB, id, sellerId)
    // 남의 상품과 없는 상품을 **같은 404** 로 — 존재 여부를 흘리지 않는다.
    if (!p) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    const gb = await getGbSession(c.env.DB, id)
    // 📦 세션 ④-a — 픽업 정보 동봉(같은 화면에서 함께 편집한다).
    // ⚠️ `getSupplyMeta` 는 **id 배열 → Map** 이다(단건 조회 함수가 아니다 — 시그니처를 보고 맞췄다).
    const metaMap = await getSupplyMeta(c.env.DB, [id]).catch(() => null)
    const pickup = parsePickup(metaMap?.get(id) ?? null)
    return c.json({ success: true, gb, pickup, gb_effective_status: resolveGbStatus(gb, Date.now()) })
  } catch (err) {
    return safeError(c, err, '공구 설정을 불러오지 못했습니다', '[seller-gb]')
  }
})

// ── PUT /:id — 내 상품의 공구 설정 저장 ────────────────────────────────────────
app.put('/:id', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const sellerId = seat.sellerId
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    const p = await ownedProduct(c.env.DB, id, sellerId)
    if (!p) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)

    const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>))
    const rawMode = String(b.mode || 'off')
    const mode: GbMode = MODES.includes(rawMode as GbMode) ? (rawMode as GbMode) : 'off'
    const numOrNull = (v: unknown): number | null => {
      if (v == null || v === '') return null
      const n = Number(v)
      return Number.isFinite(n) ? n : null
    }
    const session: GbSession = {
      mode,
      startAt: typeof b.startAt === 'string' && b.startAt ? b.startAt : null,
      deadline: typeof b.deadline === 'string' && b.deadline ? b.deadline : null,
      target: numOrNull(b.target),
      price: numOrNull(b.price),
      promoPct: numOrNull(b.promoPct),
      linkOnly: b.linkOnly === true || b.linkOnly === '1' || b.linkOnly === 1,
    }

    // 🔴 검증은 어드민 조종석과 **완전히 같은 함수**다 — 경로에 따라 기준이 갈리면
    //   셀러 경로로만 통과하는 값이 생긴다(공구가 > 상시가 같은 것).
    const v = validateGbSession(session, Number(p.price))
    if (!v.ok) return c.json({ success: false, error: v.error || '설정값을 확인해주세요' }, 400)

    // 📦 세션 ④-a — 픽업 정보. **머니 무접촉**(값 저장만). 미수령 환불 분기는 ④-b.
    //   🔴 픽업일은 **공구 마감 이후**여야 한다 — 안 끝난 공구를 받으러 오라는 말이 되기 때문.
    //      그래서 방금 검증된 `session.deadline` 을 기준으로 넘긴다(둘을 따로 저장하면 어긋난다).
    const pickup: PickupInfo = {
      date: typeof b.pickupDate === 'string' && b.pickupDate ? b.pickupDate : null,
      place: typeof b.pickupPlace === 'string' && b.pickupPlace ? b.pickupPlace.slice(0, 200) : null,
      storage: b.storage === 'cold' || b.storage === 'room' ? b.storage : null,
    }
    const pv = validatePickup(pickup, session.deadline)
    if (!pv.ok) return c.json({ success: false, error: pv.error }, 400)

    await saveGbSession(c.env.DB, id, session)
    await setSupplyMeta(c.env.DB, id, pickupToMeta(pickup)).catch(() => { /* 픽업 저장 실패가 공구를 막지 않는다 */ })
    return c.json({ success: true, gb: session, pickup, gb_effective_status: resolveGbStatus(session, Date.now()) })
  } catch (err) {
    return safeError(c, err, '공구 설정 저장에 실패했습니다', '[seller-gb]')
  }
})

// ── 👤 2026-12-13 인플루언서별 전용 특가 — `/:id/influencers` ─────────────────────────
//   상품 하나에 소개자마다 다른 특가·기간. 후보 = 이 매장과 **활성 딜을 맺은** 소개자(소개비가 함께 붙는다).
//   검증은 공구와 같은 `validateGbSession`(특가 < 상시가, 마감 필수). 소유권은 쿼리에서(`ownedProduct`).
//   SSOT `worker/utils/gb-influencer-sessions.ts` · 가드 `gb-influencer-sessions-2026-12-13.test.ts`.
app.get('/:id/influencers', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    const p = await ownedProduct(c.env.DB, id, seat.sellerId)
    if (!p) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    const [sessions, candidates] = await Promise.all([
      listInfluencerSessions(c.env.DB, id),
      findActiveDealsForSeller(c.env.DB, seat.sellerId),
    ])
    return c.json({ success: true, data: { sessions, candidates, list_price: Number(p.price) || 0 } })
  } catch (err) {
    return safeError(c, err, '전용 특가를 불러오지 못했습니다', '[seller-gb:influencers]')
  }
})

app.put('/:id/influencers', rateLimit({ action: 'seller-gb-influencer', max: 60, windowSec: 3600 }), async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    const p = await ownedProduct(c.env.DB, id, seat.sellerId)
    if (!p) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>))
    const s = {
      productId: id,
      influencerId: String(b.influencerId ?? '').trim(),
      price: Math.floor(Number(b.price)),
      startAt: typeof b.startAt === 'string' && b.startAt ? b.startAt : null,
      deadline: typeof b.deadline === 'string' ? b.deadline : '',
    }
    const v = validateInfluencerSession(s, Number(p.price))
    if (!v.ok) return c.json({ success: false, error: v.error || '설정값을 확인해주세요' }, 400)
    // 딜 맺은 소개자만 — 아무 id 에나 할인을 걸 수 없다(소개비 없는 할인 링크가 퍼지는 것을 막는다).
    const deals = await findActiveDealsForSeller(c.env.DB, seat.sellerId)
    if (!deals.some((d) => d.influencerId === s.influencerId)) {
      return c.json({ success: false, error: '소개 딜을 맺은 인플루언서에게만 전용 특가를 걸 수 있습니다' }, 400)
    }
    const r = await upsertInfluencerSession(c.env.DB, s, `seller:${seat.sellerId}`)
    if (!r.ok) return c.json({ success: false, error: r.error }, 400)
    return c.json({ success: true, data: await listInfluencerSessions(c.env.DB, id) })
  } catch (err) {
    return safeError(c, err, '전용 특가 저장에 실패했습니다', '[seller-gb:influencers]')
  }
})

app.delete('/:id/influencers/:influencerId', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    const p = await ownedProduct(c.env.DB, id, seat.sellerId)
    if (!p) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    await deleteInfluencerSession(c.env.DB, id, String(c.req.param('influencerId') || ''))
    return c.json({ success: true, data: await listInfluencerSessions(c.env.DB, id) })
  } catch (err) {
    return safeError(c, err, '전용 특가 삭제에 실패했습니다', '[seller-gb:influencers]')
  }
})


// ── 🔎 2026-12-14 상품별 외부 검색(구글·네이버 등) 노출 — `/:id/search-visibility` ───────────
//   숨김 = 상세 noindex + sitemap 제외. 사이트 안 목록·검색·링크 공유는 그대로다. SSOT `shared/search-visibility.ts`.
app.get('/:id/search-visibility', async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    const p = await ownedProduct(c.env.DB, id, seat.sellerId, true) // 판매 중지 상품도 수정 화면이 연다
    if (!p) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    const meta = await getSupplyMeta(c.env.DB, [id])
    return c.json({ success: true, data: { hidden: isSearchHidden(meta.get(id)) } })
  } catch (err) {
    return safeError(c, err, '검색 노출 설정을 불러오지 못했습니다', '[seller-gb:search]')
  }
})

app.put('/:id/search-visibility', rateLimit({ action: 'seller-gb-search', max: 60, windowSec: 3600 }), async (c) => {
  try {
    const seat = await gbSeat(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET)
    if (!seat.ok) return c.json(seat.body, seat.status)
    const id = intParam(c.req.param('id'), 0)
    if (!id) return c.json({ success: false, error: '잘못된 상품 ID' }, 400)
    const p = await ownedProduct(c.env.DB, id, seat.sellerId, true) // 판매 중지 상품도 수정 화면이 연다
    if (!p) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>))
    if (typeof b.hidden !== 'boolean') return c.json({ success: false, error: 'hidden 은 true/false 여야 합니다' }, 400)
    await setSupplyMeta(c.env.DB, id, { [SEARCH_HIDDEN_META_KEY]: b.hidden ? '1' : '0' })
    // 상세 KV 캐시(60초)가 끝나면 화면·서버 메타가 새 값을 본다(KV delete 는 무료 한도라 쓰지 않는다).
    return c.json({ success: true, data: { hidden: b.hidden } })
  } catch (err) {
    return safeError(c, err, '검색 노출 설정 저장에 실패했습니다', '[seller-gb:search]')
  }
})

export { app as sellerGbRoutes }
