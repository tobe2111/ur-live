/** 2026-12-25 — 소개비 제안·협업 코드 서버 첫 화면 */
const T = 'src/tests/unit/collab-first-screen-2026-12-25.test.tsx'
const F = 'src/worker/utils/collab-first-screen.ts'
export default [
  { name: '🤝 소개비 첫 화면 — 앱과 글자 크기가 다르다', file: F, find: 'mt-1 text-[40px] font-bold', replace: 'mt-1 text-[34px] font-bold', test: T, why: '앱이 붙는 순간 화면이 밀린다.' },
  { name: '🤝 소개비 첫 화면 — 지난 제안을 그린다', file: F, find: "if (!join && d.status !== 'pending') return ''", replace: '', test: T, why: '받을 수 없는 조건이 잠깐 보인다.' },
  { name: '🤝 소개비 첫 화면 — 이어받을 때 깜빡인다', file: 'src/pages/link-landing/CollabView.tsx', find: "painted ? undefined : 'ur-ll-in'", replace: "'ur-ll-in'", test: T, why: '그려진 화면이 사라졌다 다시 떠오른다.' },
  { name: '🤝 소개비 첫 화면 — 매장 이름을 태그로 읽는다', file: F, find: 'text-ink">${esc(d.seller_name)}</h1>', replace: 'text-ink">${d.seller_name}</h1>', test: T, why: '매장 이름으로 스크립트를 심을 수 있다.' },
  { name: '🤝 소개비 첫 화면 — 워커가 안 그린다', file: 'src/worker/index.ts', find: 'buildCollabFirstScreen(ssrPayload, url.pathname, urdealLoaderHtml, authed) || urdealLoaderHtml', replace: 'urdealLoaderHtml', test: T, why: '회색 칸 2초로 돌아간다.' },
]
