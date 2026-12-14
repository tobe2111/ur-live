/**
 * 🔌 공개 API·MCP·개발자 문서 가드 (2026-12-14 대표 *"API 문서 페이지 + MCP"* · *"SEO, GEO · AI 로 쉽게 구현"*)
 *
 * 지키는 것:
 *  ① 외부에 나가는 이용권 술어 — 데모·외부검색 숨김·도매·미승인·정지 매장·운영자 몰·교환권이 빠진다
 *  ② 벌크 수확 차단(대표 결정 2026-08-22 · 결재 2026-10-19) — 검색 조건 없으면 목록 0, 최대 10건·5쪽
 *  ③ 응답은 허용 목록 — seller_id·수수료 같은 내부 필드가 행에 있어도 안 나간다
 *  ④ MCP JSON-RPC 계약 — initialize 협상 · 알림 무응답 · 읽기 전용 도구 · 내부 오류 원문 비노출
 *  ⑤ 문서 — 서버 HTML 에 본문·JSON-LD·canonical, 마크다운 사본, em-dash 0, llms.txt·sitemap 노출
 *
 * ⚠️ 못 막는 것: 실제 D1 에서 술어가 맞는 행을 고르는지(SQL 은 문자열로만 본다 — 라이브 실측으로 E4),
 *    MCP 클라이언트(Claude·Cursor)가 실제로 붙는지(라이브 연결 시험).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  openDealWhereSql, normalizeSearch, needsNarrowing, toOpenDeal, toOpenDealDetail, searchOpenDeals,
  toIsoUtc, plainText, OPEN_MAX_LIMIT, OPEN_MAX_PAGE,
} from '@/features/open-api/open-deals'
import { handleMcpMessage, MCP_TOOLS, MCP_PROTOCOL_VERSIONS } from '@/features/open-api/mcp-server'
import { renderDevelopersHtml, renderDevelopersMarkdown, developersJsonLd } from '@/features/open-api/developer-docs'
import { buildLlmsTxt } from '@/shared/seo/llms-txt'

/** prepare/bind/all/first 만 흉내 — SQL·바인드를 기록하고 정해 둔 행을 돌려준다. */
function fakeDb(rows: Record<string, unknown>[] = []) {
  const calls: { sql: string; binds: unknown[] }[] = []
  const db = {
    prepare(sql: string) {
      const rec = { sql, binds: [] as unknown[] }
      calls.push(rec)
      const stmt = {
        bind(...b: unknown[]) { rec.binds = b; return stmt },
        async all() { return { results: rows } },
        async first() { return rows[0] ?? null },
      }
      return stmt
    },
  }
  return { db: db as unknown as D1Database, calls }
}

describe('① 외부 노출 술어', () => {
  const sql = openDealWhereSql()
  it.each([
    ['판매 중', "p.group_buy_status = 'active'"],
    ['활성', 'p.is_active = 1'],
    ['교환권 제외', 'COALESCE(p.deal_only, 0) = 0'],
    ['데모 제외', "NOT (COALESCE(p.slug,'') LIKE 'demo-%')"],
    ['외부 검색 숨김 제외', "key = 'search_noindex' AND value = '1'"],
    ['운영자 몰 제외', 'COALESCE(p.mall_id, 1) = 1'],
    ['승인 매장', "NOT IN ('approved', 'active')"],
    ['정지 매장 제외', 's_act.is_active = 0'],
    ['도매 제외', 'is_supply_product'],
  ])('%s', (_n, frag) => expect(sql).toContain(frag))

  it('목록·상세가 같은 술어를 쓴다', async () => {
    const { db, calls } = fakeDb([])
    await searchOpenDeals(db, normalizeSearch({ q: '김밥' }))
    const { getOpenDeal } = await import('@/features/open-api/open-deals')
    await getOpenDeal(db, 5)
    expect(calls).toHaveLength(2)
    for (const c of calls) expect(c.sql).toContain(sql)
  })

  it('agent-search 창구도 숨김·정지 매장을 뺀다(같은 AI 노출 규칙)', () => {
    const src = readFileSync('src/worker/routes/agent-search.routes.ts', 'utf8')
    expect(src.match(/searchHiddenExcludeSql\('p\.id'\)/g)?.length).toBe(2)
    expect(src.match(/activeSellerProductSql\('p'\)/g)?.length).toBe(2)
  })
})

