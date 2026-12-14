/**
 * 🔌 개발자 입구(공개 API·MCP)를 `/llms.txt` 에 싣는 줄 — `agentSearchLines` 와 같은 모양(2026-12-14).
 * 주소는 `features/open-api`(DOCS_PATH·MCP)와 같은 값이다. 바꾸면 둘을 함께(가드 `open-api-2026-12-14`).
 */
export const DEVELOPER_DOCS_PATH = '/developers'
export const DEVELOPER_DOCS_MD_PATH = '/developers.md'
export const DEVELOPER_MCP_PATH = '/mcp'
export const DEVELOPER_OPENAPI_PATH = '/api/open/v1/openapi.json'
/** 🌐 API 전용 주소(2026-12-14 DNS 활성) — 문서·명세·llms 가 이 주소를 안내한다. 옛 주소 `urdeal.kr/api/open/v1` 도 계속 된다. */
export const API_ORIGIN = 'https://api.urdeal.kr'
export const API_BASE_URL = `${API_ORIGIN}/v1`
export const API_MCP_URL = `${API_ORIGIN}/mcp`
export const API_OPENAPI_URL = `${API_ORIGIN}/openapi.json`

export function developerApiLines(base: string): string[] {
  return [
    '## 개발자 (API · MCP)',
    '',
    `- [개발자 문서](${base}${DEVELOPER_DOCS_PATH}): 판매 중인 할인 이용권을 조회하는 무료 공개 API(키 없음, 읽기 전용)`,
    `- [AI 용 문서(마크다운)](${base}${DEVELOPER_DOCS_MD_PATH}): 코딩 AI 에게 이 주소를 주면 연동 코드를 만들 수 있다`,
    `- [OpenAPI 명세](${API_OPENAPI_URL})`,
    `- MCP 서버: ${API_MCP_URL} (Streamable HTTP, 인증 없음, 도구 search_deals · get_deal · list_categories)`,
    `- 파트너 API: ${API_BASE_URL}/partner/deals (회원 API 키, 서버 전용) 내가 소개비를 받는 이용권과 소개 링크`,
    '',
  ]
}
