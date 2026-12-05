/**
 * 🔗 사업자등록번호 → 업체 이메일 조회 (읽기 + 못 찾은 번호는 원부 조회 대기열에 쌓기). 근거·규칙: `company-email-lookup.ts`.
 *
 *   두 입구가 같은 처리를 쓴다:
 *   ① `POST /api/admin/partner-pool/email-lookup` — 어드민 JWT(마운트하는 `partner-pool.routes.ts` 의 `requireAdmin()` 뒤)
 *   ② `POST /api/partner-email-lookup` — **조회 전용 열쇠**(`X-Lookup-Key`). ur-team.com 서버가 쓴다.
 *      최고 관리자 계정을 다른 서버에 넣지 않으려고 따로 둔다. 열쇠는 해시만 저장하고(`platform_settings`),
 *      어드민이 `POST /api/admin/partner-pool/email-lookup/key` 로 새로 발급하면 옛 열쇠는 그 즉시 무효다.
 *   POST 인 이유: 번호 500개는 주소창에 못 싣고, 번호가 접속 기록(URL)에 남지 않게 하려는 것.
 */
import { Hono, type Context } from 'hono'
import type { Env } from '@/worker/types/env'
import { adsLeadsDb } from '../../../shared/ads/leads-db'
import { safeError } from '../../../worker/utils/safe-error'
import { LOOKUP_MAX, PUBLIC_SOURCES, normalizeBusinessNos, lookupEmailsByBusinessNo, type EmailLookupHit } from './company-email-lookup'
import { enqueueMissingBizNos } from './company-bizno-queue'

export const LOOKUP_KEY_SETTING = 'ads_email_lookup_key_sha256'

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** 길이가 같은 두 16진 문자열을 시간 차 없이 비교한다. */
export function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length || !a.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

/** ur-ads 로 바로 조회 — 서비스바인딩이 없거나 실패하면 빈 결과(호출부는 대기열로 넘어간다). */
async function callNow(env: Env, lookup: string[], status: string[]): Promise<{ results: Array<{ business_no: string; email?: string; masked?: boolean; source?: string }>; status: Record<string, string> }> {
  const ads = (env as unknown as { ADS?: { fetch: (r: Request) => Promise<Response> } }).ADS
  if (!ads?.fetch || (!lookup.length && !status.length)) return { results: [], status: {} }
  const r = await ads.fetch(new Request('https://ur-ads/__ads/bizno-lookup-now', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lookup, status }) })).catch(() => null)
  const j = r?.ok ? await r.json().catch(() => null) as { ok?: boolean; results?: Array<{ business_no: string; email?: string; masked?: boolean; source?: string }>; status?: Record<string, string> } | null : null
  return { results: j?.ok ? j.results || [] : [], status: j?.ok ? j.status || {} : {} }
}

async function handleLookup(c: Context<{ Bindings: Env }>) {
  try {
    const b = await c.req.json().catch(() => ({})) as { business_nos?: unknown; all?: unknown }
    const raw = Array.isArray(b.business_nos) ? b.business_nos : []
    if (raw.length > LOOKUP_MAX) return c.json({ success: false, error: `한 번에 ${LOOKUP_MAX}개까지 조회할 수 있습니다`, code: 'TOO_MANY' }, 400)
    const nos = normalizeBusinessNos(raw)
    const all = b.all === true
    const DB = adsLeadsDb(c.env)
    const matches: Array<EmailLookupHit & { status?: string }> = await lookupEmailsByBusinessNo(DB, nos, all)
    // ⚡ 풀에 없는 번호는 **지금** 원부에 묻는다(최대 100개) + 요청한 번호 전부의 국세청 영업 상태. 근거: company-bizno-queue.ts lookupBiznoNow.
    //   ur-ads 가 없거나 실패하면 예전처럼 대기열에만 올린다(2시간마다 처리) — 조회 자체는 실패시키지 않는다.
    const hit = new Set(matches.map(m => m.business_no))
    const misses = nos.filter(n => !hit.has(n))
    const live = await callNow(c.env, misses, nos)
    for (const r of live.results) if (r.email && !hit.has(r.business_no)) { matches.push({ business_no: r.business_no, email: r.email, source: r.source || 'commerce', company_name: '' }); hit.add(r.business_no) }
    for (const m of matches) if (live.status[m.business_no]) m.status = live.status[m.business_no]
    const masked = live.results.filter(r => r.masked).map(r => r.business_no)
    // 이번에 못 물은 번호(100개 초과 · 마감 · 오류)는 대기열로 — 풀에 번호 자체가 없는 것만 쌓인다.
    const queued = await enqueueMissingBizNos(DB, nos.filter(n => !hit.has(n))).catch(() => 0)
    return c.json({ success: true, requested: raw.length, valid: nos.length, matched: matches.length, queued, looked_up_now: live.results.length,
      sources: all ? 'all' : PUBLIC_SOURCES, matches, masked, status: live.status })
  } catch (err) {
    return safeError(c, err, '이메일 조회 중 오류가 발생했습니다', '[email-lookup]')
  }
}

/** ① 어드민 입구 + 열쇠 발급 — 인증은 마운트하는 쪽이 건다. */
export const partnerPoolEmailLookupRoutes = new Hono<{ Bindings: Env }>()
partnerPoolEmailLookupRoutes.post('/email-lookup', handleLookup)
partnerPoolEmailLookupRoutes.post('/email-lookup/key', async (c) => {
  try {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const key = 'urk_' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
    await c.env.DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)').bind(LOOKUP_KEY_SETTING, await sha256Hex(key)).run()
    return c.json({ success: true, key, note: '이 열쇠는 지금 한 번만 보입니다. 새로 발급하면 옛 열쇠는 바로 무효가 됩니다.' })
  } catch (err) {
    return safeError(c, err, '열쇠 발급 중 오류가 발생했습니다', '[email-lookup/key]')
  }
})

/** ② 열쇠 입구 — 열쇠가 없거나 틀리면 401. 발급 전이면 아무 열쇠도 통하지 않는다. */
export const emailLookupKeyRoutes = new Hono<{ Bindings: Env }>()
emailLookupKeyRoutes.post('/', async (c) => {
  const given = (c.req.header('X-Lookup-Key') || '').trim()
  const row = await c.env.DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(LOOKUP_KEY_SETTING).first<{ value: string }>().catch(() => null)
  if (!given || !row?.value || !sameHex(await sha256Hex(given), row.value)) return c.json({ success: false, error: 'Unauthorized' }, 401)
  return handleLookup(c)
})
