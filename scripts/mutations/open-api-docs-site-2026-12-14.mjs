/** 📚 2026-12-14 개발자 사이트(/developers/*) — 가드: src/tests/unit/open-api-docs-site-2026-12-14.test.ts */
const TEST = 'src/tests/unit/open-api-docs-site-2026-12-14.test.ts'

export default [
  {
    name: '[docs-site] 없는 slug 를 200 으로 낸다(빈 문서가 색인된다)',
    file: 'src/features/open-api/open-api-public.routes.ts',
    find: "    c.header('X-Robots-Tag', 'noindex')\n",
    replace: '',
    test: TEST,
    why: '없는 문서 주소가 색인 대상으로 남는다.',
  },
  {
    name: '[docs-site] sitemap 이 하위 페이지를 제출하지 않는다',
    file: 'src/worker/routes/sitemap.routes.ts',
    find: "    ...DOCS_PAGES.map((p) => ({ loc: `/developers/${p.slug}`, priority: 0.4, changefreq: 'monthly' })),\n",
    replace: '',
    test: TEST,
    why: '검색엔진이 레퍼런스 페이지의 존재를 모른다(입구 한 장만 색인).',
  },
  {
    name: '[docs-site] 명세에만 있고 문서엔 없는 엔드포인트',
    file: 'src/features/open-api/docs/index.ts',
    find: "  ...REFERENCE_PAGES.filter((p) => p.group === 'API 레퍼런스'),\n",
    replace: "  ...REFERENCE_PAGES.filter((p) => p.group === 'API 레퍼런스' && p.slug !== 'partner-stats'),\n",
    test: TEST,
    why: '명세와 사람용 문서가 갈라진다(개발자가 찾는 엔드포인트가 사이트에 없다).',
  },
  {
    name: '[docs-site] 파트너 예시가 키를 주소에 넣는다',
    file: 'src/features/open-api/docs/common.ts',
    find: "    { lang: 'bash', label: 'cURL', code: opts.key ? `curl \"${full}\" \\\\\\n  ${auth}` : `curl \"${full}\"` },",
    replace: "    { lang: 'bash', label: 'cURL', code: opts.key ? `curl \"${full}?key=$URDEAL_API_KEY\"` : `curl \"${full}\"` },",
    test: TEST,
    why: '문서가 키를 주소에 넣도록 가르치면 키가 로그·리퍼러로 샌다(서버는 그 요청을 거절한다).',
  },
  {
    name: '[docs-site] 레퍼런스 페이지에 마크다운 대체 링크가 빠진다',
    file: 'src/features/open-api/docs/render.ts',
    find: '<link rel="alternate" type="text/markdown" href="${o.mdHref}" title="마크다운(AI 용)">\n',
    replace: '',
    test: TEST,
    why: 'AI 도구가 페이지에서 마크다운 사본을 못 찾는다(GEO).',
  },
]
