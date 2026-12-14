/**
 * 🔑 2026-12-14 공개 API 2단계 — 파트너 키 관리 + 키 인증 읽기 API.
 *
 * ## 두 덩어리
 *   A. **키 관리** `/api/open/keys` — 로그인한 유저가 자기 키를 만들고·보고·지운다(카카오 세션 쿠키).
 *      전역 CORS(허용 출처·자격 있음)를 그대로 탄다 — 다른 사이트가 손님 대신 키를 만들 수 없다.
 *      쓰기는 `Content-Type: application/json` 만 받는다(폼 전송 CSRF 차단 — 폼은 JSON 을 못 보낸다).
 *   B. **파트너 API** `/api/open/v1/partner/*` — `Authorization: Bearer urk_…` 로만. 읽기 셋.
 *      **CORS 를 열지 않는다**(Access-Control-Allow-Origin 없음 · 사전요청이 Authorization 을 허락하지 않음).
 *      즉 브라우저 화면 코드에서는 호출이 안 된다 — 키가 웹페이지 소스에 박혀 새는 길을 처음부터 막는다.
 *      응답은 `Cache-Control: no-store` · `Vary: Authorization`(엣지·브라우저가 남의 응답을 섞지 않게).
 *
 * ## 막는 것
 *   - 키 추측: 256비트 난수라 사실상 불가 + 같은 IP 의 인증 실패를 분당 20회로 끊는다.
 *   - 과호출: 키당 분당 120회(isolate 메모리 — 전역 정확한 한도는 아니다, 아래 한계).
 *   - IDOR: 모든 조회·회수가 `user_id = 키 주인` 조건을 단다. 경로·쿼리로 남의 id 를 받지 않는다.
 *   - 정보 과다: 성과는 합계만(주문·구매자 없음). 오류는 `safeError`(DB 원문 미노출).
 *
 * ## 이 파일이 **못** 막는 것 (과신 금지)
 *   - isolate 메모리 한도는 Cloudflare 가 요청을 여러 isolate 로 흩으면 그만큼 느슨해진다. 정확한 전역 한도가
 *     필요해지면 D1/KV 카운터로 바꿀 것(지금은 요청마다 D1 쓰기를 피하는 쪽을 골랐다).
 *   - 키 주인이 자기 서버에서 키를 흘리면 막을 수 없다 — 그래서 회수가 즉시 먹고, 키로 할 수 있는 일이 읽기뿐이다.
 */
import { Hono } from 'hono'
import type { Context, Next } from 'hono'
import type { Env } from '@/worker/types/env'
import { requireUser } from '@/worker/middleware/auth'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { safeError } from '@/worker/utils/safe-error'
import { settingOn } from '@/worker/utils/owner-nudges'
import {
  PARTNER_API_KILL_SWITCH, PARTNER_KEY_MAX_ACTIVE, PARTNER_PER_MIN, AUTH_FAIL_PER_MIN,
  cleanKeyName, createPartnerKey, listPartnerKeys, partnerKeyFromHeader, revokePartnerKey, verifyPartnerKey,
  type PartnerIdentity,
} from './partner-keys'
import { listPartnerDeals, partnerStats } from './partner-data'
import { OPEN_API_BASE, OPEN_API_KILL_SWITCH, normalizeSearch } from './open-deals'

type PartnerVars = { partner: PartnerIdentity }
export const openApiPartnerRoutes = new Hono<{ Bindings: Env; Variables: PartnerVars }>()

const noStore = (c: Context) => {
  c.header('Cache-Control', 'no-store')
  c.header('Vary', 'Authorization, Cookie')
}

// ── 분당 한도 (isolate 메모리) ────────────────────────────────────
function makeLimiter(max: number) {
  const m = new Map<string, { win: number; n: number }>()
  return (key: string, nowMs = Date.now()): boolean => {
    const win = Math.floor(nowMs / 60_000)
    const cur = m.get(key)
    if (!cur || cur.win !== win) {
      if (m.size > 5000) m.clear()
      m.set(key, { win, n: 1 })
      return true
    }
    cur.n += 1
    return cur.n <= max
  }
}
export const partnerKeyAllowed = makeLimiter(PARTNER_PER_MIN)
export const authFailAllowed = makeLimiter(AUTH_FAIL_PER_MIN)

const userIdOf = (c: Context): number | null => {
  const u = c.get('user' as never) as { id?: unknown } | undefined
  const n = Number(u?.id)
  return Number.isInteger(n) && n > 0 ? n : null
}

const isJson = (c: Context) => (c.req.header('Content-Type') || '').toLowerCase().startsWith('application/json')

// ── A. 키 관리 (로그인 유저) ───────────────────────────────────────
openApiPartnerRoutes.get('/api/open/keys', requireUser(), async (c) => {
  noStore(c)
  const uid = userIdOf(c)
  if (!uid) return c.json({ success: false, error: '로그인이 필요합니다' }, 401)
  try {
    const keys = await listPartnerKeys(c.env.DB, uid)
    return c.json({ success: true, data: keys, max_active: PARTNER_KEY_MAX_ACTIVE })
  } catch (err) {
    return safeError(c, err, 'API 키 목록을 불러오지 못했습니다', '[partner-keys]')
  }
})