describe('② 벌크 수확 차단', () => {
  it('조건 없으면 좁히라고 한다', () => {
    expect(needsNarrowing(normalizeSearch({}))).toBe(true)
    expect(needsNarrowing(normalizeSearch({ category: 'meal' }))).toBe(true)
    expect(needsNarrowing(normalizeSearch({ area: '서' }))).toBe(true) // 한 글자 지역은 사실상 전체
    expect(needsNarrowing(normalizeSearch({ q: '김밥' }))).toBe(false)
    expect(needsNarrowing(normalizeSearch({ area: '서초구' }))).toBe(false)
    expect(needsNarrowing(normalizeSearch({ lat: '37.5', lng: '127' }))).toBe(false)
  })
  it('호출부가 빼먹어도 DB 를 안 친다', async () => {
    const { db, calls } = fakeDb([{ id: 1 }])
    const r = await searchOpenDeals(db, { sort: 'popular', limit: 10, page: 1 })
    expect(r.deals).toEqual([])
    expect(calls).toHaveLength(0)
  })
  it('한도: 최대 10건 · 5쪽', () => {
    const p = normalizeSearch({ q: 'a', limit: '999', page: '999' })
    expect(OPEN_MAX_LIMIT).toBe(10)
    expect(OPEN_MAX_PAGE).toBe(5)
    expect(p.limit).toBe(10)
    expect(p.page).toBe(5)
  })
  it('LIKE 와일드카드를 지운다', () => {
    expect(normalizeSearch({ q: '%_\\김밥' }).q).toBe('김밥')
  })
})

describe('③ 응답 허용 목록', () => {
  const row = {
    id: 7, name: '참치김밥', price: 8000, original_price: 13000, discount_rate: 0, category: 'meal_voucher',
    restaurant_name: '예시', restaurant_address: '서울 서초구', restaurant_lat: 37.5, restaurant_lng: 127,
    seller_id: 99, supply_price: 5000, commission_rate: 0.1, store_verify_pin: '1234', admin_memo: '비밀',
    review_count: 0, avg_rating: 4.9, group_buy_deadline: '2026-12-31 15:00:00',
    description: '<p>맛있다<br>정말</p>', voucher_terms: '1인 1매', images: '["https://x/a.jpg"]', booking_required: 1,
  }
  it('내부 필드는 안 나간다', () => {
    const out = JSON.stringify(toOpenDealDetail(row))
    for (const k of ['seller_id', 'supply_price', 'commission', 'store_verify_pin', 'admin_memo', '비밀', '1234']) {
      expect(out).not.toContain(k)
    }
  })
  it('값 모양', () => {
    const d = toOpenDeal(row, { lat: 37.5, lng: 127 })
    expect(d.url).toBe('https://urdeal.kr/pass/7')
    expect(d.category).toBe('meal')
    expect(d.discount_percent).toBe(38) // 화면과 같은 반올림(priceDisplay)
    expect(d.rating).toBeNull() // 리뷰 0건이면 별점 없음
    expect(d.sale_ends_at).toBe('2026-12-31T15:00:00.000Z')
    expect(d.distance_km).toBe(0)
  })
  it('HTML 을 걷어 낸다', () => {
    expect(plainText('<p>a<br>b</p>')).toBe('a\nb')
    expect(toIsoUtc('')).toBeNull()
    expect(toIsoUtc('2026-01-01T00:00:00Z')).toBe('2026-01-01T00:00:00.000Z')
  })
})

describe('④ MCP', () => {
  const noDb = () => { throw new Error('DB 를 부르면 안 된다') }
  it('initialize — 아는 버전은 그대로, 모르는 버전은 최신 제안', async () => {
    const a = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, noDb)
    expect((a as { result: { protocolVersion: string } }).result.protocolVersion).toBe('2025-03-26')
    const b = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, noDb)
    expect((b as { result: { protocolVersion: string; capabilities: unknown } }).result.protocolVersion).toBe(MCP_PROTOCOL_VERSIONS[0])
  })
  it('알림은 답하지 않는다', async () => {
    expect(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, noDb)).toBeNull()
  })
  it('도구는 전부 읽기 전용', async () => {
    const r = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, noDb)
    const tools = (r as { result: { tools: typeof MCP_TOOLS } }).result.tools
    expect(tools.map((t) => t.name)).toEqual(['search_deals', 'get_deal', 'list_categories'])
    for (const t of tools) expect(t.annotations.readOnlyHint).toBe(true)
  })
  it('검색 조건 없으면 isError 로 돌려보낸다(DB 0)', async () => {
    const r = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'search_deals', arguments: {} } }, noDb)
    expect((r as { result: { isError: boolean } }).result.isError).toBe(true)
  })
  it('검색 결과는 text 와 structuredContent 둘 다', async () => {
    const { db } = fakeDb([{ id: 1, name: 'x', price: 1000, category: 'meal_voucher' }])
    const r = await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'search_deals', arguments: { query: 'x' } } }, () => db)
    const res = (r as { result: { content: { text: string }[]; structuredContent: { deals: unknown[] } } }).result
    expect(res.structuredContent.deals).toHaveLength(1)
    expect(JSON.parse(res.content[0].text).deals).toHaveLength(1)
  })
  it('DB 오류 원문은 안 나간다', async () => {
    const r = await handleMcpMessage(
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'get_deal', arguments: { id: 1 } } },
      () => { throw new Error('D1_ERROR: no such column secret_col') },
    )
    expect(JSON.stringify(r)).not.toContain('secret_col')
    expect((r as { result: { isError: boolean } }).result.isError).toBe(true)
  })
  it('모르는 메서드·잘못된 요청', async () => {
    expect(await handleMcpMessage({ jsonrpc: '2.0', id: 7, method: 'nope' }, noDb)).toMatchObject({ error: { code: -32601 } })
    expect(await handleMcpMessage({ id: 8, method: 'ping' }, noDb)).toMatchObject({ error: { code: -32600 } })
    expect(await handleMcpMessage([], noDb)).toMatchObject({ error: { code: -32600 } })
  })
  it('쓰기 도구가 없다(결제·예약은 3단계 결정 전까지 금지)', () => {
    const names = MCP_TOOLS.map((t) => t.name).join(' ')
    expect(names).not.toMatch(/pay|order|checkout|book|refund|cancel/i)
  })
})

