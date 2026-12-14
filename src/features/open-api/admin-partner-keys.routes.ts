/**
 * 🔑 2026-12-14 대표 *"키 회수 기능"* — 어드민: 파트너 API 키 목록 · 개별 회수.
 * ⚠️ **어드민 역할 게이트(`app.use('/api/admin/*', adminRbacMiddleware())`) 뒤에** 붙는다(worker/index.ts) —
 *   그 앞에 붙으면 조회 전용 역할도 회수할 수 있었다(가드 security-hardening-9). 그래서 파트너 라우트 파일과 나눴다.
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import type { Env } from '@/worker/types/env'
import { requireAdmin } from '@/worker/middleware/auth'
import { writeAuditLog } from '@/worker/middleware/admin-security'
import { safeError } from '@/worker/utils/safe-error'
import { settingOn } from '@/worker/utils/owner-nudges'
import { PARTNER_API_KILL_SWITCH, adminListPartnerKeys, adminRevokePartnerKey } from './partner-keys'
import { OPEN_API_KILL_SWITCH } from './open-deals'

export const adminPartnerKeyRoutes = new Hono<{ Bindings: Env }>()

const noStore = (c: Context) => {
  c.header('Cache-Control', 'no-store')
  c.header('Vary', 'Authorization, Cookie')
}
const isJson = (c: Context) => (c.req.header('Content-Type') || '').toLowerCase().startsWith('application/json')

// ── A-2. 어드민: 키 목록 · 개별 회수 (2026-12-14 대표 *"키 회수 기능"*) ──────────────
//   종전엔 오남용이 보여도 끌 수 있는 것이 전체 끄개(partner_api_disabled)뿐이었다.
//   회수는 super·admin·ops(역할 판정은 전역 게이트 `adminRbacMiddleware` → `shared/admin-roles.ts` SENSITIVE_MUTATIONS), 사유를 받아 감사 기록(admin_audit_logs)에 남긴다. 회수는 다음 요청부터 즉시 먹는다.
adminPartnerKeyRoutes.get('/api/admin/partner-keys', requireAdmin(), async (c) => {
  noStore(c)
  try {
    const DB = c.env.DB
    const rows = await adminListPartnerKeys(DB, { q: c.req.query('q'), includeRevoked: c.req.query('revoked') === '1' })
    const disabled = (await settingOn(DB, OPEN_API_KILL_SWITCH)) || (await settingOn(DB, PARTNER_API_KILL_SWITCH))
    return c.json({ success: true, data: rows, api_disabled: disabled })
  } catch (err) {
    return safeError(c, err, 'API 키 목록을 불러오지 못했습니다', '[admin-partner-keys]')
  }
})

adminPartnerKeyRoutes.post('/api/admin/partner-keys/:id/revoke', requireAdmin(), async (c) => {
  noStore(c)
  if (!isJson(c)) return c.json({ success: false, error: 'Content-Type 은 application/json 이어야 합니다' }, 415)
  try {
    const body = (await c.req.json().catch(() => ({}))) as { reason?: unknown }
    const reason = String(body?.reason ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 200)
    if (!reason) return c.json({ success: false, error: '회수 사유를 적어 주세요' }, 400)
    const before = await adminRevokePartnerKey(c.env.DB, Number(c.req.param('id')))
    if (!before) return c.json({ success: false, error: '회수할 키를 찾지 못했습니다(이미 회수됐을 수 있습니다)' }, 404)
    await writeAuditLog(c, {
      action: 'partner_key_revoke', targetType: 'user_api_key', targetId: before.id,
      before: { user_id: before.user_id, key_prefix: before.key_prefix, name: before.name, last_used_at: before.last_used_at },
      after: { revoked: true, reason },
    })
    return c.json({ success: true })
  } catch (err) {
    return safeError(c, err, 'API 키를 회수하지 못했습니다', '[admin-partner-keys]')
  }
})
