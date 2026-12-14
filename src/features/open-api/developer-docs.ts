/**
 * 📗 개발자 문서 `/developers` — 사람용 HTML 과 AI 용 마크다운(`/developers.md`)을 **한 원본**에서 만든다
 * (2026-12-14 대표 *"API 문서 페이지도 SEO, GEO 다 할 수 있게 해줘. 쉽게 AI로 구현도 할 수 있게끔"*).
 *
 * ## 왜 서버가 HTML 을 다 그리나 (React 화면이 아니라)
 * 네이버·카카오·AI 검색 크롤러 다수는 JS 를 안 돌린다. 문서는 **본문 그 자체가 상품**이라 첫 바이트부터
 * 글자가 다 있어야 한다(SPA 면 크롤러가 받는 본문이 로더뿐이다 — 이 레포가 여러 번 잰 문제).
 * 그래서 title·description·canonical·OG·JSON-LD(TechArticle·WebAPI·FAQPage·BreadcrumbList)까지 서버가 낸다.
 *
 * ## AI 로 구현하기 쉽게
 * - `/developers.md` : 같은 내용을 마크다운으로(코딩 AI 에게 주소 하나만 주면 된다)
 * - `/llms.txt` 에 이 문서·MCP 주소가 실린다(사이트 요약 쪽, `shared/seo/llms-txt.ts`)
 * - 복사해 붙이는 프롬프트 + "Claude 에서 열기 / ChatGPT 에서 열기" 링크
 * - MCP 연결 한 줄(Claude Code · Cursor · VS Code · Claude 앱)
 *
 * ⚠️ 대외 문구다 — em-dash 금지(anti-slop R1). 숫자(한도)는 `open-deals.ts` 상수에서 온다(손으로 적지 말 것).
 */
import { OPEN_API_BASE, OPEN_CATEGORIES, OPEN_MAX_LIMIT, OPEN_MAX_PAGE } from './open-deals'
import { MCP_TOOLS } from './mcp-server'
import { withCrumbRoot, crumbItems } from '@/shared/seo/breadcrumb'

export const DOCS_PATH = '/developers'
export const DOCS_MD_PATH = '/developers.md'
export const DOCS_UPDATED = '2026-12-14'
const API = `${OPEN_API_BASE}/api/open/v1`
const MCP_URL = `${OPEN_API_BASE}/mcp`

export const DOCS_TITLE = '유어딜 개발자 문서: 할인 이용권 API와 MCP'
export const DOCS_DESCRIPTION =
  '유어딜에서 판매 중인 동네 가게 할인 이용권을 조회하는 무료 공개 API와 MCP 서버. 키 없이 바로 쓰고, AI 코딩 도구에 주소 하나만 주면 연동 코드를 만들 수 있습니다.'

type Block =
  | { t: 'p'; text: string }
  | { t: 'list'; items: string[] }
  | { t: 'code'; lang: string; code: string; label?: string }
  | { t: 'table'; head: string[]; rows: string[][] }

interface Section { id: string; title: string; blocks: Block[] }

const AI_PROMPT = [
  `유어딜 공개 API 로 "내 주변 할인 이용권" 기능을 만들어 줘.`,
  `API 문서: ${OPEN_API_BASE}${DOCS_MD_PATH}`,
  `OpenAPI 명세: ${API}/openapi.json`,
  '',
  '조건:',
  '- 인증 키는 필요 없다. GET 만 쓴다.',
  `- /deals 는 q(검색어), area(지역), lat·lng(위치) 중 하나가 꼭 있어야 한다. 한 번에 최대 ${OPEN_MAX_LIMIT}건이다.`,
  '- 가격은 원 단위 정수, 시각은 UTC 다. 화면엔 한국 시간으로 보여 준다.',
  '- 구매 버튼은 각 이용권의 url 로 보낸다(결제는 유어딜 페이지에서 한다).',
  '- 응답을 5분 넘게 저장하지 않는다(가격·판매 상태가 바뀐다).',
].join('\n')

