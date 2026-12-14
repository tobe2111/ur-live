/**
 * 🏢 어드민 — 에이전시 계정 목록 · 정지/해제 (2026-10-11 대표 "모두 다 하자")
 *   마운트: adminApp.route('/', agencyAdminRoutes) → `/api/admin/agency-accounts*`
 *   (adminApp 이 이미 requireAdmin · IP 화이트리스트 · 감사 로그를 건다.)
 *
 * 왜 필요한가: 정지(`agency_accounts.status='suspended'`)하면 직원 로그인·매장 좌석·초대 링크가 전부 막히게
 * 만들어 뒀는데(`requireAgencyStaff`·`store-seat-guard`·`store-agency-invite`), **정지할 버튼이 없었다.**
 * 옛 에이전시(`agencies`, 2026-09-04 일몰)와 다른 테이블이다 — 이 파일은 `agency_accounts` 만 읽는다.
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { requireAdminRole } from '@/worker/middleware/auth'
import { safeError } from '@/worker/utils/safe-error'
import { writeAuditLog } from '@/worker/middleware/admin-security'
import { invalidateStoreSeatCache } from '@/worker/utils/store-seat-guard'
import { ensureAgencyConsoleTables } from './agency-schema'
import { registerAdminAgencyPayoutRoutes } from './agency-payout.routes'

export const agencyAdminRoutes = new Hono<{ Bindings: Env }>()
// 💸 2026-11-01 — 지급 신청 처리 · 옛 중개 매장 이전(dry_run 기본). 쓰기는 super·finance(이전은 super)만.
agencyAdminRoutes.use('/agency-payouts/*', requireAdminRole('super', 'finance'))
agencyAdminRoutes.use('/agency-accounts/migrate-broker', requireAdminRole('super'))
registerAdminAgencyPayoutRoutes(agencyAdminRoutes)

agencyAdminRoutes.get('/agency-accounts', async (c) => {
  try {
    const DB = c.env.DB
    await ensureAgencyConsoleTables(DB)
    const { results } = await DB.prepare(
      `SELECT a.id, a.name, a.kind, a.business_number, a.business_status, a.status, a.created_at,
              (SELECT email FROM agency_staff s WHERE s.agency_id = a.id AND s.is_owner = 1 LIMIT 1) AS owner_email,
              (SELECT COUNT(*) FROM agency_staff s WHERE s.agency_id = a.id AND s.status = 'active') AS staff_count,
              (SELECT COUNT(*) FROM agency_store_links l WHERE l.agency_id = a.id AND l.status = 'active') AS store_count,
              (SELECT COUNT(*) FROM agency_store_links l WHERE l.agency_id = a.id AND l.status = 'pending') AS pending_count
         FROM agency_accounts a
        ORDER BY CASE a.status WHEN 'active' THEN 0 WHEN 'suspended' THEN 1 ELSE 2 END, a.id DESC
        LIMIT 500`,
    ).all<{
      id: number; name: string; kind: string; business_number: string | null; business_status: string | null; status: string; created_at: string
      owner_email: string | null; staff_count: number; store_count: number; pending_count: number
    }>()
    return c.json({ success: true, data: results || [] })
  } catch (err) {
    return safeError(c, err, '에이전시 목록을 불러오지 못했어요', '[admin:agency-accounts]')
  }
})

agencyAdminRoutes.get('/agency-accounts/:id/stores', async (c) => {
  try {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id <= 0) return c.json({ success: false, error: '잘못된 요청이에요.' }, 400)
    await ensureAgencyConsoleTables(c.env.DB)
    const { results } = await c.env.DB.prepare(
      `SELECT l.seller_id, l.status, l.created_at, l.accepted_at, l.ended_at, l.ended_by,
              s.business_name, s.name AS seller_name
         FROM agency_store_links l LEFT JOIN sellers s ON s.id = l.seller_id
        WHERE l.agency_id = ? ORDER BY l.id DESC LIMIT 200`,
    ).bind(id).all()
    return c.json({ success: true, data: results || [] })
  } catch (err) {
    return safeError(c, err, '맡은 매장을 불러오지 못했어요', '[admin:agency-accounts]')
  }
})

async function setStatus(DB: D1Database, id: number, from: string, to: string): Promise<boolean> {
  const r = await DB.prepare(
    "UPDATE agency_accounts SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = ?",
  ).bind(to, id, from).run()
  return (r.meta?.changes ?? 0) > 0
}

agencyAdminRoutes.post('/agency-accounts/:id/suspend', requireAdminRole('super', 'ops'), async (c) => {
  try {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id <= 0) return c.json({ success: false, error: '잘못된 요청이에요.' }, 400)
    await ensureAgencyConsoleTables(c.env.DB)
    if (!(await setStatus(c.env.DB, id, 'active', 'suspended'))) return c.json({ success: false, error: '이용 중인 에이전시가 아니에요.' }, 409)
    // 직원들이 열어 둔 매장 좌석을 지금 끊는다(같은 isolate 즉시 · 다른 isolate 는 15초 안에).
    invalidateStoreSeatCache(c.env.DB)
    return c.json({ success: true, message: '정지했어요. 이 에이전시 직원은 지금부터 로그인·매장 운영을 할 수 없어요.' })
  } catch (err) {
    return safeError(c, err, '정지하지 못했어요', '[admin:agency-accounts]')
  }
})

/**
 * ✅ 2026-11-04 (대표 "에이전시 가입 중 이메일 인증이 안 돼 — 2번(어드민 승인)"): 인증 메일이 받은편지함에
 *   닿지 않으면(네이버 스팸함 등) 가입자는 '인증 전' 에 갇힌다. 어드민이 확인하고 직접 연다.
 *   이메일 인증(`/verify`)과 **같은 두 줄**(직원·계정 pending → active)을 같은 조건으로 돌리고,
 *   쓰지 않은 인증 링크는 지운다(승인 뒤에 옛 링크가 따로 살아 있을 이유가 없다).
 *   가입 때 정한 비밀번호가 그대로라 가입자는 바로 이메일 로그인할 수 있다.
 */