openApiPartnerRoutes.post(
  '/api/open/keys',
  requireUser(),
  rateLimit({ action: 'partner_key_create', max: 10, windowSec: 3600 }),
  async (c) => {
    noStore(c)
    if (!isJson(c)) return c.json({ success: false, error: 'Content-Type 은 application/json 이어야 합니다' }, 415)
    const uid = userIdOf(c)
    if (!uid) return c.json({ success: false, error: '로그인이 필요합니다' }, 401)
    try {
      const body = (await c.req.json().catch(() => ({}))) as { name?: unknown }
      const r = await createPartnerKey(c.env.DB, uid, cleanKeyName(body?.name))
      if (!r.ok) return c.json({ success: false, error: `활성 키는 ${PARTNER_KEY_MAX_ACTIVE}개까지입니다. 안 쓰는 키를 지운 뒤 만들어 주세요` }, 409)
      // 원문 키는 이 응답에서만 나간다. 다시 보여 줄 방법이 없다(서버엔 해시뿐).
      return c.json({ success: true, data: { ...r.row, key: r.key } }, 201)
    } catch (err) {
      return safeError(c, err, 'API 키를 만들지 못했습니다', '[partner-keys]')
    }
  },
)

openApiPartnerRoutes.delete('/api/open/keys/:id', requireUser(), async (c) => {
  noStore(c)
  const uid = userIdOf(c)
  if (!uid) return c.json({ success: false, error: '로그인이 필요합니다' }, 401)
  try {
    const ok = await revokePartnerKey(c.env.DB, uid, Number(c.req.param('id')))
    if (!ok) return c.json({ success: false, error: '지울 키를 찾지 못했습니다' }, 404)
    return c.json({ success: true })
  } catch (err) {
    return safeError(c, err, 'API 키를 지우지 못했습니다', '[partner-keys]')
  }
})

// ── B. 파트너 API (Bearer 키) ─────────────────────────────────────
const UNAUTHORIZED = { success: false, error: 'API 키가 없거나 유효하지 않습니다. Authorization: Bearer urk_… 헤더로 보내 주세요' }

async function partnerAuth(c: Context<{ Bindings: Env; Variables: PartnerVars }>, next: Next) {
  noStore(c)
  // 브라우저 사전요청 — CORS 헤더 없이 204. 브라우저는 그 뒤 본 요청을 막는다(키를 웹페이지에서 쓰지 못하게). 인증 실패로 세지 않는다.
  if (c.req.method === 'OPTIONS') return c.body(null, 204)
  const ip = c.req.header('CF-Connecting-IP') || 'unknown'
  if (c.req.query('key') || c.req.query('api_key')) {
    // 쿼리스트링 키는 로그·리퍼러에 남는다 — 받지 않고, 왜 안 받는지 알려 준다.
    return c.json({ success: false, error: '키는 주소(쿼리)에 넣지 말고 Authorization 헤더로 보내 주세요. 이 키는 주소에 노출됐으니 지우고 새로 만드세요' }, 400)
  }
  const key = partnerKeyFromHeader(c.req.header('Authorization'))
  const DB = c.env.DB
  if (!DB) return c.json({ success: false, error: '잠시 후 다시 시도해 주세요' }, 503)
  if (!key) {
    if (!authFailAllowed(ip)) return c.json({ success: false, error: '인증 실패가 너무 많습니다. 1분 뒤 다시 시도해 주세요' }, 429)
    c.header('WWW-Authenticate', 'Bearer realm="urdeal"')
    return c.json(UNAUTHORIZED, 401)
  }
  if ((await settingOn(DB, OPEN_API_KILL_SWITCH)) || (await settingOn(DB, PARTNER_API_KILL_SWITCH))) {
    return c.json({ success: false, error: '파트너 API 가 잠시 닫혀 있습니다' }, 503)
  }
  const who = await verifyPartnerKey(DB, key)
  if (!who) {
    if (!authFailAllowed(ip)) return c.json({ success: false, error: '인증 실패가 너무 많습니다. 1분 뒤 다시 시도해 주세요' }, 429)
    c.header('WWW-Authenticate', 'Bearer realm="urdeal", error="invalid_token"')
    return c.json(UNAUTHORIZED, 401)
  }
  if (!partnerKeyAllowed(`k:${who.keyId}`)) {
    c.header('Retry-After', '60')
    return c.json({ success: false, error: `키당 분당 ${PARTNER_PER_MIN}회까지입니다` }, 429)
  }
  c.set('partner', who)
  await next()
}

openApiPartnerRoutes.use('/api/open/v1/partner/*', partnerAuth)

openApiPartnerRoutes.get('/api/open/v1/partner/me', (c) => {
  const p = c.get('partner')
  return c.json({
    success: true,
    data: {
      user_id: p.userId,
      handle: p.handle,
      ushop_url: p.handle ? `${OPEN_API_BASE}/u/${encodeURIComponent(p.handle)}` : null,
      referral_param: `ref=${p.userId}`,
    },
  })
})

openApiPartnerRoutes.get('/api/open/v1/partner/deals', async (c) => {
  const p = c.get('partner')
  try {
    const r = await listPartnerDeals(c.env.DB, p.userId, normalizeSearch(c.req.query()))
    return c.json({ success: true, data: r.deals, page: r.page, limit: r.limit, has_more: r.has_more, active_contracts: r.active_contracts })
  } catch (err) {
    return safeError(c, err, '소개 가능한 이용권을 불러오지 못했습니다', '[partner-api]')
  }
})

openApiPartnerRoutes.get('/api/open/v1/partner/stats', async (c) => {
  const p = c.get('partner')
  try {
    const data = await partnerStats(c.env.DB, p.userId, Number(c.req.query('days') ?? 90))
    return c.json({ success: true, data })
  } catch (err) {
    return safeError(c, err, '소개 성과를 불러오지 못했습니다', '[partner-api]')
  }
})
