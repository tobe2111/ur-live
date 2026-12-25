/** 2026-12-25 — 카톡으로 보내는 링크의 카드·색인·미리받기 */
const T = 'src/tests/unit/private-link-cards-2026-12-25.test.tsx'
export default [
  { name: '💌 링크 카드 — 선물 링크가 홈 카드로 돌아간다', file: 'src/shared/private-link-seo.ts', find: "[/^\\/gift\\/(?:v|claim)\\/[^/]+$/,", replace: "[/^\\/gift\\/(?:v)\\/never$/,", test: T, why: '개인 링크가 다시 색인 가능 + 광고 같은 카드.' },
  { name: '💌 링크 카드 — 매장 이름을 안 싣는다', file: 'src/worker/index.ts', find: 'buildCollabMeta(ssrSlot, ssrPayload, origin2, url.pathname) ?? ', replace: '', test: T, why: '어느 매장이 보냈는지 카드에 없다.' },
  { name: '💌 링크 카드 — 지난 제안의 비율을 계속 말한다', file: 'src/worker/utils/collab-ssr.ts', find: "if (typeof d.status === 'string' && d.status !== 'pending') return null", replace: '', test: T, why: '받을 수 없는 조건을 카드가 약속한다.' },
  { name: '💌 링크 카드 — 없는 코드가 200 으로 색인된다', file: 'src/worker/utils/surface-ssr-meta.ts', find: "  'COLLAB',\n", replace: '', test: T, why: '무한 soft-404.' },
  { name: '💌 링크 첫 화면 — 다른 코드에 앞 매장 시드를 쓴다', file: 'src/pages/link-landing/collab-seed.ts', find: ' || opened !== path', replace: '', test: T, why: '다른 매장 조건이 잠깐 보인다.' },
  { name: '💌 링크 첫 화면 — 로그인 전에 안 쓸 화면을 받는다', file: 'src/shared/route-surface.ts', find: "return authed ? 'storeInvite' : 'login'", replace: "return 'storeInvite'", test: T, why: '로그인 화면 코드가 다시 늦게 출발한다.' },
  { name: '💌 링크 첫 화면 — 코드를 두 번 넣는다', file: 'src/pages/InfluencerJoinPage.tsx', find: 'if (autoRan.current || loading', replace: 'if (loading', test: T, why: '시드 뒤 새 값이 오면 다시 넣는다.' },
]
