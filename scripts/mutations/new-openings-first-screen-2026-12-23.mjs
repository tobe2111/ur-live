/** 🧬 주입: 새 가게 서버 첫 화면 (2026-12-23 대표 "새 가게 화면도 서버가 먼저 그리게 고쳐줘"). */
const T = 'src/tests/unit/new-openings-first-screen-2026-12-23.test.tsx'
const P = 'src/pages/NewOpeningsPage.tsx'
const F = 'src/worker/utils/new-openings-first-screen.ts'
export default [
  { name: '새가게첫화면: 앱이 시드를 안 읽는다', file: P, find: 'useState<OpeningsResp | null>(readSeed)', replace: 'useState<OpeningsResp | null>(null)', test: T, why: '서버가 그린 목록이 로더로 바뀌었다가 다시 나온다.' },
  { name: '새가게첫화면: 서버 카드 글자가 앱과 갈린다', file: F, find: '${esc(openingMeta(o))}', replace: "${esc(o.category || '')}", test: T, why: '앱이 붙는 순간 글자가 바뀐다.' },
  { name: '새가게첫화면: 가게 이름을 그대로 HTML 로 넣는다', file: F, find: "${esc(String(o.biz_name || ''))}", replace: "${String(o.biz_name || '')}", test: T, why: '공공 데이터의 이름이 태그로 해석된다.' },
  { name: '새가게첫화면: 시드 마감이 빠진다', file: 'src/worker/index.ts', find: "ssrTarget.slot === 'OPENINGS' ? withSeedDeadline(seedP, OPENINGS_SEED_DEADLINE_MS)", replace: "ssrTarget.slot === 'OPENINGS' ? withSeedDeadline(seedP, 60000)", test: T, why: '차가운 응답이 화면 전체를 1초 넘게 붙잡는다.' },
  { name: '새가게첫화면: 첫 화면 CSS 를 안 싣는다', file: 'src/worker/utils/css-first-boot.ts', find: "  if (p === '/new-openings') return 'newOpenings'\n", replace: '', test: T, why: '글자가 스타일 없이 먼저 보인다.' },
]
