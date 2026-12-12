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
  {
    name: '[seo-1212] /s/ 서버 메타가 다시 소개 한 줄(또는 일반 문장)만 쓴다',
    file: 'src/worker/utils/surface-ssr-meta.ts',
    find: 'const description = ushopMetaDescription(shopName, sp?.bio, sp?.products, false)',
    replace: "const description = String(sp?.bio || '').trim().slice(0, 200) || `${shopName}의 이용권·상품을 유어딜 유어샵에서 만나보세요.`",
    test: TEST,
    why: '라이브 /s/* 설명 31~33자 — 그 가게가 무엇을 얼마에 파는지 한 글자도 없었다.',
  },
  {
    name: '[seo-1212] 업종이 섞인 유어샵을 한 업종으로 단정한다',
    file: 'src/shared/seo/ushop-description.ts',
    find: "KIND_WORD[String(x.category ?? '')] ?? ''))]",
    replace: "KIND_WORD[String(x.category ?? '')]).filter(Boolean))]",
    test: TEST,
    why: '식사 셋 + 기타 하나인 진열이 "식사 이용권 4개" 로 나간다(거짓 업종).',
  },
  {
    name: '[seo-1212] 판매자 약관 noscript 가 다시 조항 제목만',
    file: 'src/worker/utils/crawler-noscript.ts',
    find: "termsNoscript(terms, h1Of(terms.title), path === '/terms/seller')",
    replace: 'termsNoscript(terms, h1Of(terms.title), false)',
    test: TEST,
    why: '라이브 /terms/seller 크롤러 본문 222자(조항 제목 목록뿐) — 약관 내용이 한 줄도 없었다.',
  },
  {
    name: '[seo-1212] /privacy 첫 문장을 다시 한가운데부터',
    file: 'src/shared/seo/surface-copy.ts',
    find: "'유어팀(상호명: 유어팀, 대표자: 정지원, 이하 \"회사\")은 다음의 목적을 위하여 개인정보를 처리합니다. 처리하고",
    replace: "'처리하고",
    test: TEST,
    why: '라이브 /privacy 크롤러 본문이 문장 한가운데(`처리하고 있는 개인정보는…`)서 시작했다.',
  },
  {
    name: '[seo-1212] FAQ 메타가 다시 ko 번역(31자)을 탄다',
    file: 'src/pages/FAQPage.tsx',
    find: "description={CONSUMER_SURFACE_SEO['/faq'].description}",
    replace: "description={t('faq.seoDesc', { defaultValue: CONSUMER_SURFACE_SEO['/faq'].description })}",
    test: TEST,
    why: 'ko 번역 "유어딜 이용에 대한 자주 묻는 질문과 답변을 확인하세요." 가 SSOT 를 이겨 JS 뒤 설명이 서버와 달라졌다.',
  },
  {
    name: '[seo-1212] 숙소 설명을 다시 200자에서 자른다(서버 ≠ 클라)',
    file: 'src/worker/utils/detail-ssr-meta.ts',
    find: '    const description = stayMetaDescriptionCore(',
    replace: '    const description = baseDesc.slice(0, 200) || stayMetaDescriptionCore(',
    test: TEST,
    why: '라이브 숙소 20쪽 평균 74자 · 긴 소개글은 단어 중간 절단 · 클라는 원문 그대로라 한 URL 두 값이었다.',
  },
  {
    name: '[seo-1212] 지역 설명이 다시 59자 템플릿',
    file: 'src/worker/utils/surface-ssr-meta.ts',
    find: '    description: regionMetaDescription(label),',
    replace: '    description: `${label}의 이용권을 할인가로. 매장에서 바로 사용하세요.`,',
    test: TEST,
    why: '라이브 /region/* 32쪽 설명이 59자 안팎이었다.',
  },
  {
    name: '[seo-1212] 교환권 facet 요약이 다시 21쪽 모두 같은 링크 목록',
    file: 'src/worker/utils/crawler-noscript.ts',
    find: '<noscript>${cat && d ?',
    replace: '<noscript>${false && d ?',
    test: TEST,
    why: '라이브 /vouchers?category=* 21쪽 noscript 가 같은 103자 링크 목록이었다(카테고리 구분 0).',
  },
]
