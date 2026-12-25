/**
 * 🔗 에이전시 매장 초대 링크 — 사장님 쪽 (에이전시 2단계, 2026-10-11 대표 *"응 링크 방식도 넣어줘"*)
 *   마운트: app.route('/api/store-agency-invite', storeAgencyInviteRoutes)
 *
 *   GET  /:token    — 링크가 살아 있나 · 어느 에이전시인가 (누구나 — 링크를 연 사람이 무엇을 맡기는지 봐야 한다)
 *   POST /accept    — { token, seller_ids[] } 내 매장(여럿 가능)을 이 에이전시에 맡긴다 (각 매장 **주인**만)
 *   GET  /partner/:agencyId — 🤝 제휴사 입점 위젯의 목적지 — 이 에이전시가 살아 있나 · 이름
 *   POST /partner-request   — { agency_id, seller_id } 내 매장 운영을 이 에이전시에 **요청**(대기 — 에이전시가 수락해야 시작)
 *
 * 영업 흐름: 에이전시가 매장을 찾아가 "저희가 맡겠습니다" → 에이전시 화면에서 링크 복사 → 카톡으로 사장님께 →
 * 사장님은 링크를 눌러 카카오로 로그인 → 매장 고르고 [맡기기] 한 번. 링크를 만든 것이 에이전시의 수락이라
 * 요청 단계 없이 바로 운영이 시작된다. 사장님은 언제든 셀러 화면에서 끊는다(대표 규칙 3).
 *
 * ## 🔐 왜 `/api/seller/*` 가 아닌가
 * 이 화면은 **소비자 화면**이고 주체는 소비자 세션(카카오)이다. `/api/seller/*` 에 두면 공용 axios 가 그 브라우저의
 * `seller_token` 을 붙이고, 그 토큰이 회수돼 있으면 전역 좌석 가드가 401 을 내 셀러 로그아웃까지 일으킨다.
 * 그래서 경로를 갈랐고, 소유 판정은 **소비자 세션 쿠키 하나**로만 한다(좌석 토큰 폴백 없음).
 */
import { agencyLabel } from '../../../shared/agency-store-invite'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Env } from '@/worker/types/env'
import { parseSessionCookie } from '@/worker/utils/session'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { safeError } from '@/worker/utils/safe-error'
import { buildSystemEmailHtml, sendSystemEmail } from '@/lib/system-email'
import { isStoreOwner } from '../../../worker/utils/seller-operators'
import { ensureAgencyConsoleTables } from '../../agency-console/api/agency-schema'
import { frontendBase } from '../../agency-console/api/agency-auth.routes'
import { AGENCY_LINKS_PER_STORE_MAX } from './seller-agency-link.routes'
import { setAgencyShare, setAgencyBudget } from '../../agency-console/api/agency-share'
import { channelForAgencyLink, markStoreBrokeredForAgency } from '../../../worker/utils/agency-link-channel'
import { loadFeeRates } from '../../../worker/utils/fee-resolver'
import { readAgencyAvatar } from '../../agency-console/api/agency-avatar.routes'

export const storeAgencyInviteRoutes = new Hono<{ Bindings: Env }>()

const TOKEN_RE = /^[0-9a-f]{64}$/

async function liveInvite(DB: D1Database, token: string) {
  return DB.prepare(
    `SELECT i.id, i.agency_id, i.created_by_staff_id, a.name AS agency_name,
            COALESCE(t.share_pct, d.pct) AS share_pct, COALESCE(t.budget_pct, bd.pct) AS budget_pct
       FROM agency_store_invites i JOIN agency_accounts a ON a.id = i.agency_id
       LEFT JOIN agency_store_invite_terms t ON t.invite_id = i.id
       LEFT JOIN agency_share_defaults d ON d.agency_id = i.agency_id
       LEFT JOIN agency_budget_defaults bd ON bd.agency_id = i.agency_id
      WHERE i.token = ? AND i.revoked_at IS NULL AND i.expires_at > datetime('now') AND a.status = 'active'
      LIMIT 1`,
  ).bind(token).first<{ id: number; agency_id: number; created_by_staff_id: number; agency_name: string; share_pct: number | null; budget_pct: number | null }>()
}