const SAMPLE_DEAL = `{
  "id": 1234,
  "name": "참치김밥 2줄",
  "category": "meal",
  "category_label": "식사",
  "price": 8000,
  "original_price": 13000,
  "discount_percent": 38,
  "image_url": "https://...",
  "store": { "name": "예시분식", "address": "서울 서초구 ...", "phone": "02-...", "lat": 37.48, "lng": 126.99 },
  "rating": 4.6,
  "review_count": 12,
  "sold_count": 57,
  "sale_ends_at": null,
  "url": "${OPEN_API_BASE}/pass/1234",
  "distance_km": 0.8
}`

export const DOCS_FAQ: Array<{ q: string; a: string }> = [
  { q: '유어딜 API 는 무료인가요?', a: '네. 1단계 공개 API 와 MCP 는 무료이고 가입이나 키 없이 바로 씁니다.' },
  { q: '전체 이용권 목록을 한 번에 받을 수 있나요?', a: `아니요. 가격표를 통째로 가져가는 것을 막기 위해 검색어, 지역, 위치 중 하나가 있어야 답하고 한 번에 최대 ${OPEN_MAX_LIMIT}건, ${OPEN_MAX_PAGE}쪽까지 줍니다.` },
  { q: 'API 로 결제나 예약을 할 수 있나요?', a: '지금은 조회만 됩니다. 구매는 응답의 url(유어딜 이용권 페이지)에서 손님이 직접 합니다.' },
  { q: 'MCP 는 무엇이고 어떻게 연결하나요?', a: `MCP 는 Claude, ChatGPT, Cursor 같은 AI 도구가 외부 기능을 부르는 표준입니다. 주소 ${MCP_URL} 를 AI 도구의 MCP(커넥터) 설정에 넣으면 AI 가 유어딜 이용권을 직접 찾습니다.` },
  { q: '요청 한도가 있나요?', a: 'MCP 는 IP 하나당 분당 60회입니다. REST 는 결과를 1~5분 캐시하니 같은 요청을 반복하지 말고 저장해 두세요(5분 이내).' },
  { q: '문서를 AI 에게 읽히려면 어떤 주소를 주면 되나요?', a: `${OPEN_API_BASE}${DOCS_MD_PATH} (마크다운) 또는 ${API}/openapi.json (OpenAPI 명세) 를 주면 됩니다.` },
]

