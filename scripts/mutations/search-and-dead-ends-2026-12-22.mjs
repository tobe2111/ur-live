/** 🧬 주입: 검색과 막다른 길 여섯 (2026-12-22 대표 "응 모두 한 번에 고쳐서 배포해줘"). */
const T = 'src/tests/unit/search-and-dead-ends-2026-12-22.test.tsx'
export default [
  { name: '막다른길: 검색에서 견본이 앞에 온다', file: 'src/features/products/repositories/ProductRepository.ts', find: "ORDER BY (CASE WHEN ${demoSlugSql('p')} THEN 1 ELSE 0 END), _rank DESC,", replace: 'ORDER BY _rank DESC,', test: T, why: '지금 살 수 있는 가게가 견본 뒤로 밀린다.' },
  { name: '막다른길: 강아지로 애견 이용권을 못 찾는다', file: 'src/features/products/repositories/ProductRepository.ts', find: "['강아지', '반려견', '애견', '반려동물', '애견동반'],", replace: "['강아지', '반려견'],", test: T, why: '있는 이용권이 0건으로 보인다.' },
  { name: '막다른길: 결과 없는 추천 검색어도 낸다', file: 'src/features/products/api/search-picks.ts', find: 'return rows.length > 0', replace: 'return true', test: T, why: '눌렀는데 0건이 나온다.' },
  { name: '막다른길: 비로그인 신청이 알림만 띄운다', file: 'src/features/group-buy/useFcfsDetail.ts', find: 'if (!getUserIdSync()) { goLogin(); return }', replace: '', test: T, why: '손님이 어디서 로그인하는지 모른다.' },
  { name: '막다른길: 돌아와도 신청이 안 이어진다', file: 'src/features/group-buy/useFcfsDetail.ts', find: 'if (ready && takeApplyResume()) submit(true)', replace: 'void ready', test: T, why: '로그인한 뒤 같은 버튼을 또 찾아 눌러야 한다.' },
  { name: '막다른길: 돌아온 직후 401 을 또 로그인으로 보낸다', file: 'src/features/group-buy/useFcfsDetail.ts', find: 'status === 401 && !resumed) goLogin()', replace: 'status === 401) goLogin()', test: T, why: '로그인 화면과 상세를 끝없이 오간다.' },
  { name: '막다른길: 로그인 왕복이 신청 표식을 버린다', file: 'src/shared/login-return-query.ts', find: '/^(?:login|apply)$/', replace: '/^login$/', test: T, why: '돌아와도 신청이 안 이어진다.' },
  { name: '막다른길: 없는 상품에서 오류 알림이 뜬다', file: 'src/pages/GroupBuyDetailPage.tsx', find: 'e?.response?.status !== 404', replace: 'e', test: T, why: '화면이 이미 말한 것을 오류로 한 번 더 띄운다.' },
  { name: '막다른길: 입점 제목이 처음부터 접힌다', file: 'src/index.css', find: 'input:focus:not(:placeholder-shown)', replace: 'input:focus', test: T, why: '무엇을 적으라는 화면인지 안 보인다.' },
]