/** 에이전시가 이 링크에 적어 보낸 몫 % — 정하지 않았으면 0. */
export function inviteSharePct(inv: { share_pct?: number | null } | null | undefined): number {
  const n = Number(inv?.share_pct)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** 💰 에이전시가 제안한 총 마케팅 비용 상한(수수료 + 소개비) — 정하지 않았으면 0. */
export function inviteBudgetPct(inv: { budget_pct?: number | null } | null | undefined): number {
  const n = Number(inv?.budget_pct)
  return Number.isFinite(n) && n > 0 ? n : 0
}

const LINK_DEAD = { success: false, code: 'LINK_INVALID', error: '링크가 만료됐거나 더 이상 쓸 수 없어요. 에이전시에 새 링크를 요청해 주세요.' } as const

/** 한 번에 맡길 수 있는 매장 수 — 프랜차이즈 사장님이 지점을 한꺼번에 고른다(2026-10-31). */
export const ENTRUST_STORES_PER_REQUEST_MAX = 50

type EntrustResult = { seller_id: number; ok: boolean; already?: boolean; error?: string; storeName?: string }

/** 매장 하나를 맡긴다. 결과만 돌려주고 던지지 않는다 — 여러 매장 중 하나가 막혀도 나머지는 진행된다. */
async function entrustOne(
  DB: D1Database, inv: { id: number; agency_id: number; created_by_staff_id: number; agency_name: string; share_pct?: number | null; budget_pct?: number | null },
  userId: number, sellerId: number,
): Promise<EntrustResult> {
  // 🔐 그 매장의 **주인**만 — 위임받은 운영자는 남의 매장을 다른 대행에 넘길 수 없다.
  if (!(await isStoreOwner(DB, userId, sellerId))) {
    return { seller_id: sellerId, ok: false, error: '이 매장의 사장님만 맡길 수 있어요.' }
  }
  const openCount = await DB.prepare("SELECT COUNT(*) AS n FROM agency_store_links WHERE seller_id = ? AND agency_id <> ? AND status IN ('pending','active')")
    .bind(sellerId, inv.agency_id).first<{ n: number }>()
  if ((Number(openCount?.n) || 0) >= AGENCY_LINKS_PER_STORE_MAX) {
    return { seller_id: sellerId, ok: false, error: `한 매장은 에이전시 ${AGENCY_LINKS_PER_STORE_MAX}곳까지 함께 할 수 있어요.` }
  }
  // 링크를 만든 것이 에이전시의 수락 — 바로 active. 같은 에이전시에 보낸 요청이 대기 중이면 그걸 수락으로 올린다.
  const ins = await DB.prepare(
    `INSERT OR IGNORE INTO agency_store_links (agency_id, seller_id, status, requested_by_user_id, decided_by_staff_id, accepted_at)
     VALUES (?, ?, 'active', ?, ?, datetime('now'))`,
  ).bind(inv.agency_id, sellerId, userId, inv.created_by_staff_id).run()
  if ((ins.meta?.changes ?? 0) === 0) {
    // 🤝 2026-10-24 — 한 매장이 여러 에이전시와 함께 한다. 막히는 건 **같은 에이전시**에 이미 열린 맡김뿐이다
    //   (부분 UNIQUE (매장, 에이전시)). 그게 요청 대기면 링크가 곧 수락이므로 올린다.
    const open = await DB.prepare(
      `SELECT id, status FROM agency_store_links
        WHERE seller_id = ? AND agency_id = ? AND status IN ('pending','active') LIMIT 1`,
    ).bind(sellerId, inv.agency_id).first<{ id: number; status: string }>()
    if (open?.status === 'pending') {
      const up = await DB.prepare(
        `UPDATE agency_store_links SET status = 'active', accepted_at = datetime('now'), decided_by_staff_id = ?, updated_at = datetime('now')
          WHERE id = ? AND status = 'pending'`,
      ).bind(inv.created_by_staff_id, open.id).run()
      if ((up.meta?.changes ?? 0) > 0) { await applyInviteShare(DB, inv, sellerId, userId); await markStoreBrokeredForAgency(DB, sellerId, inv.agency_id) }
    }
    if (open) return { seller_id: sellerId, ok: true, already: open.status === 'active' }
    return { seller_id: sellerId, ok: false, error: '맡기지 못했어요. 잠시 뒤 다시 시도해 주세요.' }
  }
  await DB.prepare('UPDATE agency_store_invites SET use_count = use_count + 1 WHERE id = ?').bind(inv.id).run().catch(() => {})
  await applyInviteShare(DB, inv, sellerId, userId)
  await markStoreBrokeredForAgency(DB, sellerId, inv.agency_id) // 🏪 맡긴 순간 = 에이전시 운영(5%)
  const store = await DB.prepare('SELECT business_name, name FROM sellers WHERE id = ? LIMIT 1')
    .bind(sellerId).first<{ business_name: string | null; name: string | null }>()
  return { seller_id: sellerId, ok: true, storeName: store?.business_name || store?.name || '매장' }
}

/**
 * 🤝 2026-11-11 — 사장님이 초대 화면에서 본 몫 % 로 [맡기기] 했다 = 그 % 에 동의. 그 매장의 몫으로 저장한다.
 * **새로 맡긴 순간에만** 부른다 — 이미 운영 중인 매장의 % 를 링크를 다시 연 것만으로 바꾸지 않는다(사장님이 따로 정한 값 보존).
 * 실패해도 맡기기는 그대로(몫은 사장님이 셀러 화면에서 다시 정할 수 있다).
 */
async function applyInviteShare(DB: D1Database, inv: { agency_id: number; share_pct?: number | null; budget_pct?: number | null }, sellerId: number, userId: number): Promise<void> {
  const pct = inviteSharePct(inv)
  if (pct > 0) await setAgencyShare(DB, sellerId, inv.agency_id, pct, userId).catch(() => false)
  // 💰 2026-11-11 — 같은 순간 총 마케팅 비용 상한도 그 매장의 상한으로(사장님이 같은 화면에서 보고 동의했다).
  const budget = inviteBudgetPct(inv)
  if (budget > 0) await setAgencyBudget(DB, sellerId, inv.agency_id, budget, userId).catch(() => false)
}

/** 요청 본문 → 매장 id 목록. `seller_ids`(여럿) 우선, 옛 `seller_id`(하나)도 받는다. 중복 제거. */
export function entrustSellerIds(body: { seller_id?: unknown; seller_ids?: unknown }): number[] {
  const raw = Array.isArray(body.seller_ids) ? body.seller_ids : [body.seller_id]
  const ids = raw.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)
  return [...new Set(ids)]
}

