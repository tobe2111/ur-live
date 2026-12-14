/**
 * 📚 개발자 사이트(`/developers/*`) 문서 모양: 2026-12-14 대표 *"문서 페이지를 만들어야지 않겠어? 개발자 사이트처럼"*.
 * 페이지 하나 = 사람용 HTML(`/developers/{slug}`) + AI 용 마크다운(`/developers/{slug}.md`). 원본은 이 모양 하나다.
 */
export type CodeLang = 'bash' | 'javascript' | 'python' | 'json' | 'text'

export interface CodeSample { lang: CodeLang; label: string; code: string }

export type Block =
  | { t: 'h'; id: string; text: string }
  | { t: 'p'; text: string }
  | { t: 'list'; items: string[] }
  | { t: 'steps'; items: string[] }
  | { t: 'code'; lang: CodeLang; code: string; label?: string }
  | { t: 'tabs'; samples: CodeSample[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'note'; tone: 'info' | 'warn'; text: string }
  | { t: 'cards'; items: Array<{ href: string; title: string; text: string }> }

export interface Param { name: string; in: 'query' | 'path' | 'header'; type: string; required?: boolean; desc: string }
export interface Field { name: string; type: string; desc: string }

/** API 레퍼런스 페이지의 엔드포인트 한 개. 오른쪽 칸(요청 예시·응답)은 여기서 그린다. */
export interface Endpoint {
  method: 'GET' | 'POST'
  /** 기본 주소(`/v1`) 뒤의 경로. 예: `/deals/{id}` */
  path: string
  auth: 'none' | 'key'
  params: Param[]
  fields: Field[]
  samples: CodeSample[]
  response: string
  errors: Array<[status: string, when: string]>
  /** 브라우저에서 "실행해 보기" 로 부를 같은 출처 주소(공개 API 만: 키가 필요한 것은 없다). */
  tryPath?: string
}

export type NavGroup = '시작하기' | '파트너' | 'API 레퍼런스' | '참고'

export interface DocPage {
  slug: string
  group: NavGroup
  /** 본문 제목(H1). 전체 마크다운에선 `## 제목` 이 된다. */
  title: string
  /** 왼쪽 메뉴에 쓰는 짧은 이름(없으면 title). */
  nav?: string
  /** 메타 description(50~160자): 검색 결과·AI 요약에 그대로 나간다. */
  description: string
  blocks: Block[]
  endpoint?: Endpoint
}