export const DOCS_SECTIONS: Section[] = [
  {
    id: 'intro',
    title: '시작하기',
    blocks: [
      { t: 'p', text: '유어딜은 동네 가게 할인 이용권 서비스입니다. 손님은 온라인에서 할인가로 이용권을 사고 가게에서 QR 로 씁니다. 이 API 로 판매 중인 이용권을 내 앱, 블로그, 지도, AI 비서에 보여 줄 수 있습니다.' },
      { t: 'list', items: ['인증 키 없음, 무료', '읽기 전용(조회만). 구매는 각 이용권의 `url` 에서', '응답은 JSON, 가격은 원(KRW) 정수, 시각은 UTC ISO 8601', `기본 주소 \`${API}\``] },
      { t: 'code', lang: 'bash', label: '첫 요청', code: `curl "${API}/deals?area=서초구&limit=3"` },
    ],
  },
  {
    id: 'ai',
    title: 'AI 로 바로 구현하기',
    blocks: [
      { t: 'p', text: 'Cursor, Claude Code, ChatGPT 같은 코딩 AI 에게 아래 프롬프트를 그대로 붙여 넣으세요. 문서 주소가 들어 있어 AI 가 필드와 규칙을 읽고 코드를 만듭니다.' },
      { t: 'code', lang: 'text', label: '복사해서 붙여 넣는 프롬프트', code: AI_PROMPT },
      { t: 'list', items: [`AI 용 문서(마크다운): [${OPEN_API_BASE}${DOCS_MD_PATH}](${DOCS_MD_PATH})`, `OpenAPI 명세: [${API}/openapi.json](/api/open/v1/openapi.json)`, `사이트 요약: [${OPEN_API_BASE}/llms.txt](/llms.txt)`] },
    ],
  },
  {
    id: 'mcp',
    title: 'MCP 서버 연결',
    blocks: [
      { t: 'p', text: `MCP 를 연결하면 AI 가 대화 중에 유어딜 이용권을 직접 찾습니다("방배동 점심 할인 있어?"). 주소는 \`${MCP_URL}\` 이고 인증은 없습니다(Streamable HTTP).` },
      { t: 'code', lang: 'bash', label: 'Claude Code', code: `claude mcp add --transport http urdeal ${MCP_URL}` },
      { t: 'code', lang: 'json', label: 'Cursor (.cursor/mcp.json)', code: `{\n  "mcpServers": {\n    "urdeal": { "url": "${MCP_URL}" }\n  }\n}` },
      { t: 'code', lang: 'json', label: 'VS Code (.vscode/mcp.json)', code: `{\n  "servers": {\n    "urdeal": { "type": "http", "url": "${MCP_URL}" }\n  }\n}` },
      { t: 'p', text: `Claude 앱(claude.ai): 설정 > 커넥터 > 사용자 지정 커넥터 추가에서 주소 \`${MCP_URL}\` 를 넣습니다. ChatGPT 는 개발자 모드의 커넥터 추가에서 같은 주소를 넣습니다.` },
      { t: 'table', head: ['도구', '하는 일'], rows: MCP_TOOLS.map((tool) => [`\`${tool.name}\``, tool.description]) },
    ],
  },
  {
    id: 'deals',
    title: 'GET /deals 이용권 검색',
    blocks: [
      { t: 'p', text: `판매 중인 이용권을 찾습니다. **q, area, lat·lng 중 하나는 꼭** 있어야 합니다(없으면 400). 한 번에 최대 ${OPEN_MAX_LIMIT}건, ${OPEN_MAX_PAGE}쪽까지입니다.` },
      {
        t: 'table',
        head: ['파라미터', '설명'],
        rows: [
          ['`q`', '가게 이름이나 메뉴 키워드(40자까지). 예: `김밥`'],
          ['`area`', '주소에 들어 있는 지역 이름(2자 이상). 예: `강남구`, `부산 해운대`'],
          ['`lat`, `lng`', '기준 위치. 주면 가까운 순으로 정렬하고 `distance_km` 를 붙입니다'],
          ['`category`', OPEN_CATEGORIES.map((c) => `\`${c.key}\` ${c.label}`).join(', ')],
          ['`sort`', '`popular`(기본) `newest` `discount` `price` `rating` `distance`'],
          ['`limit`', `1~${OPEN_MAX_LIMIT} (기본 ${OPEN_MAX_LIMIT})`],
          ['`page`', `1~${OPEN_MAX_PAGE}`],
        ],
      },
      { t: 'code', lang: 'bash', label: '내 위치 근처 식사 이용권', code: `curl "${API}/deals?lat=37.4979&lng=127.0276&category=meal&limit=5"` },
      { t: 'code', lang: 'json', label: '응답', code: `{\n  "success": true,\n  "data": [ ${SAMPLE_DEAL.split('\n').join('\n    ')} ],\n  "page": 1,\n  "limit": 5,\n  "has_more": true\n}` },
    ],
  },
  {
    id: 'deal',
    title: 'GET /deals/{id} 이용권 상세',
    blocks: [
      { t: 'p', text: '목록 필드에 더해 `description`(설명), `terms`(사용 조건), `valid_until`(유효기간), `booking_required`(예약 필요), `images` 를 줍니다. 판매가 끝났거나 없는 id 는 404 입니다.' },
      { t: 'code', lang: 'bash', label: '요청', code: `curl "${API}/deals/1234"` },
    ],
  },
  {
    id: 'categories',
    title: 'GET /categories 카테고리',
    blocks: [{ t: 'code', lang: 'bash', label: '요청', code: `curl "${API}/categories"` }],
  },
  {
    id: 'examples',
    title: '코드 예시',
    blocks: [
      { t: 'code', lang: 'javascript', label: 'JavaScript (브라우저·Node)', code: `const res = await fetch('${API}/deals?area=' + encodeURIComponent('성수동'))\nconst { data } = await res.json()\nfor (const d of data) console.log(d.name, d.price, d.url)` },
      { t: 'code', lang: 'python', label: 'Python', code: `import requests\n\nr = requests.get("${API}/deals", params={"q": "김밥", "limit": 5})\nfor d in r.json()["data"]:\n    print(d["name"], d["price"], d["url"])` },
    ],
  },
  {
    id: 'rules',
    title: '이용 규칙',
    blocks: [
      {
        t: 'list',
        items: [
          '가격과 판매 상태는 바뀝니다. 응답을 5분 넘게 저장하지 말고, 구매 링크는 항상 응답의 `url` 을 쓰세요.',
          '이용권을 보여 줄 때 출처로 "유어딜" 을 밝혀 주세요.',
          'MCP 는 IP 하나당 분당 60회까지입니다. 넘으면 429 와 `Retry-After` 를 줍니다.',
          '남용이 보이면 예고 없이 API 를 잠시 닫을 수 있습니다(503).',
          '오류 응답은 `{ "success": false, "error": "..." }` 입니다.',
        ],
      },
    ],
  },
  {
    id: 'changelog',
    title: '변경 기록',
    blocks: [{ t: 'list', items: [`${DOCS_UPDATED}: v1 공개(이용권 검색·상세·카테고리, MCP 도구 3개)`] }],
  },
]

