/**
 * 🔗 POST /api/admin/partner-pool/email-lookup { business_nos: string[], all?: boolean }
 *   사업자등록번호로 업체 풀의 이메일을 돌려준다(읽기 전용). 근거·규칙: `company-email-lookup.ts`.
 *   인증은 마운트하는 쪽(`partner-pool.routes.ts`)의 `requireAdmin()` 이 `'*'` 로 건다 — 반드시 그 뒤에 마운트.
 *   POST 인 이유: 번호 500개는 주소창에 못 싣고, 번호가 접속 기록(URL)에 남지 않게 하려는 것.
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { adsLeadsDb } from '../../../shared/ads/leads-db'
import { safeError } from '../../../worker/utils/safe-error'
import { LOOKUP_MAX, PUBLIC_SOURCES, normalizeBusinessNos, lookupEmailsByBusinessNo } from './company-email-lookup'

export const partnerPoolEmailLookupRoutes = new Hono<{ Bindings: Env }>()

partnerPoolEmailLookupRoutes.post('/email-lookup', async (c) => {
  try {
    const b = await c.req.json().catch(() => ({})) as { business_nos?: unknown; all?: unknown }
    const raw = Array.isArray(b.business_nos) ? b.business_nos : []
    if (raw.length > LOOKUP_MAX) return c.json({ success: false, error: `한 번에 ${LOOKUP_MAX}개까지 조회할 수 있습니다`, code: 'TOO_MANY' }, 400)
    const nos = normalizeBusinessNos(raw)
    const all = b.all === true
    const matches = await lookupEmailsByBusinessNo(adsLeadsDb(c.env), nos, all)
    return c.json({ success: true, requested: raw.length, valid: nos.length, matched: matches.length, sources: all ? 'all' : PUBLIC_SOURCES, matches })
  } catch (err) {
    return safeError(c, err, '이메일 조회 중 오류가 발생했습니다', '[partner-pool/email-lookup]')
  }
})
