/**
 * 🌐 2026-12-14 대표 *"api.urdeal.kr 설정"* — 개발자가 부르는 **API 전용 주소**.
 *
 *   https://api.urdeal.kr/v1/deals        = https://urdeal.kr/api/open/v1/deals
 *   https://api.urdeal.kr/v1/partner/me   = https://urdeal.kr/api/open/v1/partner/me
 *   https://api.urdeal.kr/mcp             = https://urdeal.kr/mcp
 *   https://api.urdeal.kr/openapi.json    = https://urdeal.kr/api/open/v1/openapi.json
 *
 * 워커 맨 앞(`worker/index.ts` fetch)에서 주소만 바꿔 **같은 핸들러**로 넘긴다 — 두 벌로 만들지 않는다.
 * 그래서 인증·한도·끄개·CORS 정책이 옛 주소와 한 글자도 다르지 않다(옛 주소도 그대로 산다).
 *
 * 이 호스트에선 **소비자 화면을 내주지 않는다**: 아래 갈래 밖은 404 JSON(문서 주소 안내). 소비자 앱·로그인·
 * 키 관리(`/api/open/keys`)·어드민은 urdeal.kr 에만 있다 — 쿠키 세션을 이 호스트로 넓히지 않기 위해서다.
 *
 * 📚 2026-12-14 대표 *"api.urdeal.kr에서도 문서 페이지 열리게 해줘"* — 개발자 문서는 이 호스트에서도 연다:
 *   https://api.urdeal.kr/                → 브라우저(Accept: text/html)면 문서 첫 화면, 그 밖(curl·SDK)은 JSON 안내
 *   https://api.urdeal.kr/developers/...  = https://urdeal.kr/developers/...   (페이지·.md 전부)
 *   https://api.urdeal.kr/docs            → /developers 로 301
 *   https://api.urdeal.kr/api/open/v1/... = 문서의 "실행해 보기" 가 같은 출처로 부르는 옛 주소(공개 API 와 같은 핸들러)
 * 문서는 **쿠키를 안 쓰는 서버 렌더 HTML** 이라 이 호스트에 열어도 세션 경계가 안 넓어진다.
 * 검색엔진 색인은 여전히 urdeal.kr 한 곳이다 — 페이지의 canonical 이 urdeal.kr 를 가리키고, 이 호스트는
 * robots.txt 로 크롤을 막는다(같은 글이 두 주소에서 순위를 나눠 먹지 않게).
 *
 * 도메인 연결(Cloudflare Pages 사용자 도메인 + DNS)은 `ops/requests/add-pages-domain.txt` → 워크플로가 한다.
 */
import { DEVELOPER_DOCS_PATH, DEVELOPER_MCP_PATH, DEVELOPER_OPENAPI_PATH } from '@/shared/developer-api'

export const API_HOST = 'api.urdeal.kr'
const MAIN_ORIGIN = 'https://urdeal.kr'
const API_ORIGIN = `https://${API_HOST}`

/** api 호스트 경로 → 본 호스트 경로. 모르는 경로면 null. */
export function mapApiHostPath(pathname: string): string | null {
  if (pathname === '/v1' || pathname.startsWith('/v1/')) return `/api/open${pathname}`
  // 문서 페이지(HTML·.md) — 같은 핸들러가 그린다
  if (pathname === DEVELOPER_DOCS_PATH || pathname === `${DEVELOPER_DOCS_PATH}.md` || pathname.startsWith(`${DEVELOPER_DOCS_PATH}/`)) return pathname
  // 문서의 "실행해 보기"·옛 주소 — 공개 API(v1)만. 키 관리(/api/open/keys)는 열지 않는다
  if (pathname.startsWith('/api/open/v1/')) return pathname
  if (pathname === DEVELOPER_MCP_PATH) return DEVELOPER_MCP_PATH
  if (pathname === '/openapi.json') return DEVELOPER_OPENAPI_PATH
  return null
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  })

export const API_HOST_INDEX = {
  name: '유어딜 공개 API',
  base_url: `${API_ORIGIN}/v1`,
  docs: `${MAIN_ORIGIN}${DEVELOPER_DOCS_PATH}`,
  openapi: `${API_ORIGIN}/openapi.json`,
  mcp: `${API_ORIGIN}${DEVELOPER_MCP_PATH}`,
} as const

/**
 * api 호스트 요청을 처리한다. 본 호스트로 넘길 요청(Request)이거나, 여기서 끝낼 응답(Response)이다.
 * 넘길 요청은 메서드·헤더(Authorization 포함)·본문을 그대로 들고 주소만 바뀐다.
 */
export function routeApiHost(request: Request): Request | Response {
  const url = new URL(request.url)
  const path = url.pathname
  const wantsHtml = (request.headers.get('accept') ?? '').includes('text/html')
  if (path === '/' || path === '') {
    // 브라우저로 들어오면 문서 첫 화면, 프로그램이면 JSON 안내(같은 주소를 둘 다 쓴다)
    if (!wantsHtml || (request.method !== 'GET' && request.method !== 'HEAD')) return json({ success: true, data: API_HOST_INDEX }, 200)
    return new Request(`${MAIN_ORIGIN}${DEVELOPER_DOCS_PATH}${url.search}`, { method: request.method, headers: request.headers, redirect: 'manual' })
  }
  if (path === '/docs' || path === '/docs/') {
    return new Response(null, { status: 301, headers: { Location: DEVELOPER_DOCS_PATH } })
  }
  if (path === '/favicon.ico' || path === '/terms') {
    return new Response(null, { status: 302, headers: { Location: `${MAIN_ORIGIN}${path}` } })
  }
  if (path === '/robots.txt') {
    return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }
  const mapped = mapApiHostPath(path)
  if (!mapped) {
    return json({ success: false, error: `없는 주소입니다. 문서: ${API_HOST_INDEX.docs}` }, 404)
  }
  // 필드를 직접 옮긴다 — `new Request(url, request)` 는 런타임에 따라 메서드를 안 옮긴다(Node 실측: POST → GET).
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
  return new Request(`${MAIN_ORIGIN}${mapped}${url.search}`, {
    method: request.method,
    headers: request.headers,
    body: hasBody ? request.body : undefined,
    redirect: 'manual',
    ...(hasBody ? { duplex: 'half' } : {}),
  } as RequestInit)
}