storeAgencyInviteRoutes.get('/:token', rateLimit({ action: 'store_agency_invite_lookup', max: 60, windowSec: 600 }), async (c) => {
  try {
    const token = c.req.param('token') || ''
    if (!TOKEN_RE.test(token)) return c.json(LINK_DEAD, 404)
    await ensureAgencyConsoleTables(c.env.DB)
    const inv = await liveInvite(c.env.DB, token)
    if (!inv) return c.json(LINK_DEAD, 404)
    // 🏪 2026-10-31 — 로그인한 사장님이면 **이미 이 에이전시가 운영 중인 내 매장**을 알려 준다(다시 고르지 않게).
    //   로그인이 없으면 이름만(카톡 카드·크롤러가 이 경로를 부른다 — 응답은 사람마다 같아야 한다).
    let entrustedSellerIds: number[] = []
    const sess = await parseSessionCookie(c.req.header('Cookie'), c.env.JWT_SECRET, ['user']).catch(() => null)
    const userId = Number(sess?.userId)
    if (Number.isInteger(userId) && userId > 0) {
      const { results } = await c.env.DB.prepare(
        // 소유는 두 길이다(`canOperateStore` 와 같다) — 옛 `sellers.linked_user_id` · 주인 좌석(`seller_operators` owner).
        `SELECT l.seller_id FROM agency_store_links l
         WHERE l.agency_id = ? AND l.status = 'active'
           AND (l.seller_id IN (SELECT id FROM sellers WHERE linked_user_id = ?)
             OR l.seller_id IN (SELECT seller_id FROM seller_operators WHERE user_id = ? AND role = 'owner' AND revoked_at IS NULL))`,
      ).bind(inv.agency_id, userId, userId).all<{ seller_id: number }>().catch(() => ({ results: [] as { seller_id: number }[] }))
      entrustedSellerIds = (results || []).map((r) => Number(r.seller_id))
      c.header('Cache-Control', 'private, no-store')
    }
    // 🧮 2026-12-25 — 사장님이 내는 돈 셋(에이전시 · 소개비 · 유어딜)을 한 자리에서 본다. 맡긴 뒤 적용될 요율을 준다.
    const rates = await loadFeeRates(c.env.DB)
    const urdealPct = channelForAgencyLink(inv.agency_id) === 'brokered' ? rates.platformPct : rates.platformPctDirect
    return c.json({ success: true, urdealPct, agencyName: inv.agency_name, agencyAvatar: await readAgencyAvatar(c.env.DB, inv.agency_id), sharePct: inviteSharePct(inv), budgetPct: inviteBudgetPct(inv), entrustedSellerIds })
  } catch (err) {
    return safeError(c, err, '링크를 확인하지 못했어요', '[store-agency-invite]')
  }
})

