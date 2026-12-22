/** 🧬 주입: 검색 순서 · 뜻으로 찾는 말 · 분류 이름 하나 (2026-12-23 대표 "응 모두 한 번에 고쳐서 배포해줘"). */
const T = 'src/tests/unit/search-relevance-one-name-2026-12-23.test.tsx'
const Q = 'src/features/products/repositories/search-query.ts'
export default [
  { name: '검색관련도: 설명에만 걸린 입점이 1등', file: 'src/features/products/repositories/ProductRepository.ts', find: 'CASE WHEN NOT ${strong} THEN 2 WHEN', replace: 'CASE WHEN NOT ${strong} THEN 0 WHEN', test: T, why: '커피를 찾는데 독채 숙소가 맨 위에 온다.' },
  { name: '검색관련도: 뜻으로 찾는 말이 안 펼쳐진다', file: Q, find: '...conceptVariants(token), ', replace: '', test: T, why: '국밥을 파는데 한식이 0건이다.' },
  { name: '검색관련도: 물음표 상한이 없다', file: Q, find: '.slice(0, perToken)', replace: '', test: T, why: 'D1 한도를 넘어 옛 검색으로 조용히 내려간다.' },
  { name: '검색관련도: 지도가 분류를 다르게 부른다', file: 'src/pages/restaurant-map/voucher-labels.ts', find: "defaultLabel: '미용'", replace: "defaultLabel: '뷰티'", test: T, why: '홈에서 누른 분류를 지도에서 못 찾는다.' },
  { name: '검색관련도: PC 에 지도 버튼이 둘', file: 'src/shared/pc-topnav-first.ts', find: "{ label: '유어샵', path: '/u/me' },", replace: "{ label: '동네딜', path: '/map' }, { label: '유어샵', path: '/u/me' },", test: T, why: '다른 곳인 줄 알고 눌렀는데 같은 화면이다.' },
]
