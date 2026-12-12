/**
 * 🔎 2026-12-12 크롤러 SEO 묶음 — 주입 매니페스트.
 * 가드: src/tests/unit/seo-crawler-meta-batch-2026-12-12.test.ts
 */
const TEST = 'src/tests/unit/seo-crawler-meta-batch-2026-12-12.test.ts'

export default [
  {
    name: '[seo-1212] /pass 설명 자르기를 경계 없는 200자로 되돌린다',
    file: 'src/utils/meta-description-pad.ts',
    find: '  if (t.length <= max) return t\n',
    replace: '  if (t.length <= max || true) return t.slice(0, 200)\n',
    test: TEST,
    why: '라이브 /pass/3123 설명이 `… 사용 불` 로 단어 한가운데서 끊겼다.',
  },
  {
    name: '[seo-1212] /pass 제목 꼬리에서 지역을 뺀다',
    file: 'src/shared/seo/detail-title.ts',
    find: 'const region = passTitleRegion(address, `${n} ${store}`)',
    replace: "const region = '' as string; void passTitleRegion",
    test: TEST,
    why: '가게 이름이 같은 다른 매장 6곳이 같은 제목(`… - 입주청소`)으로 돌아간다.',
  },
  {
    name: '[seo-1212] 첫 화면과 noscript 를 맨 + 로 붙인다 (h1 둘)',
    file: 'src/worker/utils/first-screen-join.ts',
    find: '  if (!n || !FIRST_SCREEN_H1.test(f)) return f + n\n',
    replace: '  return f + n\n',
    test: TEST,
    why: '/region·/faq·/terms·/refund·/stays·/urshorts 크롤러 문서에 h1 이 둘로 돌아간다.',
  },
  {
    name: '[seo-1212] 워커 FAQ 조립 자리가 도우미를 우회한다',
    file: 'src/worker/index.ts',
    find: 'el.setInnerContent(joinFirstScreenNoscript(faqFirst, faqNs), { html: true })',
    replace: 'el.setInnerContent(faqFirst + faqNs, { html: true })',
    test: TEST,
    why: '도우미가 있어도 한 자리가 맨 + 로 붙이면 그 표면만 h1 이 둘이 된다.',
  },
]
