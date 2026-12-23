/**
 * 🏨 어드민: 숙소 영업신고 확인 (2026-12-23). 규칙 SSOT `shared/stay-permit.ts`.
 *
 *   GET   /stays/permits: 입점 숙소와 서류 상태(확인할 것이 위로)
 *   PATCH /stays/:productId/permit: { action: 'verify' | 'reject', reason? }
 *
 * 확인은 사람이 한다. 서류 없이 `verify` 할 수 없다. `reject` 는 서류가 없어도 된다(= 판매 멈춤).
 */
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Env } from '@/worker/types/env'
import { writeAuditLog } from '@/worker/middleware/admin-security'
import { safeError } from '@/worker/utils/safe-error'
import { swallow } from '@/worker/utils/swallow'
import { ensureSupplyMetaTable, getSupplyMeta, setSupplyMeta } from '@/worker/utils/product-supply-meta'
import { STAY_PERMIT_KEY as K, stayPermitOk, toStayPermitStatus } from '@/shared/stay-permit'

export const adminStayPermitRoutes = new Hono<{ Bindings: Env }>()

const ORDER = { pending: 0, none: 1, rejected: 2, verified: 3 } as const

adminStayPermitRoutes.get('/stays/permits', cors(), async (c) => {
  try {
    await ensureSupplyMetaTable(c.env.DB)
    const { results } = await c.env.DB.prepare(
      `SELECT p.id, p.name, p.is_active, p.created_at, p.seller_id, s.name AS seller_name, s.business_name, psi.address
         FROM products p LEFT JOIN sellers s ON s.id = p.seller_id LEFT JOIN product_stay_info psi ON psi.product_id = p.id
        WHERE p.category = 'stay_voucher' AND p.seller_id IS NOT NULL ORDER BY p.id DESC LIMIT 300`,
    ).all<{ id: number; name: string; is_active: number; created_at: string; seller_id: number; seller_name: string | null; business_name: string | null; address: string | null }>()
    const rows = results || []
    const meta = new Map<number, Record<string, string>>()
    for (let i = 0; i < rows.length; i += 90) for (const [k, v] of await getSupplyMeta(c.env.DB, rows.slice(i, i + 90).map((r) => r.id))) meta.set(k, v)
    const data = rows.map((r) => {
      const m = meta.get(r.id) ?? {}
      const status = toStayPermitStatus(m[K.status])
      return { ...r, status, kind: m[K.kind] || null, permit_no: m[K.no] || null, url: m[K.url] || null, reason: m[K.reason] || null,
        submitted_at: m[K.submittedAt] || null, checked_at: m[K.checkedAt] || null, on_sale: r.is_active === 1 && stayPermitOk({ ...r, status }) }
    }).sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.id - a.id)
    return c.json({ success: true, data })
  } catch (err) {
    return safeError(c, err, '숙소 서류 목록을 불러오지 못했습니다', '[admin-stay-permits]')
  }
})

adminStayPermitRoutes.patch('/stays/:productId/permit', cors(), async (c) => {
  try {
    const productId = Number(c.req.param('productId'))
    if (!Number.isInteger(productId) || productId <= 0) return c.json({ success: false, error: 'Invalid productId' }, 400)
    const body = await c.req.json<{ action?: string; reason?: string }>().catch(() => ({} as { action?: string; reason?: string }))
    if (body.action !== 'verify' && body.action !== 'reject') return c.json({ success: false, error: 'action 은 verify / reject' }, 400)
    const stay = await c.env.DB.prepare(`SELECT id, name, seller_id FROM products WHERE id = ? AND category = 'stay_voucher' AND seller_id IS NOT NULL`)
      .bind(productId).first<{ id: number; name: string; seller_id: number }>()
    if (!stay) return c.json({ success: false, error: '숙소 없음' }, 404)
    const m = (await getSupplyMeta(c.env.DB, [productId])).get(productId) ?? {}
    const verify = body.action === 'verify'
    const reason = String(body.reason || '').trim().slice(0, 300)
    if (verify && (!m[K.url] || !m[K.no])) return c.json({ success: false, error: '서류가 아직 없어요. 사장님이 올린 뒤에 확인할 수 있어요' }, 400)
    if (!verify && !reason) return c.json({ success: false, error: '이유를 적어 주세요(사장님에게 보여요)' }, 400)
    const adminId = String((c as unknown as { get: (k: string) => { id?: unknown } | undefined }).get('user')?.id ?? '')
    await setSupplyMeta(c.env.DB, productId, {
      [K.status]: verify ? 'verified' : 'rejected', [K.reason]: verify ? null : reason,
      [K.checkedAt]: new Date().toISOString(), [K.checkedBy]: adminId,
    })
    await writeAuditLog(c, { action: verify ? 'admin_verify_stay_permit' : 'admin_reject_stay_permit', targetType: 'product', targetId: String(productId),
      before: { status: toStayPermitStatus(m[K.status]) }, after: { status: verify ? 'verified' : 'rejected', ...(verify ? {} : { reason }) } })
    const { createDashboardNotification } = await import('../../../notifications/api/dashboard-notifications.routes')
    await createDashboardNotification(c.env.DB, 'seller', String(stay.seller_id), verify ? 'stay_permit_verified' : 'stay_permit_rejected',
      verify ? '숙소 영업신고 확인 완료' : '숙소 서류를 다시 올려 주세요',
      verify ? `${stay.name}: 이제 손님이 예약할 수 있어요` : `${stay.name}: ${reason}`, `/seller/products/${productId}/edit`).catch(swallow('stay-permit:notify'))
    return c.json({ success: true, data: { status: verify ? 'verified' : 'rejected' } })
  } catch (err) {
    return safeError(c, err, '처리 중 오류가 발생했습니다', '[admin-stay-permits]')
  }
})
