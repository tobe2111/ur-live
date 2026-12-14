/**
 * 🔑 공개 API 2단계 — 파트너 키·파트너 API 보안 가드 (2026-12-14 대표 *"2단계도 이어서"* · *"보안 문제도 신경 최대한"*)
 *
 * 지키는 것:
 *  ① 키 — 256비트 난수 · 원문 미저장(해시만 INSERT) · 형식 검사 · 헤더로만(쿼리 거절)
 *  ② 인증 — 키 없음/틀림/회수/정지 계정 = 401(이유 구분 없음) · 끄개 503 · 키당·IP당 분당 한도
 *  ③ 노출 — CORS 미허용(브라우저 코드에 키를 못 박게) · no-store · Vary
 *  ④ IDOR — 목록·회수가 user_id 조건을 단다
 *  ⑤ 소개비 표시 = 결제 경로 조건(계약·marketing_enabled·referral_disabled·차단) — 과대 표시 0
 *  ⑥ 성과 — 합계만(주문 번호·구매자 없음) · 링크 소개비만(영입·중개 몫 제외)
 *
 * ⚠️ 못 막는 것: 실제 D1 에서 SQL 이 맞는 행을 고르는지(문자열로만 본다 — 라이브 E4),
 *    isolate 메모리 한도가 여러 isolate 에 흩어질 때의 실제 전역 한도, 키 주인이 스스로 키를 흘리는 것.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  generatePartnerKey, hashPartnerKey, isWellFormedPartnerKey, partnerKeyFromHeader, cleanKeyName, needsTouch,
  createPartnerKey, revokePartnerKey, listPartnerKeys, verifyPartnerKey, PARTNER_KEY_MAX_ACTIVE, PARTNER_PER_MIN,
} from '@/features/open-api/partner-keys'
import { listPartnerDeals, partnerStats, referralUrl } from '@/features/open-api/partner-data'
import { openApiPartnerRoutes, partnerKeyAllowed } from '@/features/open-api/open-api-partner.routes'
import { openDealWhereSql, normalizeSearch } from '@/features/open-api/open-deals'
import { renderDevelopersMarkdown } from '@/features/open-api/developer-docs'

type Call = { sql: string; binds: unknown[] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const jsonOf = async (r: Response) => (await r.json()) as any
/** SQL 조각으로 답을 고르는 가짜 D1. 모든 SQL·바인드를 기록한다. */
function routedDb(route: (sql: string, binds: unknown[]) => { rows?: Record<string, unknown>[]; changes?: number; lastId?: number }) {
  const calls: Call[] = []
  const db = {
    prepare(sql: string) {
      const rec: Call = { sql, binds: [] }
      calls.push(rec)
      const stmt = {
        bind(...b: unknown[]) { rec.binds = b; return stmt },
        async all() { return { results: route(sql, rec.binds).rows ?? [] } },
        async first() { return (route(sql, rec.binds).rows ?? [])[0] ?? null },
        async run() { const r = route(sql, rec.binds); return { meta: { changes: r.changes ?? 0, last_row_id: r.lastId ?? 0 } } },
      }
      return stmt
    },
  }
  return { db: db as unknown as D1Database, calls }
}

