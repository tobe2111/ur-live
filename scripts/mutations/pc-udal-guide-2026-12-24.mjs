/** 🦦 PC 홈 유달이 안내 (2026-12-24) */
const TEST = 'src/tests/unit/pc-udal-guide-2026-12-24.test.tsx'
const G = 'src/pages/pc-home/udal-guide.ts'
export default [
  { name: '유달이안내 — 말풍선이 겹쳐 쌓인다', file: 'src/pages/pc-home/PcUdalGuide.tsx', find: '<section key={`say-${act.n}`}', replace: '<section key={`udal-${act.n}`}', test: TEST, why: '형제 둘이 같은 key 를 쓰면 지난 장면의 말풍선이 남는다(렌더에서 실제로 봤다).' },
  { name: '유달이안내 — 바로 전 장면이 또 나온다', file: G, find: '.filter((a) => a !== o.last)', replace: '', test: TEST, why: '무작위의 요점은 올 때마다 다르다는 것이다.' },
  { name: '유달이안내 — 이용권 1개 지역에서도 숫자를 자랑한다', file: G, find: "if (o.count >= GUIDE_COUNT_MIN) a.push('bring')", replace: "a.push('bring')", test: TEST, why: '"대전 이용권 1개 가져왔어요" 는 빈 가게로 읽힌다.' },
  { name: '유달이안내 — 숙소 값에서 물결이 빠진다', file: 'src/pages/pc-home/PcStayFeature.tsx', find: '/1박~</span>', replace: '/1박</span>', test: TEST, why: '홈 144,000원, 그날 상세 270,000원 — 최저가임을 밝히지 않으면 속인 값이 된다.' },
  { name: '유달이안내 — 입점한 사장님에게도 입점을 권한다', file: G, find: "if (!o.owner) a.push('owner')", replace: "a.push('owner')", test: TEST, why: '이미 파는 사장님이 매번 가입 권유를 받으면 우리가 못 알아보는 것처럼 보인다.' },
  { name: '유달이안내 — 손을 올려도 저절로 넘어간다', file: 'src/pages/pc-home/PcUdalGuide.tsx', find: 'animation-play-state: paused;', replace: '', test: TEST, why: '읽는 도중에 말이 바뀌면 누르려던 이용권을 놓친다.' },
]
