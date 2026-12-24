/** 🧬 주입 — 검색이 막다른 길로 끝나지 않는다 (2026-12-24) */
const T = 'src/tests/unit/search-no-dead-end-2026-12-24.test.tsx'
export default [
  { name: '검색막다른길 — 왁싱샵이 다시 0건', file: 'src/features/products/repositories/search-query.ts', find: '...shopStem(token), ', replace: '', test: T, why: '파는 게 있는데 없다고 한다.' },
  { name: '검색막다른길 — 네일보다 동네를 고른다', file: 'src/features/products/api/search-relax.ts', find: 'found.filter((x) => !x.place).pop() ?? found[0]', replace: 'found[0]', test: T, why: '강남 네일을 찾았는데 국밥이 나온다.' },
  { name: '검색막다른길 — 교환권 검색이 이용권으로 풀린다', file: 'src/pages/SearchPage.tsx', find: 'navigate(searchHref(searchQuery, scope))', replace: 'navigate(searchHref(searchQuery))', test: T, why: '교환권에서 스타벅스를 찾으면 0건이다.' },
  { name: '검색막다른길 — 가게 이름이 두 번 나온다', file: 'src/pages/group-buy/SellerCard.tsx', find: '  if (storeShown && snsLinks.length === 0) return null\n', replace: '', test: T, why: '같은 이름과 같은 버튼이 나란히 있다.' },
  { name: '검색막다른길 — 견본이 살 수 있는 것보다 앞선다', file: 'src/pages/group-buy/similar-passes.ts', find: 'Number(b.real) - Number(a.real) || ', replace: '', test: T, why: '데모는 항상 후순위(대표).' },
]