agencyAdminRoutes.post('/agency-accounts/:id/approve', requireAdminRole('super', 'ops'), async (c) => {
  try {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id <= 0) return c.json({ success: false, error: '잘못된 요청이에요.' }, 400)
    const DB = c.env.DB
    await ensureAgencyConsoleTables(DB)
    if (!(await setStatus(DB, id, 'pending', 'active'))) return c.json({ success: false, error: '인증 전 에이전시가 아니에요.' }, 409)
    await DB.batch([
      DB.prepare("UPDATE agency_staff SET status = 'active', updated_at = datetime('now') WHERE agency_id = ? AND is_owner = 1 AND status = 'pending'").bind(id),
      DB.prepare("DELETE FROM agency_tokens WHERE kind = 'verify' AND used_at IS NULL AND staff_id IN (SELECT id FROM agency_staff WHERE agency_id = ? AND is_owner = 1)").bind(id),
    ])
    return c.json({ success: true, message: '승인했어요. 가입할 때 쓴 이메일·비밀번호로 바로 로그인할 수 있어요.' })
  } catch (err) {
    return safeError(c, err, '승인하지 못했어요', '[admin:agency-accounts]')
  }
})

agencyAdminRoutes.post('/agency-accounts/:id/unsuspend', requireAdminRole('super', 'ops'), async (c) => {
  try {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id <= 0) return c.json({ success: false, error: '잘못된 요청이에요.' }, 400)
    await ensureAgencyConsoleTables(c.env.DB)
    if (!(await setStatus(c.env.DB, id, 'suspended', 'active'))) return c.json({ success: false, error: '정지된 에이전시가 아니에요.' }, 409)
    invalidateStoreSeatCache(c.env.DB)
    return c.json({ success: true, message: '정지를 풀었어요.' })
  } catch (err) {
    return safeError(c, err, '처리하지 못했어요', '[admin:agency-accounts]')
  }
})