storeAgencyInviteRoutes.post('/accept', cors(), rateLimit({ action: 'store_agency_invite_accept', max: 20, windowSec: 600 }), async (c) => {
  try {
    const sess = await parseSessionCookie(c.req.header('Cookie'), c.env.JWT_SECRET, ['user']).catch(() => null)
    const userId = Number(sess?.userId)
    if (!Number.isInteger(userId) || userId <= 0) return c.json({ success: false, code: 'LOGIN_REQUIRED', error: '로그인이 필요해요.' }, 401)
    type AcceptBody = { token?: string; seller_id?: unknown; seller_ids?: unknown; share_pct?: unknown; budget_pct?: unknown }
    const body = await c.req.json<AcceptBody>().catch((): AcceptBody => ({}))
    const token = typeof body.token === 'string' ? body.token : ''
    const sellerIds = entrustSellerIds(body)
    if (!TOKEN_RE.test(token)) return c.json(LINK_DEAD, 404)
    if (sellerIds.length === 0) return c.json({ success: false, error: '맡길 매장을 골라 주세요.' }, 400)
    if (sellerIds.length > ENTRUST_STORES_PER_REQUEST_MAX) {
      return c.json({ success: false, error: `한 번에 ${ENTRUST_STORES_PER_REQUEST_MAX}곳까지 맡길 수 있어요.` }, 400)
    }

    const DB = c.env.DB
    await ensureAgencyConsoleTables(DB)
    const inv = await liveInvite(DB, token)
    if (!inv) return c.json(LINK_DEAD, 404)
    // 🤝 사장님이 본 % 와 지금 % 가 다르면(그 사이 에이전시가 바꿨다) 맡기지 않는다 — 동의한 적 없는 % 가 저장되면 안 된다.
    if ((body.share_pct !== undefined && Number(body.share_pct) !== inviteSharePct(inv))
      || (body.budget_pct !== undefined && Number(body.budget_pct) !== inviteBudgetPct(inv))) {
      return c.json({ success: false, code: 'SHARE_CHANGED', error: '에이전시 수수료나 총 마케팅 비용 상한이 바뀌었어요. 화면을 새로고침해 다시 확인해 주세요.', sharePct: inviteSharePct(inv), budgetPct: inviteBudgetPct(inv) }, 409)
    }

    const results: EntrustResult[] = []
    for (const id of sellerIds) results.push(await entrustOne(DB, inv, userId, id))
    const ok = results.filter((r) => r.ok)
    if (ok.length === 0) {
      // 하나만 골랐다면 종전과 같은 응답(그 매장의 이유 그대로) — 주인이 아니면 403.
      const first = results[0]
      const notOwner = results.every((r) => r.error === '이 매장의 사장님만 맡길 수 있어요.')
      return c.json({ success: false, code: notOwner ? 'NOT_OWNER' : undefined, error: first?.error || '맡기지 못했어요.', results }, notOwner ? 403 : 409)
    }

    // 에이전시 관리자에게 알린다 — 새로 맡긴 매장만, 메일은 **한 통**(매장 열 곳이면 열 통이 가던 일을 막는다).
    const fresh = ok.filter((r) => !r.already && r.storeName)
    if (fresh.length > 0) {
      const names = fresh.map((r) => r.storeName as string)
      const label = names.length === 1 ? names[0] : `${names[0]} 외 ${names.length - 1}곳`
      const { results: admins } = await DB.prepare(
        "SELECT email FROM agency_staff WHERE agency_id = ? AND role = 'admin' AND status = 'active' LIMIT 10",
      ).bind(inv.agency_id).all<{ email: string }>()
      for (const a of admins || []) {
        await sendSystemEmail(c.env, a.email, {
          subject: `[유어딜] ${label} 사장님이 초대 링크로 매장을 맡기셨어요`,
          html: buildSystemEmailHtml({
            title: `${label} 운영 시작`, greeting: '안녕하세요.',
            body: `${names.join(', ')} 사장님이 ${agencyLabel(inv.agency_name)}의 초대 링크로 매장 운영을 맡기셨어요.\n지금부터 직원 누구나 에이전시 화면의 [운영하기]로 이 매장을 관리할 수 있어요.`,
            actionLabel: '에이전시 화면 열기', actionUrl: `${frontendBase(c.env)}/agency`,
          }),
        }, { ignorePreference: true }).catch(() => {})
      }
    }
    return c.json({
      success: true,
      agencyName: inv.agency_name,
      already: ok.every((r) => r.already),
      entrusted: ok.length,
      failed: results.length - ok.length,
      results,
    })
  } catch (err) {
    return safeError(c, err, '맡기는 중 오류가 발생했어요', '[store-agency-invite]')
  }
})