describe('① 키 생성·형식', () => {
  it('urk_ + base64url 43자(32바이트) · 매번 다르다', () => {
    const a = generatePartnerKey(), b = generatePartnerKey()
    expect(a).toMatch(/^urk_[A-Za-z0-9_-]{43}$/)
    expect(a).not.toBe(b)
    expect(isWellFormedPartnerKey(a)).toBe(true)
  })
  it('해시는 결정적이고 원문을 담지 않는다', async () => {
    const k = generatePartnerKey()
    const h = await hashPartnerKey(k)
    expect(h).toBe(await hashPartnerKey(k))
    expect(h).not.toContain(k.slice(4, 20))
  })
  it.each([
    ['Bearer 정상', (k: string) => `Bearer ${k}`, true],
    ['소문자 bearer', (k: string) => `bearer ${k}`, true],
    ['접두어 없음', (k: string) => k, false],
    ['다른 토큰(JWT)', () => 'Bearer eyJhbGciOiJIUzI1NiJ9.x.y', false],
    ['짧은 키', () => 'Bearer urk_abc', false],
    ['빈 값', () => '', false],
  ])('%s', (_n, make, ok) => {
    const k = generatePartnerKey()
    expect(partnerKeyFromHeader(make(k)) !== null).toBe(ok)
  })
  it('키 이름: 꺾쇠·제어문자 제거 · 40자 · 빈 값 기본', () => {
    expect(cleanKeyName('<script>alert(1)</script>')).not.toMatch(/[<>]/)
    expect(cleanKeyName('a\u0000b\nc')).toBe('abc')
    expect(cleanKeyName('x'.repeat(100))).toHaveLength(40)
    expect(cleanKeyName(undefined)).toBe('내 API 키')
  })
  it('last_used_at 은 5분에 한 번만 갱신(D1 UTC 문자열 해석)', () => {
    const now = Date.parse('2026-12-14T10:00:00Z')
    expect(needsTouch(null, now)).toBe(true)
    expect(needsTouch('2026-12-14 09:58:00', now)).toBe(false)
    expect(needsTouch('2026-12-14 09:54:59', now)).toBe(true)
  })
})

