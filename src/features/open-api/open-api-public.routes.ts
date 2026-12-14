/**
 * 🔌 유어딜 공개 API 라우트 — REST `/api/open/v1/*` + MCP `/mcp` (2026-12-14, 1단계 · 읽기 전용)
 *
 * - 인증 없음(공개 조회). 바꾸는 요청은 없다 — MCP 의 POST 는 JSON-RPC 운반용일 뿐 데이터를 바꾸지 않는다.
 * - REST GET 은 에지 캐시(`publicCache`, index.ts 에서 건다). MCP POST 는 캐시가 안 되므로 isolate 메모리로 분당 한도를 둔다
 *   (공용 `rateLimit` 은 POST 를 원본 DB 에 세어 호출마다 쓰기 1회가 든다 — 조회 전용 입구엔 과하다).
 * - 브라우저에서도 부를 수 있게 이 경로만 `Access-Control-Allow-Origin: *`(쿠키 안 받음 — 자격 없는 CORS).
 * - 오류 원문은 밖으로 안 낸다(`safeError`).
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import type { Env } from '@/worker/types/env'
import { publicReadDb } from '@/worker/utils/d1-read-replica'
import { safeError } from '@/worker/utils/safe-error'
import { normalizeSearch, searchOpenDeals, getOpenDeal, listOpenCategories, needsNarrowing, NARROWING_REQUIRED_MESSAGE, OPEN_API_KILL_SWITCH } from './open-deals'
import { settingOn } from '@/worker/utils/owner-nudges'
import { publicCache } from '@/worker/middleware/edge-cache'
import { openApiSpecV1 } from './open-api-spec'
import { handleMcpMessage, RPC } from './mcp-server'
import { renderDevelopersHtml, renderDevelopersMarkdown, renderDocPageHtml, renderDocPageMd, findDocPage, DOCS_PATH, DOCS_MD_PATH } from './developer-docs'

const openCors = (c: Context) => {
  c.header('Access-Control-Allow-Origin', '*')
  c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  c.header('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id')
  c.header('Access-Control-Max-Age', '86400')
}

// ── isolate 메모리 분당 한도 (MCP 전용) ─────────────────────────────
const MCP_PER_MIN = 60
const hits = new Map<string, { win: number; n: number }>()
export function mcpAllowed(ip: string, nowMs = Date.now()): boolean {
  const win = Math.floor(nowMs / 60_000)
  const cur = hits.get(ip)
  if (!cur || cur.win !== win) {
    if (hits.size > 5000) hits.clear() // 메모리 상한 — 지워도 한도가 잠깐 느슨해질 뿐이다
    hits.set(ip, { win, n: 1 })
    return true
  }
  cur.n += 1
  return cur.n <= MCP_PER_MIN
}

export const openApiPublicRoutes = new Hono<{ Bindings: Env }>()

/** 끄개 — 어드민 설정 `open_api_disabled=true` 면 503(배포 없이 닫는다). 읽기 실패는 열림으로(설정 표가 흔들려도 API 가 안 죽게). */
async function closed(c: Context<{ Bindings: Env }>): Promise<boolean> {
  return c.env.DB ? settingOn(c.env.DB, OPEN_API_KILL_SWITCH) : false
}
const CLOSED_BODY = { success: false, error: '공개 API 가 잠시 닫혀 있습니다' }

openApiPublicRoutes.options('/api/open/v1/*', (c) => { openCors(c); return c.body(null, 204) })

openApiPublicRoutes.get('/api/open/v1/openapi.json', (c) => {
  openCors(c)
  c.header('Cache-Control', 'public, max-age=3600')
  return c.json(openApiSpecV1)
})

openApiPublicRoutes.get('/api/open/v1/categories', (c) => {
  openCors(c)
  c.header('Cache-Control', 'public, max-age=3600')
  return c.json({ success: true, data: listOpenCategories() })
})

openApiPublicRoutes.get('/api/open/v1/deals', publicCache(60), async (c) => { // 실제 엣지 캐시(2xx 만) — 같은 검색 반복이 D1 에 닿지 않게
  openCors(c)
  try {
    if (await closed(c)) return c.json(CLOSED_BODY, 503)
    const p = normalizeSearch(c.req.query())
    if (needsNarrowing(p)) return c.json({ success: false, error: NARROWING_REQUIRED_MESSAGE }, 400)
    const r = await searchOpenDeals(publicReadDb(c.env.DB), p)
    c.header('Cache-Control', 'public, max-age=60')
    c.header('CDN-Cache-Control', 'public, max-age=300')
    return c.json({ success: true, data: r.deals, page: r.page, limit: r.limit, has_more: r.has_more })
  } catch (err) {
    return safeError(c, err, '이용권 목록을 불러오지 못했습니다', '[open-api]')
  }
})

