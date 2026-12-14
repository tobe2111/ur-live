/**
 * 📚 개발자 사이트(`/developers/*`) 가드 — 2026-12-14 대표 *"문서 페이지를 만들어야지 않겠어? 개발자 사이트처럼"*.
 *
 * 지키는 것
 *  ① 페이지마다 사람용 HTML 과 AI 용 마크다운이 있고, 메타(canonical·description)가 갖춰져 있다
 *  ② 문서 안의 `/developers/…` 링크는 전부 실재하는 페이지다(죽은 메뉴·이전/다음 링크 0)
 *  ③ API 레퍼런스 ⇔ OpenAPI 명세 ⇔ api.urdeal.kr 매핑이 서로 같은 엔드포인트를 말한다
 *  ④ 라우트·sitemap 이 페이지 목록(SSOT `docs/index.ts`)을 따른다. 없는 slug 는 404 + noindex
 *  ⑤ 대외 문구 em-dash 0, 키가 필요한 엔드포인트엔 "실행해 보기" 없음(키를 브라우저에 넣게 만들지 않는다)
 *
 * 못 막는 것: 화면이 실제로 예쁘게 보이는지(렌더 확인은 사람 몫), 응답 예시 값이 라이브 값과 같은지.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { DOCS_PAGES, findDocPage, renderDocPageHtml, renderDocPageMd, renderDevelopersHtml, renderDevelopersMarkdown } from '@/features/open-api/developer-docs'
import { openApiSpecV1 } from '@/features/open-api/open-api-spec'
import { mapApiHostPath } from '@/features/open-api/api-host'
import { openApiPublicRoutes } from '@/features/open-api/open-api-public.routes'

describe('① 페이지 목록과 메타', () => {
  it('slug 는 고유하고 주소에 안전하다', () => {
    const slugs = DOCS_PAGES.map((p) => p.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9-]+$/)
    expect(slugs.length).toBeGreaterThanOrEqual(14)
  })
  it('description 50~160자(검색 결과·AI 요약에 그대로 나간다)', () => {
    for (const p of DOCS_PAGES) expect(p.description.length, p.slug).toBeGreaterThanOrEqual(50)
    for (const p of DOCS_PAGES) expect(p.description.length, p.slug).toBeLessThanOrEqual(160)
  })
  it('HTML: canonical · h1 · 마크다운 대체 링크 · JSON-LD', () => {
    for (const p of DOCS_PAGES) {
      const html = renderDocPageHtml(p)
      expect(html, p.slug).toContain(`<link rel="canonical" href="https://urdeal.kr/developers/${p.slug}">`)
      expect(html, p.slug).toContain(`<h1>`)
      expect(html, p.slug).toContain(`href="https://urdeal.kr/developers/${p.slug}.md"`)
      expect(html, p.slug).toContain('"@type":"BreadcrumbList"')
      expect(html.replace(/<[^>]+>/g, '').length, p.slug).toBeGreaterThan(800) // 크롤러가 받는 글자
    }
  })
  it('마크다운: 제목으로 시작하고 상대 링크가 없다', () => {
    for (const p of DOCS_PAGES) {
      const md = renderDocPageMd(p)
      expect(md.startsWith(`# ${p.title}`), p.slug).toBe(true)
      expect(md, p.slug).not.toMatch(/\]\(\/[^)]/)
    }
  })
})

describe('② 죽은 링크 0', () => {
  it('문서 안의 /developers/… 링크가 전부 실재한다', () => {
    const pages = [renderDevelopersHtml(), ...DOCS_PAGES.map(renderDocPageHtml)]
    const bad: string[] = []
    for (const html of pages) {
      for (const m of html.matchAll(/href="\/developers\/([a-z0-9-]+)(\.md)?"/g)) if (!findDocPage(m[1])) bad.push(m[0])
    }
    expect(bad).toEqual([])
  })
})

describe('③ 레퍼런스 ⇔ 명세 ⇔ api 호스트', () => {
  const refs = DOCS_PAGES.filter((p) => p.endpoint)
  it('문서의 엔드포인트 = 명세의 paths (빠짐·덧붙임 없음)', () => {
    expect(refs.map((p) => p.endpoint!.path).sort()).toEqual(Object.keys(openApiSpecV1.paths).sort())
  })
  it('엔드포인트마다 api.urdeal.kr 에서 매핑된다', () => {
    for (const p of refs) expect(mapApiHostPath(`/v1${p.endpoint!.path.replace('{id}', '1')}`), p.slug).not.toBeNull()
  })
  it('키가 필요한 엔드포인트엔 실행해 보기가 없고, 예시가 키를 헤더로만 보낸다', () => {
    for (const p of refs.filter((r) => r.endpoint!.auth === 'key')) {
      expect(p.endpoint!.tryPath, p.slug).toBeUndefined()
      for (const s of p.endpoint!.samples) {
        expect(s.code, `${p.slug} ${s.label}`).toMatch(/Authorization/)
        expect(s.code, `${p.slug} ${s.label}`).not.toMatch(/[?&]key=/)
      }
    }
  })
  it('실행해 보기는 같은 출처의 공개 API 만 부른다', () => {
    for (const p of refs.filter((r) => r.endpoint!.tryPath)) expect(p.endpoint!.tryPath!.startsWith('/api/open/v1/'), p.slug).toBe(true)
  })
})

describe('④ 라우트 · sitemap', () => {
  it('페이지와 페이지 마크다운이 200, 없는 slug 는 404 + noindex', async () => {
    // 워커 전역 엣지 캐시(caches.default)와 waitUntil 을 흉내 낸다(라우트에 publicCache 가 붙어 있다).
    const store = new Map<string, Response>()
    ;(globalThis as unknown as { caches: unknown }).caches = {
      default: { match: async (k: Request) => store.get(k.url)?.clone(), put: async (k: Request, r: Response) => { store.set(k.url, r) } },
    }
    const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} }
    const req = (path: string) => openApiPublicRoutes.request(path, {}, {}, ctx as never)
    const ok = await req('/developers/quickstart')
    expect(ok.status).toBe(200)
    expect(await ok.text()).toContain('<h1>빠른 시작</h1>')
    const md = await req('/developers/deals-list.md')
    expect(md.status).toBe(200)
    expect(md.headers.get('content-type')).toContain('text/markdown')
    const nf = await req('/developers/nope')
    expect(nf.status).toBe(404)
    expect(nf.headers.get('x-robots-tag')).toBe('noindex')
  })
  it('sitemap 이 페이지 목록을 그대로 제출한다', () => {
    const src = readFileSync('src/worker/routes/sitemap.routes.ts', 'utf8')
    expect(src).toContain("...DOCS_PAGES.map((p) => ({ loc: `/developers/${p.slug}`")
  })
})

describe('⑤ 대외 문구', () => {
  it('em-dash 0 (anti-slop R1)', () => {
    for (const p of DOCS_PAGES) {
      expect(renderDocPageHtml(p), p.slug).not.toContain('—')
      expect(renderDocPageMd(p), p.slug).not.toContain('—')
    }
    expect(renderDevelopersMarkdown()).not.toContain('—')
  })
  it('anti-slop 가드가 docs 폴더를 검사 범위에 둔다', () => {
    expect(readFileSync('scripts/check-anti-slop-copy.mjs', 'utf8')).toContain('src/features/open-api/docs/pages-guide.ts')
  })
})
