/**
 * 🏨 사장님·에이전시: 숙소 영업신고 서류 내기 (2026-12-23). 규칙 SSOT `shared/stay-permit.ts`.
 *
 *   GET  /stays/:productId/permit: 지금 상태
 *   POST /stays/:productId/permit: { kind, permit_no, url } 내기. 상태는 언제나 `pending` 이 된다(확인은 사람이).
 *
 * 에이전시 좌석은 자기가 맡은 숙소만 통과한다(`agency-product-scope` 의 permit).
 */
import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { verifyLogin } from '../../../worker/utils/login-token-policy'
import { safeError } from '@/worker/utils/safe-error'
import { swallow } from '@/worker/utils/swallow'
import { getSupplyMeta, setSupplyMeta } from '@/worker/utils/product-supply-meta'
import { STAY_PERMIT_KEY as K, isStayPermitKind, isStayPermitUrl, stayPermitOk, toStayPermitStatus } from '@/shared/stay-permit'

type Bindings = { DB: D1Database; JWT_SECRET: string }
export const sellerStayPermitRoutes = new Hono<{ Bindings: Bindings }>()

export interface OwnedStay { id: number; name: string; created_at: string; seller_id: number }

/** 이 토큰의 매장이 가진 숙소인가. 달력 연결 라우트도 같은 문을 쓴다. */
export async function ownedStay(c: Context<{ Bindings: Bindings }>): Promise<{ stay: OwnedStay } | { res: Response }> {
  const auth = c.req.header('Authorization') || ''
  let sellerId = 0
  if (auth.startsWith('Bearer ')) {
    try {
      const p = await verifyLogin(auth.substring(7), c.env.JWT_SECRET, 'HS256') as { type?: string; seller_id?: number }
      if (p.type === 'seller') sellerId = Number(p.seller_id) || 0
    } catch { /* 무효 토큰 = 로그인 안 함 */ }
  }
  if (!sellerId) return { res: c.json({ success: false, error: '인증 필요' }, 401) }
  const productId = Number(c.req.param('productId'))
  if (!Number.isInteger(productId) || productId <= 0) return { res: c.json({ success: false, error: 'Invalid productId' }, 400) }
  const stay = await c.env.DB.prepare(
    `SELECT id, name, created_at, seller_id FROM products WHERE id = ? AND seller_id = ? AND category = 'stay_voucher'`,
  ).bind(productId, sellerId).first<OwnedStay>()
  return stay ? { stay } : { res: c.json({ success: false, error: '숙소를 찾을 수 없어요' }, 404) }
}

/** 숙소를 막 등록했을 때: 서류를 올려야 손님에게 보인다고 알린다. 실패해도 등록은 막지 않는다. */
export async function notifyStayPermitNeeded(DB: D1Database, productId: number, sellerId: number): Promise<void> {
  try {
    const { createDashboardNotification } = await import('../../notifications/api/dashboard-notifications.routes')
    await createDashboardNotification(DB, 'seller', String(sellerId), 'stay_permit_needed', '영업신고증을 올려 주세요', '숙소는 영업신고를 확인한 뒤 손님에게 보여요', `/seller/products/${productId}/edit`)
  } catch (e) { swallow('stay-permit:needed')(e) }
}

sellerStayPermitRoutes.get('/stays/:productId/permit', cors(), async (c) => {
  try {
    const o = await ownedStay(c)
    if ('res' in o) return o.res
    const m = (await getSupplyMeta(c.env.DB, [o.stay.id])).get(o.stay.id) ?? {}
    const status = toStayPermitStatus(m[K.status])
    return c.json({ success: true, data: {
      status, kind: m[K.kind] || null, permit_no: m[K.no] || '', url: m[K.url] || '',
      reason: status === 'rejected' ? m[K.reason] || null : null,
      on_sale: stayPermitOk({ status, created_at: o.stay.created_at, seller_id: o.stay.seller_id }),
    } })
  } catch (err) {
    return safeError(c, err, '영업신고 상태를 불러오지 못했어요', '[stay-permit]')
  }
})

sellerStayPermitRoutes.post('/stays/:productId/permit', cors(), async (c) => {
  try {
    const o = await ownedStay(c)
    if ('res' in o) return o.res
    const body = await c.req.json<{ kind?: unknown; permit_no?: unknown; url?: unknown }>().catch(() => ({} as { kind?: unknown; permit_no?: unknown; url?: unknown }))
    const permitNo = String(body.permit_no ?? '').trim().slice(0, 60)
    if (!isStayPermitKind(body.kind)) return c.json({ success: false, error: '서류 종류를 골라 주세요' }, 400)
    if (permitNo.length < 3) return c.json({ success: false, error: '신고번호(등록번호)를 적어 주세요' }, 400)
    if (!isStayPermitUrl(body.url)) return c.json({ success: false, error: '서류 사진을 올려 주세요' }, 400)
    await setSupplyMeta(c.env.DB, o.stay.id, {
      [K.kind]: body.kind, [K.no]: permitNo, [K.url]: body.url,
      [K.status]: 'pending', [K.reason]: null, [K.checkedAt]: null, [K.checkedBy]: null, [K.submittedAt]: new Date().toISOString(),
    })
    const { createDashboardNotification } = await import('../../notifications/api/dashboard-notifications.routes')
    await createDashboardNotification(c.env.DB, 'admin', null, 'stay_permit_submitted', '숙소 영업신고 확인', `${o.stay.name}: 서류를 확인해 주세요`, '/admin/stays').catch(swallow('stay-permit:notify'))
    return c.json({ success: true, data: { status: 'pending' } })
  } catch (err) {
    return safeError(c, err, '서류를 저장하지 못했어요', '[stay-permit]')
  }
})
