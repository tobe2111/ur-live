/**
 * 📗 개발자 사이트 입구 `/developers` 와 전체 마크다운 `/developers.md`.
 * (2026-12-14 대표 *"API 문서 페이지도 SEO, GEO 다 할 수 있게"* → *"개발자 사이트처럼 문서 페이지를 만들어야지"*)
 *
 * 페이지 본문은 `./docs/` 에 있다(페이지마다 `/developers/{slug}` + `/developers/{slug}.md`).
 * 이 파일은 입구 화면, 전체 사본, 그리고 예전 import 이름(DOCS_PATH 등)을 이어 준다.
 *
 * ## 왜 서버가 HTML 을 다 그리나 (React 화면이 아니라)
 * 네이버·카카오·AI 검색 크롤러 다수는 JS 를 안 돌린다. 문서는 본문 그 자체가 상품이라 첫 바이트부터
 * 글자가 다 있어야 한다. 그래서 title·description·canonical·OG·JSON-LD 까지 서버가 낸다.
 *
 * ⚠️ 대외 문구: em-dash 금지(anti-slop R1). 숫자(한도)는 상수에서 온다.
 */
import { OPEN_API_BASE } from './open-deals'
import { withCrumbRoot, crumbItems } from '@/shared/seo/breadcrumb'
import { API, MCP_URL, LEGACY_API, DOCS_PATH, DOCS_MD_PATH, DOCS_UPDATED, pagePath, requestSamples } from './docs/common'
import { DOCS_PAGES, DOCS_FAQ } from './docs/index'
import { blockHtml, inlineHtml, esc, renderHomeShell, renderDocPageMd, aiLinks } from './docs/render'

export { DOCS_PATH, DOCS_MD_PATH, DOCS_UPDATED, DOCS_FAQ, inlineHtml }
export { DOCS_PAGES, findDocPage } from './docs/index'
export { renderDocPageHtml, renderDocPageMd } from './docs/render'

export const DOCS_TITLE = '유어딜 개발자 문서: 할인 이용권 API와 MCP'
export const DOCS_DESCRIPTION =
  '유어딜에서 판매 중인 동네 가게 할인 이용권을 조회하는 무료 공개 API와 MCP 서버. 키 없이 바로 쓰고, AI 코딩 도구에 주소 하나만 주면 연동 코드를 만들 수 있습니다.'

export function renderDevelopersMarkdown(): string {
  const out = [`# ${DOCS_TITLE}`, '', `> ${DOCS_DESCRIPTION}`, '', `문서: ${OPEN_API_BASE}${DOCS_PATH} · 갱신: ${DOCS_UPDATED}`, '']
  out.push('## 목차', '', ...DOCS_PAGES.map((p) => `- [${p.title}](${OPEN_API_BASE}${pagePath(p.slug)}.md)`), '')
  for (const p of DOCS_PAGES) out.push(renderDocPageMd(p, 2))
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
      hasPart: DOCS_PAGES.map((p) => ({ '@type': 'TechArticle', headline: p.title, url: `${OPEN_API_BASE}${pagePath(p.slug)}` })),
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

export function renderDevelopersHtml(): string {
  const hero = [
    '<h1>할인 이용권 API와 MCP</h1>',
    `<p class="lead">${esc(DOCS_DESCRIPTION)}</p>`,
    `<div class="acts"><a class="btn primary" href="${pagePath('quickstart')}">빠른 시작</a><a class="btn" href="${pagePath('deals-list')}">API 레퍼런스</a><a class="btn" href="${pagePath('ai')}">AI 로 구현하기</a>${aiLinks(`${OPEN_API_BASE}${DOCS_MD_PATH}`)}</div>`,
  ].join('')
  const groups = (['시작하기', '파트너', 'API 레퍼런스', '참고'] as const).map((g, i) => ({
    id: `g${i + 1}`, text: g, pages: DOCS_PAGES.filter((p) => p.group === g),
  }))
  const content = [
    blockHtml({ t: 'h', id: 'first', text: '1분 만에 첫 요청' }),
    blockHtml({ t: 'tabs', samples: requestSamples('/deals', { params: { area: '서초구', limit: 3 } }) }),
    blockHtml({ t: 'note', tone: 'info', text: `기본 주소는 \`${API}\` 입니다. 예전 주소 \`${LEGACY_API}\` 도 똑같이 됩니다.` }),
    blockHtml({ t: 'h', id: 'mcp', text: 'AI 도구에 바로 연결' }),
    blockHtml({ t: 'code', lang: 'bash', label: 'Claude Code', code: `claude mcp add --transport http urdeal ${MCP_URL}` }),
    ...groups.map((g) => blockHtml({ t: 'h', id: g.id, text: g.text }) + blockHtml({ t: 'cards', items: g.pages.map((p) => ({ href: pagePath(p.slug), title: p.title, text: p.description })) })),
    blockHtml({ t: 'h', id: 'faq', text: '자주 묻는 질문' }),
    DOCS_FAQ.map((f) => `<h3>${esc(f.q)}</h3><p>${inlineHtml(f.a)}</p>`).join(''),
  ].join('')
  return renderHomeShell(hero, content, developersJsonLd(), DOCS_TITLE, DOCS_DESCRIPTION)
}
