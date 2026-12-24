/** 🧬 주입: 지역 목록 · 상권 리포트 서버 첫 화면 (2026-12-23 대표 "응 모두 해줘"). */
const T = 'src/tests/unit/region-area-first-screen-2026-12-23.test.tsx'
export default [
  { name: '지역상권첫화면: 지역 목록이 시드를 안 읽는다', file: 'src/pages/region/RegionIndexPage.tsx', find: '      initialData: seed,\n', replace: '', test: T, why: '서버가 그린 목록이 로더로 바뀌었다가 다시 나온다.' },
  { name: '지역상권첫화면: 이미 보이는 숫자를 0 부터 다시 센다', file: 'src/pages/region/RegionIndexPage.tsx', find: "seed ? '' : 'ur-ri-grid '", replace: "'ur-ri-grid '", test: T, why: '이미 보이던 목록이 사라졌다 떠오른다.' },
  { name: '지역상권첫화면: 다른 지역 응답을 그린다', file: 'src/shared/area-report-page.ts', find: " && (r.region || '') === region", replace: '', test: T, why: '서울 제목 아래 제주 가게가 나온다.' },
  { name: '지역상권첫화면: 가게 이름을 그대로 HTML 로 넣는다', file: 'src/worker/utils/area-report-first-screen.ts', find: '${esc(openingName(r.biz_name))}', replace: '${r.biz_name}', test: T, why: '공공 데이터의 이름이 태그로 해석된다.' },
  { name: '지역상권첫화면: 마감이 빠진다', file: 'src/worker/index.ts', find: "ssrTarget.slot === 'AREA' || ssrTarget.slot === 'OPENINGS' ?", replace: "ssrTarget.slot === 'OPENINGS' ?", test: T, why: '차가운 응답이 화면 전체를 붙잡는다.' },
]