// ── 렌더링 ─────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 문서 안의 작은 서식(`코드`, **굵게**, [글](주소))만 HTML 로. 입력은 이 파일의 상수뿐이다. */
export function inlineHtml(s: string): string {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, href: string) => `<a href="${href}">${text}</a>`)
}

function blockHtml(b: Block): string {
  switch (b.t) {
    case 'p': return `<p>${inlineHtml(b.text)}</p>`
    case 'list': return `<ul>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('')}</ul>`
    case 'table':
      return `<div class="tw"><table><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c) => `<td>${inlineHtml(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table></div>`
    case 'code':
      return `<figure class="code"><figcaption><span>${esc(b.label ?? b.lang)}</span><button type="button" data-copy>복사</button></figcaption><pre><code class="lang-${esc(b.lang)}">${esc(b.code)}</code></pre></figure>`
  }
}

function blockMd(b: Block): string {
  switch (b.t) {
    case 'p': return b.text
    case 'list': return b.items.map((i) => `- ${i.replace(/\]\((\/[^)]*)\)/g, `](${OPEN_API_BASE}$1)`)}`).join('\n')
    case 'table': return [`| ${b.head.join(' | ')} |`, `| ${b.head.map(() => '---').join(' | ')} |`, ...b.rows.map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`)].join('\n')
    case 'code': return `${b.label ? `${b.label}:\n\n` : ''}\`\`\`${b.lang}\n${b.code}\n\`\`\``
  }
}

export function renderDevelopersMarkdown(): string {
  const out = [`# ${DOCS_TITLE}`, '', `> ${DOCS_DESCRIPTION}`, '', `문서: ${OPEN_API_BASE}${DOCS_PATH} · 갱신: ${DOCS_UPDATED}`, '']
  for (const s of DOCS_SECTIONS) {
    out.push(`## ${s.title}`, '')
    for (const b of s.blocks) out.push(blockMd(b), '')
  }
  out.push('## 자주 묻는 질문', '')
  for (const f of DOCS_FAQ) out.push(`### ${f.q}`, '', f.a, '')
  return out.join('\n')
}