/**
 * ✏️ 2026-11-23 (대표 "1,2 해주고") — 에이전시 이름을 어드민이 바꾼다. 종전엔 에이전시 콘솔(그 계정 관리자)에서만 됐다.
 *   회사명이 바뀐 계정(리스터코퍼레이션 → 유어팀)을 그 계정으로 로그인하지 않고도 고친다. 요율은 이름이 아니라 id 로 판정하므로 무관.
 */
export const AGENCY_NAME_MAX = 40
agencyAdminRoutes.patch('/agency-accounts/:id/name', requireAdminRole('super', 'ops'), async (c) => {
  try {
    const id = Number(c.req.param('id'))
    const body = await c.req.json<{ name?: unknown }>().catch(() => ({} as { name?: unknown }))
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!Number.isInteger(id) || id <= 0) return c.json({ success: false, error: '잘못된 요청이에요.' }, 400)
    if (!name || name.length > AGENCY_NAME_MAX) return c.json({ success: false, error: `이름을 1~${AGENCY_NAME_MAX}자로 적어 주세요.` }, 400)
    const DB = c.env.DB
    await ensureAgencyConsoleTables(DB)
    const before = await DB.prepare('SELECT name FROM agency_accounts WHERE id = ? LIMIT 1').bind(id).first<{ name: string }>()
    if (!before) return c.json({ success: false, error: '에이전시를 찾지 못했어요.' }, 404)
    await DB.prepare("UPDATE agency_accounts SET name = ?, updated_at = datetime('now') WHERE id = ?").bind(name, id).run()
    await writeAuditLog(c, {
      action: 'rename_agency_account', targetType: 'agency_account', targetId: String(id),
      before: { name: before.name }, after: { name },
    }).catch(() => { /* 감사 로그 실패가 변경을 되돌리지는 않는다 */ })
    return c.json({ success: true, message: `이름을 '${name}'(으)로 바꿨어요.` })
  } catch (err) {
    return safeError(c, err, '이름을 바꾸지 못했어요', '[admin:agency-accounts]')
  }
})

/**
 * 🪪 2026-12-14 (대표 *"뽀야가 근데 사업자가 아닌데"*) — 에이전시 **사업자/개인** 을 어드민이 바꾼다.
 *   종전엔 가입 신청(pending) 때만 정할 수 있었고 승인 뒤엔 바꿀 길이 없었다. 이 값이 지급 때 세금을 가른다
 *   (`planAgencyPayout` — 사업자 = 원천징수 없음·세금계산서 / 개인 = 사업소득 3.3% 원천징수 + 주민번호).
 *   지급 **신청 시점**에 읽으므로 바꾼 뒤 신청분부터 적용된다(이미 만든 신청은 그대로). 감사 로그에 전후 값을 남긴다.
 */
agencyAdminRoutes.patch('/agency-accounts/:id/kind', requireAdminRole('super', 'finance'), async (c) => {
  try {
    const id = Number(c.req.param('id'))
    const body = await c.req.json<{ kind?: unknown }>().catch(() => ({} as { kind?: unknown }))
    const kind = body.kind === 'individual' || body.kind === 'business' ? body.kind : null
    if (!Number.isInteger(id) || id <= 0 || !kind) return c.json({ success: false, error: "kind 는 'business' 또는 'individual' 이어야 해요." }, 400)
    const DB = c.env.DB
    await ensureAgencyConsoleTables(DB)
    const before = await DB.prepare('SELECT kind FROM agency_accounts WHERE id = ? LIMIT 1').bind(id).first<{ kind: string }>()
    if (!before) return c.json({ success: false, error: '에이전시를 찾지 못했어요.' }, 404)
    await DB.prepare("UPDATE agency_accounts SET kind = ?, updated_at = datetime('now') WHERE id = ?").bind(kind, id).run()
    await writeAuditLog(c, {
      action: 'change_agency_kind', targetType: 'agency_account', targetId: String(id),
      before: { kind: before.kind }, after: { kind },
    }).catch(() => { /* 감사 로그 실패가 변경을 되돌리지는 않는다 */ })
    return c.json({ success: true, data: { id, kind, before: before.kind } })
  } catch (err) {
    return safeError(c, err, '사업자/개인 구분을 바꾸지 못했어요', '[admin:agency-accounts]')
  }
})
