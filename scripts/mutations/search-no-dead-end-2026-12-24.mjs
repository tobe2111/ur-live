/** 🧬 주입 — 검색이 막다른 길로 끝나지 않는다 (2026-12-24) */
const T = 'src/tests/unit/search-no-dead-end-2026-12-24.test.tsx'
export default [
  { name: '검색막다른길 — 왁싱샵이 다시 0건', file: 'src/features/products/repositories/search-query.ts', find: '...shopStem(token), ', replace: '', test: T, why: '파는 게 있는데 없다고 한다.' },
  { name: '검색막다른길 — 네일보다 동네를 고른다', file: 'src/features/products/api/search-relax.ts', find: 'found.filter((x) => !x.place).pop() ?? found[0]', replace: 'found[0]', test: T, why: '강남 네일을 찾았는데 국밥이 나온다.' },
  { name: '검색막다른길 — 교환권 검색이 이용권으로 풀린다', file: 'src/pages/SearchPage.tsx', find: 'navigate(searchHref(searchQuery, scope))', replace: 'navigate(searchHref(searchQuery))', test: T, why: '교환권에서 스타벅스를 찾으면 0건이다.' },
  { name: '검색막다른길 — 가게 이름이 두 번 나온다', file: 'src/pages/group-buy/SellerCard.tsx', find: '  if (storeShown && snsLinks.length === 0) return null\n', replace: '', test: T, why: '같은 이름과 같은 버튼이 나란히 있다.' },
  { name: '검색막다른길 — 견본이 살 수 있는 것보다 앞선다', file: 'src/pages/group-buy/similar-passes.ts', find: 'Number(b.real) - Number(a.real) || ', replace: '', test: T, why: '데모는 항상 후순위(대표).' },
  { name: '검색막다른길 — PC 첫 화면 사진을 두 번 받는다', file: 'src/worker/utils/search-first-screen.ts', find: 'cardHtml(p as never, i < 4, undefined, false, HOME_CARD_IMG_WIDTH_LG)', replace: 'cardHtml(p as never, i < 4)', test: 'src/tests/unit/search-results-first-screen-2026-11-10.test.tsx', why: '서버와 앱의 사진 폭이 갈려 LCP 가 두 배가 된다(2026-12-24 라이브).' },
  { name: '검색막다른길 — PC 지역 화면 사진을 두 번 받는다', file: 'src/worker/utils/region-first-screen.ts', find: 'pcPath ? HOME_CARD_IMG_WIDTH_LG : undefined', replace: 'undefined', test: T, why: '검색과 같은 병.' },
]