export function developersJsonLd(): Array<Record<string, unknown>> {
  const url = `${OPEN_API_BASE}${DOCS_PATH}`
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: DOCS_TITLE,
      description: DOCS_DESCRIPTION,
      url,
      inLanguage: 'ko-KR',
      dateModified: DOCS_UPDATED,
      publisher: { '@type': 'Organization', name: '유어딜', url: `${OPEN_API_BASE}/` },
      proficiencyLevel: 'Beginner',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebAPI',
      name: '유어딜 공개 API',
      description: '판매 중인 할인 이용권 검색·상세 조회(읽기 전용, 무료)',
      documentation: url,
      url: API,
      provider: { '@type': 'Organization', name: '유어딜', url: `${OPEN_API_BASE}/` },
      termsOfService: `${OPEN_API_BASE}/terms`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: DOCS_FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbItems(withCrumbRoot(OPEN_API_BASE, [{ name: '개발자 문서', url }])),
    },
  ]
}

/** `</script>` 로 JSON-LD 블록을 탈출하지 못하게. */
const ldJson = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c')

const CSS = `
:root{--bg:#F8F7FC;--fg:#191B21;--sub:#5B6070;--rule:#E4E5EB;--brand:#1C69EF;--code:#11141C;--codefg:#E6E8EF}
@media (prefers-color-scheme:dark){:root{--bg:#11141C;--fg:#EEF0F5;--sub:#A3A8B6;--rule:#2A2D38;--brand:#4D8DF5;--code:#0B0D13}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:400 15px/1.7 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
a{color:var(--brand);text-decoration:none}a:hover{text-decoration:underline}
header{border-bottom:1px solid var(--rule)}
.bar{max-width:1080px;margin:0 auto;padding:16px 20px;display:flex;gap:12px;align-items:center}
.bar .logo{font-weight:700;font-size:16px;color:var(--fg)}.bar .tag{color:var(--sub);font-size:13px}
.bar nav{margin-left:auto;display:flex;gap:16px;font-size:13px}
.wrap{max-width:1080px;margin:0 auto;padding:0 20px;display:grid;grid-template-columns:200px minmax(0,1fr);gap:48px}
aside{position:sticky;top:0;align-self:start;padding:40px 0;font-size:13px}
aside ol{list-style:none;margin:0;padding:0}aside li{margin:0 0 8px}aside a{color:var(--sub)}
main{padding:40px 0 96px;max-width:760px}
h1{font-size:34px;line-height:1.3;font-weight:700;margin:0 0 12px;letter-spacing:-.01em}
.lead{font-size:16px;color:var(--sub);margin:0 0 24px}
.ctas{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}
.ctas a{display:inline-block;padding:8px 16px;border-radius:8px;font-size:13px;font-weight:600;border:1px solid var(--rule);color:var(--fg)}
.ctas a.primary{background:var(--brand);border-color:var(--brand);color:#fff}
h2{font-size:24px;font-weight:700;margin:64px 0 16px;padding-top:24px;border-top:1px solid var(--rule)}
p,ul{margin:0 0 16px}ul{padding-left:20px}li{margin:4px 0}
code{font:500 13px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:rgba(28,105,239,.08);padding:1px 4px;border-radius:4px}
.code{margin:0 0 16px;border-radius:8px;overflow:hidden;background:var(--code)}
.code figcaption{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;font-size:12px;color:#A3A8B6;border-bottom:1px solid #22252F}
.code button{font:inherit;font-size:12px;color:#E6E8EF;background:transparent;border:1px solid #3A3E4B;border-radius:6px;padding:2px 8px;cursor:pointer}
.code pre{margin:0;padding:16px;overflow:auto}.code pre code{background:none;padding:0;color:var(--codefg);white-space:pre}
.tw{overflow:auto;margin:0 0 16px}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;vertical-align:top;padding:8px 12px 8px 0;border-bottom:1px solid var(--rule)}th{font-weight:600;color:var(--sub)}
details{border-bottom:1px solid var(--rule);padding:12px 0}summary{font-weight:600;cursor:pointer}details p{margin:8px 0 0;color:var(--sub)}
footer{border-top:1px solid var(--rule);color:var(--sub);font-size:12px}footer .bar{padding:24px 20px}
@media (max-width:860px){.wrap{display:block}aside{display:none}h1{font-size:28px}}
`

