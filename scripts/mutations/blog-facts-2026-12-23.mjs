/** 🧬 주입: 블로그가 지금 되는 것만 말한다 (2026-12-23 대표 "응 모두 고쳐서 배포해줘"). */
const T = 'src/tests/unit/blog-facts-2026-12-23.test.tsx', F = 'src/features/blog/api/blog-seed.ts'
export default [
  { name: '블로그사실: 끝난 충전을 다시 권한다', file: F, find: '후기로 모아 다음 결제에 쓸 때', replace: '미리 충전해 결제를 빠르게', test: T, why: '손님이 없는 충전 화면을 찾는다.' },
  { name: '블로그사실: 정산 글이 옛 수수료를 적는다', file: F, find: '| 수수료(${F.feeDirect}) |', replace: '| 수수료(5%) |', test: T, why: '입점 안내(10%)와 다른 숫자로 약속한다.' },
  { name: '블로그사실: 손님 글이 가게 등록을 권한다', file: 'src/shared/blog-page.ts', find: "tags.includes('사업자유저') ?", replace: 'tags ?', test: T, why: '글을 읽은 손님이 갈 곳이 없다.' },
  { name: '블로그사실: 빈 체험단 화면이 막다른 길이다', file: 'src/pages/ExperienceCampaignsPage.tsx', find: "cta={{ label: '이용권 둘러보기', to: '/' }}", replace: '', test: T, why: '모집이 없는 날 손님이 그대로 나간다.' },
]
