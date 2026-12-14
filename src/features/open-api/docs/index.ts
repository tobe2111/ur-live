/**
 * 📚 개발자 사이트 페이지 목록: 메뉴 순서 = 이 배열 순서. 새 페이지는 여기에 넣으면 메뉴·검색·sitemap·마크다운에 다 실린다.
 */
import { OPEN_API_BASE, OPEN_MAX_LIMIT, OPEN_MAX_PAGE } from '../open-deals'
import { DOCS_MD_PATH, KEYS_URL, MCP_URL, OPENAPI_URL } from './common'
import { GUIDE_PAGES } from './pages-guide'
import { REFERENCE_PAGES } from './pages-reference'
import type { DocPage, NavGroup } from './types'

export const DOCS_FAQ: Array<{ q: string; a: string }> = [
  { q: '유어딜 API 는 무료인가요?', a: '네. 공개 API, 파트너 API, MCP 모두 무료입니다. 공개 API 와 MCP 는 가입이나 키 없이 바로 씁니다.' },
  { q: '전체 이용권 목록을 한 번에 받을 수 있나요?', a: `아니요. 가격표를 통째로 가져가는 것을 막기 위해 검색어, 지역, 위치 중 하나가 있어야 답하고 한 번에 최대 ${OPEN_MAX_LIMIT}건, ${OPEN_MAX_PAGE}쪽까지 줍니다.` },
  { q: 'API 로 결제나 예약을 할 수 있나요?', a: '지금은 조회만 됩니다. 구매는 응답의 url(유어딜 이용권 페이지)에서 손님이 직접 합니다.' },
  { q: 'MCP 는 무엇이고 어떻게 연결하나요?', a: `MCP 는 Claude, ChatGPT, Cursor 같은 AI 도구가 외부 기능을 부르는 표준입니다. 주소 ${MCP_URL} 를 AI 도구의 MCP(커넥터) 설정에 넣으면 AI 가 유어딜 이용권을 직접 찾습니다.` },
  { q: '요청 한도가 있나요?', a: 'MCP 는 IP 하나당 분당 60회입니다. REST 는 결과를 1~5분 캐시하니 같은 요청을 반복하지 말고 저장해 두세요(5분 이내).' },
  { q: 'API 로 소개비를 받을 수 있나요?', a: `네. 회원이면 ${KEYS_URL} 에서 키를 만들어 파트너 API 로 내 소개 링크(referral_url)를 받습니다. 손님이 그 링크로 24시간 안에 사면 매장이 정한 소개비가 쌓입니다. 키는 서버에만 두세요.` },
  { q: '문서를 AI 에게 읽히려면 어떤 주소를 주면 되나요?', a: `${OPEN_API_BASE}${DOCS_MD_PATH} (마크다운 전체) 또는 ${OPENAPI_URL} (OpenAPI 명세) 를 주면 됩니다. 페이지 하나만이면 주소 끝에 .md 를 붙이세요.` },
]

const FAQ_PAGE: DocPage = {
  slug: 'faq',
  group: '참고',
  title: '자주 묻는 질문',
  description: '유어딜 API 요금, 전체 목록, 결제 가능 여부, MCP 연결, 요청 한도, 소개비, AI 용 문서 주소에 대한 자주 묻는 질문.',
  blocks: DOCS_FAQ.flatMap((f, i) => [{ t: 'h' as const, id: `q${i + 1}`, text: f.q }, { t: 'p' as const, text: f.a }]),
}

/** 메뉴 순서. 가이드 → API 레퍼런스 → 참고. */
export const DOCS_PAGES: DocPage[] = [
  ...GUIDE_PAGES,
  ...REFERENCE_PAGES.filter((p) => p.group === 'API 레퍼런스'),
  ...REFERENCE_PAGES.filter((p) => p.group === '참고'),
  FAQ_PAGE,
]

export const NAV_GROUPS: NavGroup[] = ['시작하기', '파트너', 'API 레퍼런스', '참고']

const BY_SLUG = new Map(DOCS_PAGES.map((p) => [p.slug, p]))
export function findDocPage(slug: string): DocPage | undefined {
  return BY_SLUG.get(slug)
}

export function neighbors(slug: string): { prev?: DocPage; next?: DocPage } {
  const i = DOCS_PAGES.findIndex((p) => p.slug === slug)
  return { prev: i > 0 ? DOCS_PAGES[i - 1] : undefined, next: i >= 0 ? DOCS_PAGES[i + 1] : undefined }
}