// ── 🤝 제휴사 입점 위젯 (2026-10-31 대표 "제휴사들이 자신들의 사이트에서 유어딜 서비스를 파는거지") ─────────
//   제휴사(= 에이전시) 사이트의 위젯(`/embed/partner/:id`) → `/store/partner/:id` → 사장님이 이 요청을 보낸다.
//   🔐 초대 링크와 다른 점: 이 주소는 **공개**(누구나 위젯 코드를 볼 수 있다)라서 바로 운영(active)을 열지 않는다.
//   요청(pending)만 만들고, 에이전시가 콘솔 '맡은 매장' 에서 수락해야 시작된다(기존 수락·거절 흐름 그대로) —
//   그래야 아무나 아무 매장을 남의 에이전시에 떠넘길 수 없다. 머니 경로 무접촉(맡김 관계만).
async function liveAgency(DB: D1Database, id: number) {
  return DB.prepare("SELECT id, name FROM agency_accounts WHERE id = ? AND status = 'active' LIMIT 1")
    .bind(id).first<{ id: number; name: string }>()
}
const PARTNER_DEAD = { success: false, code: 'PARTNER_INVALID', error: '이 제휴 링크는 더 이상 쓸 수 없어요. 제휴사에 문의해 주세요.' } as const

storeAgencyInviteRoutes.get('/partner/:agencyId', rateLimit({ action: 'store_partner_lookup', max: 60, windowSec: 600 }), async (c) => {
  try {
    const id = Number(c.req.param('agencyId'))
    if (!Number.isInteger(id) || id <= 0) return c.json(PARTNER_DEAD, 404)
    await ensureAgencyConsoleTables(c.env.DB)
    const a = await liveAgency(c.env.DB, id)
    if (!a) return c.json(PARTNER_DEAD, 404)
    return c.json({ success: true, agencyName: a.name, agencyAvatar: await readAgencyAvatar(c.env.DB, id) })
  } catch (err) {
    return safeError(c, err, '제휴사를 확인하지 못했어요', '[store-partner]')
  }
})