openApiPublicRoutes.get('/api/open/v1/deals/:id', publicCache(60), async (c) => {
  openCors(c)
  try {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id <= 0) return c.json({ success: false, error: 'id 는 1 이상의 정수여야 합니다' }, 400)
    if (await closed(c)) return c.json(CLOSED_BODY, 503)
    const deal = await getOpenDeal(publicReadDb(c.env.DB), id)
    if (!deal) return c.json({ success: false, error: '판매 중인 이용권이 아닙니다' }, 404)
    c.header('Cache-Control', 'public, max-age=60')
    c.header('CDN-Cache-Control', 'public, max-age=300')
    return c.json({ success: true, data: deal })
  } catch (err) {
    return safeError(c, err, '이용권을 불러오지 못했습니다', '[open-api]')
  }
})

// ── MCP (Streamable HTTP, stateless) ─────────────────────────────
openApiPublicRoutes.options('/mcp', (c) => { openCors(c); return c.body(null, 204) })


openApiPublicRoutes.post('/mcp', async (c) => {
  openCors(c)
  const ip = c.req.header('CF-Connecting-IP') || 'unknown'
  if (!mcpAllowed(ip)) {
    c.header('Retry-After', '60')
    return c.json({ jsonrpc: '2.0', id: null, error: { code: RPC.INTERNAL, message: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' } }, 429)
  }
  if (await closed(c)) return c.json({ jsonrpc: '2.0', id: null, error: { code: RPC.INTERNAL, message: CLOSED_BODY.error } }, 503)
  let body: unknown
  try {
    const text = await c.req.text()
    if (text.length > 32_000) return c.json({ jsonrpc: '2.0', id: null, error: { code: RPC.INVALID_REQUEST, message: 'Request too large' } }, 413)
    body = JSON.parse(text)
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: RPC.PARSE, message: 'Parse error' } }, 400)
  }
  // 묶음(batch)은 2025-06-18 스펙에서 빠졌다 — 받지 않는다.
  if (Array.isArray(body)) return c.json({ jsonrpc: '2.0', id: null, error: { code: RPC.INVALID_REQUEST, message: 'Batch not supported' } }, 400)
  const res = await handleMcpMessage(body, () => publicReadDb(c.env.DB))
  if (res === null) return c.body(null, 202)
  return c.json(res)
})

// ── 개발자 문서 (서버가 다 그린다 — 크롤러·AI 가 첫 바이트부터 본문을 읽게) ─────────
let _docsHtml: string | null = null
let _docsMd: string | null = null
openApiPublicRoutes.get(DOCS_PATH, (c) => {
  _docsHtml ??= renderDevelopersHtml()
  c.header('Cache-Control', 'public, max-age=600')
  c.header('CDN-Cache-Control', 'public, max-age=3600')
  return c.html(_docsHtml)
})
openApiPublicRoutes.get(`${DOCS_PATH}/`, (c) => c.redirect(DOCS_PATH, 301))
openApiPublicRoutes.get(DOCS_MD_PATH, (c) => {
  _docsMd ??= renderDevelopersMarkdown()
  openCors(c)
  return c.body(_docsMd, 200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=600' })
})
// 📚 2026-12-14 개발자 사이트: 페이지마다 `/developers/{slug}` (HTML) + `/developers/{slug}.md` (AI 용). 목록 밖 slug 는 404.
const _pageHtml = new Map<string, string>()
const _pageMd = new Map<string, string>()
openApiPublicRoutes.get(`${DOCS_PATH}/:file`, publicCache(600), (c) => { // 실제 엣지 캐시(2xx 만, 404 는 안 담는다)
  const file = c.req.param('file') ?? ''
  const isMd = file.endsWith('.md')
  const page = findDocPage(isMd ? file.slice(0, -3) : file)
  if (!page) {
    c.header('X-Robots-Tag', 'noindex')
    return c.html(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>없는 문서 | 유어딜 Developers</title></head><body><p>없는 문서입니다. <a href="${DOCS_PATH}">개발자 문서 처음으로</a></p></body></html>`, 404)
  }
  if (isMd) {
    let md = _pageMd.get(page.slug)
    if (!md) { md = renderDocPageMd(page); _pageMd.set(page.slug, md) }
    openCors(c)
    return c.body(md, 200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=600' })
  }
  let html = _pageHtml.get(page.slug)
  if (!html) { html = renderDocPageHtml(page); _pageHtml.set(page.slug, html) }
  c.header('Cache-Control', 'public, max-age=600')
  c.header('CDN-Cache-Control', 'public, max-age=3600')
  return c.html(html)
})

// 서버가 먼저 보내는 SSE 스트림은 제공하지 않는다 — 스펙상 405 로 알리면 클라이언트가 POST 만 쓴다.
openApiPublicRoutes.get('/mcp', (c) => {
  openCors(c)
  c.header('Allow', 'POST, OPTIONS')
  return c.json({ jsonrpc: '2.0', id: null, error: { code: RPC.INVALID_REQUEST, message: 'POST JSON-RPC only. 문서: https://urdeal.kr/developers' } }, 405)
})
openApiPublicRoutes.delete('/mcp', (c) => { openCors(c); return c.body(null, 405) })
