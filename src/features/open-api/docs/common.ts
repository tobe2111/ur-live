/**
 * 📚 개발자 사이트 공용 값: 주소·날짜·예시 응답·코드 예시 만들기.
 * ⚠️ 대외 문구다: em-dash 금지(anti-slop R1). 숫자(한도)는 각 모듈 상수에서 온다(손으로 적지 말 것).
 */
import { OPEN_API_BASE, OPEN_MAX_LIMIT } from '../open-deals'
import { API_BASE_URL, API_MCP_URL, API_OPENAPI_URL } from '@/shared/developer-api'
import type { CodeSample } from './types'

export const DOCS_PATH = '/developers'
export const DOCS_MD_PATH = '/developers.md'
export const DOCS_UPDATED = '2026-12-14'
export const API = API_BASE_URL
export const MCP_URL = API_MCP_URL
export const OPENAPI_URL = API_OPENAPI_URL
export const LEGACY_API = `${OPEN_API_BASE}/api/open/v1`
export const KEYS_URL = `${OPEN_API_BASE}/account/api-keys`

export const pageUrl = (slug: string) => `${OPEN_API_BASE}${DOCS_PATH}/${slug}`
export const pagePath = (slug: string) => `${DOCS_PATH}/${slug}`

export const SAMPLE_DEAL = `{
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

export const indent = (s: string, n: number) => s.split('\n').join(`\n${' '.repeat(n)}`)

export const AI_PROMPT = [
  `유어딜 공개 API 로 "내 주변 할인 이용권" 기능을 만들어 줘.`,
  `API 문서: ${OPEN_API_BASE}${DOCS_MD_PATH}`,
  `OpenAPI 명세: ${OPENAPI_URL}`,
  '',
  '조건:',
  '- 인증 키는 필요 없다. GET 만 쓴다.',
  `- /deals 는 q(검색어), area(지역), lat·lng(위치) 중 하나가 꼭 있어야 한다. 한 번에 최대 ${OPEN_MAX_LIMIT}건이다.`,
  '- 가격은 원 단위 정수, 시각은 UTC 다. 화면엔 한국 시간으로 보여 준다.',
  '- 구매 버튼은 각 이용권의 url 로 보낸다(결제는 유어딜 페이지에서 한다).',
  '- 응답을 5분 넘게 저장하지 않는다(가격·판매 상태가 바뀐다).',
].join('\n')

/** 같은 요청을 cURL · JavaScript · Python 세 가지로. 키가 필요한 요청은 서버 코드로만 보여 준다. */
export function requestSamples(pathAndQuery: string, opts: { key?: boolean; params?: Record<string, string | number> } = {}): CodeSample[] {
  const url = `${API}${pathAndQuery}`
  const qs = opts.params ? Object.entries(opts.params) : []
  const full = qs.length ? `${url}?${qs.map(([k, v]) => `${k}=${v}`).join('&')}` : url
  const auth = '-H "Authorization: Bearer $URDEAL_API_KEY"'
  const jsParams = qs.length ? `\nconst qs = new URLSearchParams(${JSON.stringify(Object.fromEntries(qs.map(([k, v]) => [k, String(v)])))})` : ''
  const jsUrl = qs.length ? `'${url}?' + qs` : `'${url}'`
  const pyParams = qs.length ? `, params={${qs.map(([k, v]) => `"${k}": ${typeof v === 'number' ? v : `"${v}"`}`).join(', ')}}` : ''
  return [
    { lang: 'bash', label: 'cURL', code: opts.key ? `curl "${full}" \\\n  ${auth}` : `curl "${full}"` },
    {
      lang: 'javascript',
      label: opts.key ? 'Node (서버)' : 'JavaScript',
      code: opts.key
        ? `${jsParams.trimStart()}${jsParams ? '\n' : ''}const res = await fetch(${jsUrl}, {\n  headers: { Authorization: \`Bearer \${process.env.URDEAL_API_KEY}\` },\n})\nconst body = await res.json()`
        : `${jsParams.trimStart()}${jsParams ? '\n' : ''}const res = await fetch(${jsUrl})\nconst body = await res.json()`,
    },
    {
      lang: 'python',
      label: 'Python',
      code: opts.key
        ? `import os, requests\n\nr = requests.get(\n    "${url}"${pyParams},\n    headers={"Authorization": f"Bearer {os.environ['URDEAL_API_KEY']}"},\n)\nbody = r.json()`
        : `import requests\n\nr = requests.get("${url}"${pyParams})\nbody = r.json()`,
    },
  ]
}