storeAgencyInviteRoutes.post('/partner-request', cors(), rateLimit({ action: 'store_partner_request', max: 10, windowSec: 3600 }), async (c) => {
  try {
    const sess = await parseSessionCookie(c.req.header('Cookie'), c.env.JWT_SECRET, ['user']).catch(() => null)
    const userId = Number(sess?.userId)
    if (!Number.isInteger(userId) || userId <= 0) return c.json({ success: false, code: 'LOGIN_REQUIRED', error: '로그인이 필요해요.' }, 401)
    const body = await c.req.json<{ agency_id?: number; seller_id?: number }>().catch(() => ({} as { agency_id?: number; seller_id?: number }))
    const agencyId = Number(body.agency_id)
    const sellerId = Number(body.seller_id)
    if (!Number.isInteger(agencyId) || agencyId <= 0) return c.json(PARTNER_DEAD, 404)
    if (!Number.isInteger(sellerId) || sellerId <= 0) return c.json({ success: false, error: '맡길 매장을 골라 주세요.' }, 400)

    const DB = c.env.DB
    await ensureAgencyConsoleTables(DB)
    const agency = await liveAgency(DB, agencyId)
    if (!agency) return c.json(PARTNER_DEAD, 404)
    if (!(await isStoreOwner(DB, userId, sellerId))) {
      return c.json({ success: false, code: 'NOT_OWNER', error: '이 매장의 사장님만 맡길 수 있어요.' }, 403)
    }
    const openCount = await DB.prepare("SELECT COUNT(*) AS n FROM agency_store_links WHERE seller_id = ? AND agency_id <> ? AND status IN ('pending','active')")
      .bind(sellerId, agencyId).first<{ n: number }>()
    if ((Number(openCount?.n) || 0) >= AGENCY_LINKS_PER_STORE_MAX) {
      return c.json({ success: false, code: 'TOO_MANY_AGENCIES', error: `한 매장은 에이전시 ${AGENCY_LINKS_PER_STORE_MAX}곳까지 함께 할 수 있어요.` }, 409)
    }
    // 요청만(pending) — 바로 운영을 열지 않는다(위 머리말). 같은 에이전시에 이미 열린 맡김이 있으면 그대로 알린다.
    const ins = await DB.prepare(
      "INSERT OR IGNORE INTO agency_store_links (agency_id, seller_id, status, requested_by_user_id) VALUES (?, ?, 'pending', ?)",
    ).bind(agencyId, sellerId, userId).run()
    if ((ins.meta?.changes ?? 0) === 0) {
      const open = await DB.prepare(
        "SELECT status FROM agency_store_links WHERE seller_id = ? AND agency_id = ? AND status IN ('pending','active') LIMIT 1",
      ).bind(sellerId, agencyId).first<{ status: string }>()
      if (open) return c.json({ success: true, agencyName: agency.name, status: open.status, already: true })
      return c.json({ success: false, error: '요청하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }, 409)
    }
    const store = await DB.prepare('SELECT business_name, name FROM sellers WHERE id = ? LIMIT 1')
      .bind(sellerId).first<{ business_name: string | null; name: string | null }>()
    const storeName = store?.business_name || store?.name || '매장'
    const { results: admins } = await DB.prepare(
      "SELECT email FROM agency_staff WHERE agency_id = ? AND role = 'admin' AND status = 'active' LIMIT 10",
    ).bind(agencyId).all<{ email: string }>()
    for (const a of admins || []) {
      await sendSystemEmail(c.env, a.email, {
        subject: `[유어딜] ${storeName} 사장님이 제휴 위젯으로 입점·운영을 요청했어요`,
        html: buildSystemEmailHtml({
          title: `${storeName} 운영 요청`, greeting: '안녕하세요.',
          body: `${storeName} 사장님이 ${agency.name} 홈페이지의 유어딜 위젯을 통해 매장 운영을 요청했어요.\n에이전시 화면 '맡은 매장' 에서 수락하면 운영이 시작돼요.`,
          actionLabel: '요청 보기', actionUrl: `${frontendBase(c.env)}/agency`,
        }),
      }, { ignorePreference: true }).catch(() => {})
    }
    return c.json({ success: true, agencyName: agency.name, status: 'pending' })
  } catch (err) {
    return safeError(c, err, '요청 중 오류가 발생했어요', '[store-partner]')
  }
})