const COPY_JS = `document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('button[data-copy]');if(!b)return;var c=b.closest('figure').querySelector('code').textContent;navigator.clipboard.writeText(c).then(function(){b.textContent='복사됨';setTimeout(function(){b.textContent='복사'},1500)})})`

export function renderDevelopersHtml(): string {
  const url = `${OPEN_API_BASE}${DOCS_PATH}`
  const openPrompt = `${OPEN_API_BASE}${DOCS_MD_PATH} 문서를 읽고, 유어딜 공개 API 로 내 서비스에 "주변 할인 이용권" 기능을 붙이는 방법을 알려 줘.`
  const toc = DOCS_SECTIONS.map((s) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('') + '<li><a href="#faq">자주 묻는 질문</a></li>'
  const body = DOCS_SECTIONS.map((s) => `<section id="${s.id}"><h2>${esc(s.title)}</h2>${s.blocks.map(blockHtml).join('')}</section>`).join('')
  const faq = DOCS_FAQ.map((f) => `<details><summary>${esc(f.q)}</summary><p>${inlineHtml(f.a)}</p></details>`).join('')
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(DOCS_TITLE)}</title>
<meta name="description" content="${esc(DOCS_DESCRIPTION)}">
<link rel="canonical" href="${url}">
<link rel="alternate" type="text/markdown" href="${OPEN_API_BASE}${DOCS_MD_PATH}" title="마크다운 문서(AI 용)">
<link rel="alternate" type="application/json" href="${API}/openapi.json" title="OpenAPI">
<meta name="robots" content="index,follow,max-snippet:-1">
<meta property="og:type" content="article">
<meta property="og:site_name" content="유어딜">
<meta property="og:title" content="${esc(DOCS_TITLE)}">
<meta property="og:description" content="${esc(DOCS_DESCRIPTION)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${OPEN_API_BASE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(DOCS_TITLE)}">
<meta name="twitter:description" content="${esc(DOCS_DESCRIPTION)}">
<link rel="icon" href="/favicon.ico">
${developersJsonLd().map((o) => `<script type="application/ld+json">${ldJson(o)}</script>`).join('\n')}
<style>${CSS}</style>
</head>
<body>
<header><div class="bar"><a class="logo" href="/">유어딜</a><span class="tag">개발자</span><nav><a href="${DOCS_MD_PATH}">마크다운</a><a href="/api/open/v1/openapi.json">OpenAPI</a><a href="/">유어딜 홈</a></nav></div></header>
<div class="wrap">
<aside><ol>${toc}</ol></aside>
<main>
<h1>할인 이용권 API와 MCP</h1>
<p class="lead">${esc(DOCS_DESCRIPTION)}</p>
<div class="ctas">
<a class="primary" href="#ai">AI 로 바로 구현하기</a>
<a href="https://claude.ai/new?q=${encodeURIComponent(openPrompt)}" rel="nofollow noopener" target="_blank">Claude 에서 열기</a>
<a href="https://chatgpt.com/?q=${encodeURIComponent(openPrompt)}" rel="nofollow noopener" target="_blank">ChatGPT 에서 열기</a>
</div>
${body}
<section id="faq"><h2>자주 묻는 질문</h2>${faq}</section>
</main>
</div>
<footer><div class="bar">갱신 ${DOCS_UPDATED} · <a href="/terms">이용약관</a></div></footer>
<script>${COPY_JS}</script>
</body>
</html>`
}
