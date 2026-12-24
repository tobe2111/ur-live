/**
 * 🌐🔑 2026-12-14 대표 *"api.urdeal.kr 설정이랑 메뉴 진입점, 키 회수 기능 해줘"*
 *
 * 지키는 것:
 *  ① api.urdeal.kr — 네 갈래(/v1·/mcp·/openapi.json·/)만 같은 핸들러로 넘기고, 나머지(화면·키 관리·어드민)는 404.
 *     넘길 때 메서드·Authorization·본문을 그대로 든다. 워커 맨 앞에서 배선된다.
 *  ② 도메인 연결 장치 — urdeal.kr 하위만 · 추가만 · 다른 대상 DNS 는 덮지 않음 · 입력은 파일→env.
 *  ③ 어드민 키 회수 — super·ops 만 · 사유 필수 · 감사 기록 · 해시 미노출 · 검색 LIKE 이스케이프.
 *  ④ 메뉴 진입점 — 마이 › 설정에 /account/api-keys 줄 · 어드민 메뉴에 /admin/partner-keys.
 *
 * ⚠️ 못 막는 것: Cloudflare 가 실제로 도메인·인증서를 붙였는지(워크플로 출력과 라이브 curl 이 판정 — E4),
 *    requireAdminRole 의 실제 역할 판정(그 미들웨어 자체 시험이 지킨다 — 여기는 배선만).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { API_HOST, mapApiHostPath, routeApiHost, API_HOST_INDEX } from '@/features/open-api/api-host'
import { API_BASE_URL, API_MCP_URL, API_OPENAPI_URL } from '@/shared/developer-api'
import { openApiSpecV1 } from '@/features/open-api/open-api-spec'
import { adminListPartnerKeys, adminRevokePartnerKey } from '@/features/open-api/partner-keys'
// @ts-expect-error — .mjs 스크립트(타입 없음)
import { parseDomains, dnsPlan } from '../../../scripts/ops/add-pages-domain.mjs'

type Call = { sql: string; binds: unknown[] }
function routedDb(route: (sql: string) => { rows?: Record<string, unknown>[]; changes?: number }) {
  const calls: Call[] = []
  const db = {
    prepare(sql: string) {
      const rec: Call = { sql, binds: [] }
      calls.push(rec)
      const stmt = {
        bind(...b: unknown[]) { rec.binds = b; return stmt },
        async all() { return { results: route(sql).rows ?? [] } },
        async first() { return (route(sql).rows ?? [])[0] ?? null },
        async run() { return { meta: { changes: route(sql).changes ?? 0, last_row_id: 0 } } },
      }
      return stmt
    },
  }
  return { db: db as unknown as D1Database, calls }
}

describe('① api.urdeal.kr 라우팅', () => {
  it('호스트 이름', () => expect(API_HOST).toBe('api.urdeal.kr'))
  it.each([
    ['/v1/deals', '/api/open/v1/deals'],
    ['/v1/partner/me', '/api/open/v1/partner/me'],
    ['/v1', '/api/open/v1'],
    ['/mcp', '/mcp'],
    ['/openapi.json', '/api/open/v1/openapi.json'],
    // 📚 문서 페이지도 이 호스트에서 연다(대표 "api.urdeal.kr에서도 문서 페이지 열리게")
    ['/developers', '/developers'],
    ['/developers.md', '/developers.md'],
    ['/developers/quickstart', '/developers/quickstart'],
    ['/developers/deals-list.md', '/developers/deals-list.md'],
    ['/api/open/v1/deals', '/api/open/v1/deals'],
  ])('%s → %s', (from, to) => expect(mapApiHostPath(from)).toBe(to))
  it.each(['/api/open/keys', '/admin', '/api/admin/partner-keys', '/account/api-keys', '/developersx', '/api/open/v1', '/api/open/keys/1', '/v1x', '/u/abc'])(
    '%s 는 넘기지 않는다 (화면·키 관리·어드민은 이 호스트에 없다)', (p) => {
      expect(mapApiHostPath(p)).toBeNull()
      const r = routeApiHost(new Request(`https://api.urdeal.kr${p}`))
      expect(r).toBeInstanceOf(Response)
      expect((r as Response).status).toBe(404)
    })
  it('넘길 때 메서드·Authorization·쿼리·본문을 그대로 든다', async () => {
    const r = routeApiHost(new Request('https://api.urdeal.kr/mcp?x=1', {
      method: 'POST', headers: { Authorization: 'Bearer urk_x', 'Content-Type': 'application/json' }, body: '{"a":1}',
    }))
    expect(r).toBeInstanceOf(Request)
    const q = r as Request
    expect(q.url).toBe('https://urdeal.kr/mcp?x=1')
    expect(q.method).toBe('POST')
    expect(q.headers.get('Authorization')).toBe('Bearer urk_x')
    expect(await q.text()).toBe('{"a":1}')
  })
  it('브라우저로 루트에 오면 문서 첫 화면, /docs 는 문서로 301', () => {
    const r = routeApiHost(new Request('https://api.urdeal.kr/', { headers: { Accept: 'text/html,application/xhtml+xml' } }))
    expect(r).toBeInstanceOf(Request)
    expect((r as Request).url).toBe('https://urdeal.kr/developers')
    const d = routeApiHost(new Request('https://api.urdeal.kr/docs')) as Response
    expect(d.status).toBe(301)
    expect(d.headers.get('Location')).toBe('/developers')
    // 문서의 아이콘·약관 링크는 본 도메인 절대 주소라 이 호스트에서도 안 깨진다
    const fav = routeApiHost(new Request('https://api.urdeal.kr/favicon.ico')) as Response
    expect(fav.headers.get('Location')).toBe('https://urdeal.kr/favicon.ico')
  })
  it('루트는 안내 JSON(문서·openapi·mcp 주소), robots 는 전부 막는다(색인은 본 도메인 문서로)', async () => {
    const r = routeApiHost(new Request('https://api.urdeal.kr/')) as Response
    expect(r.status).toBe(200)
    expect(((await r.json()) as { data: unknown }).data).toEqual(API_HOST_INDEX)
    expect(API_HOST_INDEX.docs).toBe('https://urdeal.kr/developers')
    const robots = routeApiHost(new Request('https://api.urdeal.kr/robots.txt')) as Response
    expect(await robots.text()).toContain('Disallow: /')
  })
  it('워커 맨 앞에서 배선된다 — 도메인 이전 301·몰 호스트 조회보다 먼저', () => {
    const src = readFileSync('src/worker/index.ts', 'utf8')
    const at = src.indexOf('if (host === API_HOST) { const r = routeApiHost(request); return r instanceof Response ? r : app.fetch(r, env as never, ctx as never); }')
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(src.indexOf('LEGACY_CONSUMER_HOSTS.has(host) || host ==='))
    expect(at).toBeLessThan(src.indexOf('getWholesaleMallHosts(env)'))
  })
})

describe('② 도메인 연결 장치', () => {
  it('urdeal.kr 하위만 · www 거절 · 중복 제거', () => {
    expect(parseDomains('# c\napi.urdeal.kr\napi.urdeal.kr')).toEqual(['api.urdeal.kr'])
    for (const bad of ['urdeal.kr', 'api.evil.com', 'api.urdeal.kr.evil.com', 'a.b.urdeal.kr', 'www.urdeal.kr', 'API urdeal.kr']) {
      expect(() => parseDomains(bad), bad).toThrow()
    }
    expect(() => parseDomains('')).toThrow()
  })
  it('DNS: 없으면 만들고, 같은 대상이면 두고, 다른 대상이면 덮지 않는다', () => {
    expect(dnsPlan([])).toBe('create')
    expect(dnsPlan([{ type: 'CNAME', content: 'ur-live.pages.dev' }])).toBe('keep')
    expect(() => dnsPlan([{ type: 'MX', content: 'mail.example.com' }])).toThrow()
    expect(() => dnsPlan([{ type: 'CNAME', content: 'other.pages.dev' }])).toThrow()
  })
  it('지우는 명령이 없다 · 입력은 파일→env(명령 주입 차단) · 요청 파일에 api.urdeal.kr', () => {
    const script = readFileSync('scripts/ops/add-pages-domain.mjs', 'utf8')
    expect(script).not.toMatch(/method:\s*'(DELETE|PATCH|PUT)'/)
    const wf = readFileSync('.github/workflows/ops-add-pages-domain.yml', 'utf8')
    expect(wf).toContain("paths: ['ops/requests/add-pages-domain.txt']")
    expect(wf).toContain('export DOMAINS')
    expect(wf).not.toMatch(/\$\{\{\s*github\.event/)
    expect(readFileSync('ops/requests/add-pages-domain.txt', 'utf8')).toMatch(/^api\.urdeal\.kr$/m)
  })
})

describe('③ 어드민 키 목록·회수', () => {
  it('목록은 해시를 고르지 않는다 · 기본은 활성만', async () => {
    const { db, calls } = routedDb(() => ({ rows: [] }))
    await adminListPartnerKeys(db, {})
    const sel = calls.find((c) => c.sql.includes('FROM user_api_keys k'))!
    expect(sel.sql).not.toContain('token_hash')
    expect(sel.sql).toContain('k.revoked_at IS NULL')
  })
  it('검색: 숫자=유저 id · urk_=접두 8자 · 글자=LIKE(와일드카드 이스케이프)', async () => {
    const { db, calls } = routedDb(() => ({ rows: [] }))
    await adminListPartnerKeys(db, { q: '42' })
    await adminListPartnerKeys(db, { q: 'urk_AbCdEfGhIj' })
    await adminListPartnerKeys(db, { q: '50%_off' })
    const sels = calls.filter((c) => c.sql.includes('FROM user_api_keys k'))
    expect(sels[0].binds).toEqual([42])
    expect(sels[1].binds).toEqual(['urk_AbCd'])
    expect(sels[2].binds[0]).toBe('%50\\%\\_off%')
    expect(sels[2].sql).toContain("ESCAPE '\\'")
  })
  it('회수: 이미 회수된 키는 null · 활성 키는 회수 전 행을 돌려준다(감사 기록용)', async () => {
    const live = { id: 7, user_id: 3, key_prefix: 'urk_AbCd', revoked_at: null }
    const a = routedDb((sql) => (sql.startsWith('UPDATE') ? { changes: 1 } : { rows: [live] }))
    expect(await adminRevokePartnerKey(a.db, 7)).toMatchObject({ id: 7, user_id: 3 })
    expect(a.calls.some((c) => c.sql.includes("SET revoked_at = datetime('now') WHERE id = ? AND revoked_at IS NULL"))).toBe(true)
    const b = routedDb(() => ({ rows: [{ ...live, revoked_at: '2026-12-14 01:00:00' }] }))
    expect(await adminRevokePartnerKey(b.db, 7)).toBeNull()
    expect(b.calls.some((c) => c.sql.startsWith('UPDATE'))).toBe(false)
    expect(await adminRevokePartnerKey(b.db, -1)).toBeNull()
  })
  it('라우트: JSON 만 · 사유 필수 · 감사 기록 · 관리자 인증', () => {
    const src = readFileSync('src/features/open-api/admin-partner-keys.routes.ts', 'utf8')
    expect(src).toContain("adminPartnerKeyRoutes.get('/api/admin/partner-keys', requireAdmin(),")
    expect(src).toContain("adminPartnerKeyRoutes.post('/api/admin/partner-keys/:id/revoke', requireAdmin(),")
    const rev = src.slice(src.indexOf("'/api/admin/partner-keys/:id/revoke'"))
    expect(rev.indexOf('if (!isJson(c))')).toBeGreaterThan(0)
    expect(rev).toContain("if (!reason) return c.json({ success: false, error: '회수 사유를 적어 주세요' }, 400)")
    expect(rev).toContain("action: 'partner_key_revoke'")
  })
  it('역할: 회수는 super·admin·ops 만 — 조회 전용·CS·재무는 못 한다(전역 게이트가 판정)', async () => {
    const { canAdminRoleMutate } = await import('@/shared/admin-roles')
    const p = '/api/admin/partner-keys/7/revoke'
    for (const r of ['super', 'admin', 'ops'] as const) expect(canAdminRoleMutate(r, p), r).toBe(true)
    for (const r of ['viewer', 'cs', 'finance'] as const) expect(canAdminRoleMutate(r, p), r).toBe(false)
  })
  it('역할 게이트 **뒤에** 붙는다 — 앞에 붙으면 게이트를 안 탄다', () => {
    const src = readFileSync('src/worker/index.ts', 'utf8')
    const gate = src.indexOf("app.use('/api/admin/*', adminRbacMiddleware());")
    expect(gate).toBeGreaterThan(0)
    expect(src.indexOf("app.route('/', adminPartnerKeyRoutes)")).toBeGreaterThan(gate)
    expect(readFileSync('src/features/open-api/open-api-partner.routes.ts', 'utf8')).not.toContain('/api/admin')
  })
})

describe('④ 진입점', () => {
  it('마이 맨 아래에 개발자 API 입구 — 손님·사장님이 매일 보는 설정 줄에는 없다(2026-12-24)', () => {
    const src = readFileSync('src/pages/UserProfilePage.tsx', 'utf8')
    expect(src).toMatch(/<Link to="\/account\/api-keys"[^\n]*t\('userProfile\.developerApi'/)
    expect(src).not.toMatch(/label=\{t\('userProfile\.developerApi'/)
  })
  it('어드민 메뉴·라우트에 API 키', () => {
    expect(readFileSync('src/components/admin/admin-nav-config.ts', 'utf8')).toContain("path: '/admin/partner-keys'")
    expect(readFileSync('src/routes/admin.routes.tsx', 'utf8')).toContain('<Route path="/admin/partner-keys" element={<ProtectedRoute requireAdmin><AdminPartnerKeysPage /></ProtectedRoute>} />')
  })
})

describe('⑤ 문서가 안내하는 주소 = api.urdeal.kr 이 실제로 받는 주소', () => {
  // 문서가 알려 준 주소를 api 호스트가 못 받으면 개발자는 첫 요청부터 404 를 본다.
  it('안내 주소 셋이 전부 api 호스트에서 매핑된다', () => {
    for (const u of [`${API_BASE_URL}/deals`, `${API_BASE_URL}/partner/deals`, API_MCP_URL, API_OPENAPI_URL]) {
      const url = new URL(u)
      expect(url.hostname).toBe(API_HOST)
      expect(mapApiHostPath(url.pathname), u).not.toBeNull()
    }
  })
  it('OpenAPI servers: 새 주소가 첫째, 옛 주소도 남는다', () => {
    expect(openApiSpecV1.servers[0].url).toBe('https://api.urdeal.kr/v1')
    expect(openApiSpecV1.servers.map((x) => x.url)).toContain('https://urdeal.kr/api/open/v1')
  })
  it('API_HOST_INDEX 와 같은 주소를 쓴다', () => {
    expect(API_HOST_INDEX.base_url).toBe(API_BASE_URL)
    expect(API_HOST_INDEX.mcp).toBe(API_MCP_URL)
    expect(API_HOST_INDEX.openapi).toBe(API_OPENAPI_URL)
  })
})