describe('⑤ 문서 SEO·GEO', () => {
  const html = renderDevelopersHtml()
  const md = renderDevelopersMarkdown()
  it('서버 HTML 에 본문·메타가 다 있다', () => {
    expect(html).toContain('<link rel="canonical" href="https://urdeal.kr/developers">')
    expect(html).toContain('<meta name="description"')
    expect(html).toContain('type="text/markdown"')
    expect(html).toContain('claude mcp add --transport http urdeal https://api.urdeal.kr/mcp')
    expect(html).toContain('https://api.urdeal.kr/v1/deals')
    expect(html).toContain('https://urdeal.kr/api/open/v1') // 옛 주소도 된다고 안내
    expect(html.replace(/<[^>]+>/g, '').length).toBeGreaterThan(3000) // 크롤러가 받는 글자
  })
  it('JSON-LD: TechArticle · WebAPI · FAQPage · BreadcrumbList', () => {
    expect(developersJsonLd().map((o) => o['@type'])).toEqual(['TechArticle', 'WebAPI', 'FAQPage', 'BreadcrumbList'])
    expect(html).not.toMatch(/<script type="application\/ld\+json">[^<]*<\/script[^>]*>[^<]*<\/script>/) // 탈출 없음
  })
  it('마크다운 사본이 같은 섹션을 가진다', () => {
    for (const h of ['## 시작하기', '## AI 로 바로 구현하기', '## MCP 서버 연결', '## 자주 묻는 질문']) expect(md).toContain(h)
    expect(md).toContain('](https://urdeal.kr/developers.md)') // 상대 링크를 절대 주소로
  })
  it('대외 문구에 em-dash 0 (anti-slop R1)', () => {
    expect(html).not.toContain('—')
    expect(md).not.toContain('—')
  })
  it('llms.txt·sitemap 에 실린다', () => {
    const txt = buildLlmsTxt('https://urdeal.kr')
    expect(txt).toContain('https://urdeal.kr/developers.md')
    expect(txt).toContain('https://api.urdeal.kr/mcp')
    expect(readFileSync('src/worker/routes/sitemap.routes.ts', 'utf8')).toContain("loc: '/developers'")
  })
  it('라우트가 SPA 대체보다 먼저, 전역 CORS 를 비켜 간다', () => {
    const idx = readFileSync('src/worker/index.ts', 'utf8')
    expect(idx).toContain("app.route('/', openApiPublicRoutes)")
    expect(idx).toMatch(/_isOpenApiPath\(c\.req\.path\) \? next\(\) : _globalCors\(c, next\)/)
  })
})

describe('주소 짝', () => {
  it('llms.txt 줄의 주소가 문서·MCP 라우트와 같다', async () => {
    const shared = await import('@/shared/developer-api')
    const docs = await import('@/features/open-api/developer-docs')
    expect(shared.DEVELOPER_DOCS_PATH).toBe(docs.DOCS_PATH)
    expect(shared.DEVELOPER_DOCS_MD_PATH).toBe(docs.DOCS_MD_PATH)
    const routes = readFileSync('src/features/open-api/open-api-public.routes.ts', 'utf8')
    expect(routes).toContain(`openApiPublicRoutes.post('${shared.DEVELOPER_MCP_PATH}'`)
    expect(routes).toContain(`'${shared.DEVELOPER_OPENAPI_PATH}'`)
  })
})

// 🩸 2026-12-14 라이브 실측 — /developers 가 본문은 멀쩡한데 **HTTP 404 + noindex** 로 나갔다
//   (`x-ssr-status: MALL:self-fetch-404`). 워커가 그리는 화면이라 앱 라우트 표 밖이고, 1세그먼트라
//   몰 슬러그 후보로 조회됐다. 색인 대상 문서라 검색·AI 노출이 통째로 막히는 결함이었다.
describe('개발자 문서는 404 로 덮이지 않는다', () => {
  it('아는 경로다 (워커 화면 세그먼트)', async () => {
    const { isKnownAppPath } = await import('@/shared/seo/known-routes')
    expect(isKnownAppPath('/developers')).toBe(true)
  })
  it('몰 슬러그로 예약돼 있다 — 몰 후보로 가지 않고, 누가 그 이름으로 몰을 만들어 문서를 먹지 못한다', async () => {
    const { RESERVED_SLUGS } = await import('@/shared/mall/slug')
    expect(RESERVED_SLUGS).toContain('developers')
  })
})