describe('① 원문 미저장 · ④ 본인 키만', () => {
  it('INSERT 바인드에 원문 키가 없다(해시·앞 8자만)', async () => {
    const { db, calls } = routedDb((sql) => (sql.includes('COUNT(*)') ? { rows: [{ n: 0 }] } : { changes: 1, lastId: 7 }))
    const r = await createPartnerKey(db, 3, '내 블로그')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const ins = calls.find((c) => c.sql.startsWith('INSERT INTO user_api_keys'))!
    expect(ins.binds).not.toContain(r.key)
    expect(ins.binds).toContain(await hashPartnerKey(r.key))
    expect(ins.binds).toContain(r.key.slice(0, 8))
  })
  it(`활성 키 ${PARTNER_KEY_MAX_ACTIVE}개면 더 못 만든다`, async () => {
    const { db, calls } = routedDb((sql) => (sql.includes('COUNT(*)') ? { rows: [{ n: PARTNER_KEY_MAX_ACTIVE }] } : {}))
    expect(await createPartnerKey(db, 3, 'x')).toEqual({ ok: false, reason: 'limit' })
    expect(calls.some((c) => c.sql.startsWith('INSERT'))).toBe(false)
  })
  it('회수·목록은 user_id 조건을 단다(남의 키 id 로는 못 지운다)', async () => {
    const { db, calls } = routedDb(() => ({ changes: 0 }))
    expect(await revokePartnerKey(db, 3, 99)).toBe(false)
    const upd = calls.find((c) => c.sql.includes('SET revoked_at'))!
    expect(upd.sql).toMatch(/id = \? AND user_id = \? AND revoked_at IS NULL/)
    expect(upd.binds).toEqual([99, 3])
    await listPartnerKeys(db, 3)
    const sel = calls.find((c) => c.sql.includes('FROM user_api_keys') && c.sql.includes('key_prefix') && c.sql.startsWith('SELECT'))!
    expect(sel.sql).toContain('user_id = ?')
    expect(sel.sql).not.toMatch(/token_hash/) // 목록은 해시도 안 싣는다
  })
  it('검증은 회수·정지 계정을 거른다', async () => {
    const { db, calls } = routedDb(() => ({ rows: [] }))
    expect(await verifyPartnerKey(db, generatePartnerKey())).toBeNull()
    const q = calls.find((c) => c.sql.includes('JOIN users'))!.sql
    expect(q).toContain('k.revoked_at IS NULL')
    expect(q).toMatch(/NOT IN \('suspended'/)
  })
  it('형식이 틀린 키는 DB 를 치지 않는다', async () => {
    const { db, calls } = routedDb(() => ({ rows: [] }))
    expect(await verifyPartnerKey(db, 'urk_short')).toBeNull()
    expect(calls).toHaveLength(0)
  })
})

/** 파트너 라우트를 가짜 DB 로 돌린다. key 가 맞으면 user 3 으로 인증. */
async function call(path: string, opts: { auth?: string; killed?: boolean; userStatusOk?: boolean } = {}) {
  const good = generatePartnerKey()
  const goodHash = await hashPartnerKey(good)
  const { db, calls } = routedDb((sql, b) => {
    if (sql.includes('platform_settings')) return { rows: opts.killed ? [{ value: 'true' }] : [] }
    if (sql.includes('JOIN users')) return { rows: b[0] === goodHash && opts.userStatusOk !== false ? [{ id: 1, user_id: 3, last_used_at: null, handle: 'jiwon' }] : [] }
    if (sql.includes('FROM seller_influencer_deals')) return { rows: [{ seller_id: 11, commission_pct: 7 }] }
    if (sql.includes('FROM products p')) return { rows: [{ id: 501, name: '김밥', price: 5000, original_price: 7000, seller_id: 11, category: 'meal_voucher' }, { id: 502, name: '다른 가게', price: 5000, seller_id: 12, category: 'meal_voucher' }] }
    return { rows: [], changes: 1 }
  })
  const headers: Record<string, string> = {}
  const auth = opts.auth === 'good' ? `Bearer ${good}` : opts.auth
  if (auth) headers.Authorization = auth
  const res = await openApiPartnerRoutes.request(path, { headers }, { DB: db })
  return { res, calls, good }
}

describe('② 인증 · ③ 노출', () => {
  it('키 없음 → 401 + WWW-Authenticate · CORS 없음 · no-store', async () => {
    const { res } = await call('/api/open/v1/partner/deals')
    expect(res.status).toBe(401)
    expect(res.headers.get('WWW-Authenticate')).toMatch(/^Bearer/)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })
  it('틀린 키 → 401 (이유를 구분해 알려 주지 않는다)', async () => {
    const a = await call('/api/open/v1/partner/me', { auth: `Bearer ${generatePartnerKey()}` })
    const b = await call('/api/open/v1/partner/me')
    expect(a.res.status).toBe(401)
    expect((await jsonOf(a.res)).error).toBe((await jsonOf(b.res)).error)
  })
  it('정지·탈퇴 계정의 키 → 401', async () => {
    const { res } = await call('/api/open/v1/partner/me', { auth: 'good', userStatusOk: false })
    expect(res.status).toBe(401)
  })
  it('주소에 키를 넣으면 거절하고 노출됐다고 알린다', async () => {
    const { res } = await call(`/api/open/v1/partner/me?key=${generatePartnerKey()}`)
    expect(res.status).toBe(400)
    expect((await jsonOf(res)).error).toContain('지우고 새로')
  })
  it('끄개 → 503', async () => {
    const { res } = await call('/api/open/v1/partner/me', { auth: 'good', killed: true })
    expect(res.status).toBe(503)
  })
  it('브라우저 사전요청 → 204 인데 CORS 허락 헤더 없음(본 요청이 막힌다)', async () => {
    const res = await openApiPartnerRoutes.request('/api/open/v1/partner/me', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Headers': 'authorization' } }, { DB: routedDb(() => ({})).db })
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(res.headers.get('Access-Control-Allow-Headers')).toBeNull()
  })
  it('정상 키 → 200 · CORS 없음 · Vary: Authorization', async () => {
    const { res } = await call('/api/open/v1/partner/me', { auth: 'good' })
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(res.headers.get('Vary')).toContain('Authorization')
    const j = await jsonOf(res)
    expect(j.data).toMatchObject({ user_id: 3, handle: 'jiwon', referral_param: 'ref=3' })
  })
  it(`키당 분당 ${PARTNER_PER_MIN}회 한도`, () => {
    const t = Date.parse('2026-12-14T10:00:30Z')
    for (let i = 0; i < PARTNER_PER_MIN; i++) expect(partnerKeyAllowed('k:test', t)).toBe(true)
    expect(partnerKeyAllowed('k:test', t)).toBe(false)
    expect(partnerKeyAllowed('k:test', t + 60_000)).toBe(true)
  })
  it('공개 API 사전요청은 Authorization 헤더를 허락하지 않는다(브라우저에서 키 사용 불가)', () => {
    const src = readFileSync('src/features/open-api/open-api-public.routes.ts', 'utf8')
    const allow = /Access-Control-Allow-Headers', '([^']+)'/.exec(src)![1]
    expect(allow).not.toMatch(/authorization/i)
    const partner = readFileSync('src/features/open-api/open-api-partner.routes.ts', 'utf8')
    expect(partner).not.toMatch(/c\.header\('Access-Control-Allow-Origin'/)
    expect(partner).not.toMatch(/publicCache|edgeCache/) // 키별 응답을 엣지가 섞어 내지 않게
  })
  it('키 관리 쓰기는 JSON 만(폼 CSRF 차단) · 발급에 한도', () => {
    const partner = readFileSync('src/features/open-api/open-api-partner.routes.ts', 'utf8')
    expect(partner).toMatch(/if \(!isJson\(c\)\) return c\.json\([^)]*\}, 415\)/)
    expect(partner).toMatch(/rateLimit\(\{ action: 'partner_key_create'/)
    expect(partner.match(/requireUser\(\)/g)?.length).toBe(3)
  })
})

describe('⑤ 소개비 표시 = 결제 경로 조건', () => {
  it('계약 매장만 · 세 조건 · 공개 술어 그대로 · 링크에 ref', async () => {
    const { res, calls } = await call('/api/open/v1/partner/deals', { auth: 'good' })
    expect(res.status).toBe(200)
    const j = await jsonOf(res)
    expect(j.data.map((d: { id: number }) => d.id)).toEqual([501]) // 계약 없는 매장(12)의 상품은 빠진다
    expect(j.data[0]).toMatchObject({ referral_pct: 7, referral_url: referralUrl(501, 3) })
    expect(j.data[0]).not.toHaveProperty('seller_id')
    const q = calls.find((c) => c.sql.includes('FROM products p'))!.sql
    expect(q).toContain(openDealWhereSql())
    expect(q).toContain('COALESCE(p.referral_disabled, 0) = 0')
    expect(q).toContain('COALESCE(ms.marketing_enabled, 1) = 1')
    expect(q).toContain('FROM seller_blocked_influencers')
  })
  it('계약이 없으면 상품 조회도 안 한다', async () => {
    const { db, calls } = routedDb(() => ({ rows: [] }))
    const r = await listPartnerDeals(db, 3, normalizeSearch({}))
    expect(r.deals).toEqual([])
    expect(calls.some((c) => c.sql.includes('FROM products p'))).toBe(false)
  })
  it('결제 경로와 같은 조건 문구를 쓴다(group-buy.routes 대조)', () => {
    const pay = readFileSync('src/features/group-buy/api/group-buy.routes.ts', 'utf8')
    expect(pay).toContain('seller_blocked_influencers WHERE seller_id = ? AND influencer_id = ? AND unblocked_at IS NULL')
    expect(pay).toContain('COALESCE(marketing_enabled, 1) AS marketing_enabled')
    expect(pay).toContain('.referral_disabled) === 1')
  })
})

describe('⑥ 성과는 합계만', () => {
  it('주문·구매자 컬럼을 고르지 않고, 링크 소개비만 센다', async () => {
    const { db, calls } = routedDb(() => ({ rows: [] }))
    await partnerStats(db, 3, 9999)
    expect(calls).toHaveLength(2)
    for (const c of calls) {
      expect(c.sql).not.toMatch(/order_id|voucher_id|user_id|buyer/)
      expect(c.sql).toContain("NOT IN ('store_intro', 'broker_share')")
      expect(c.binds[0]).toBe('3')
      expect(c.binds[1]).toBe('-365 days') // 기간 상한
    }
  })
})

describe('문서', () => {
  it('파트너 절 — 서버 보관 · 헤더 전용 · 발급 주소', () => {
    const md = renderDevelopersMarkdown()
    expect(md).toContain('/account/api-keys')
    expect(md).toContain('Authorization: Bearer')
    expect(md).toContain('키는 서버에만 두세요')
    expect(md).not.toContain('—')
  })
})
