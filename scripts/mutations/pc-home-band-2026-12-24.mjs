const TEST = 'src/tests/unit/pc-home-band-2026-12-24.test.ts'
const file = 'src/pages/pc-home/PcHomeAppBand.tsx'
export default [
  { name: '[PC띠] 이용권이 모자라도 빈 폰을 그린다', file, find: 'return out.length === ROWS + 1 ? out : []', replace: 'return out', test: TEST, why: '줄이 비거나 상세 폰이 빈 채로 나온다.' },
  { name: '[PC띠] 사진 없는 이용권을 넣는다', file, find: "if (!d.image_url || !(Number(d.price) > 0)", replace: "if (!(Number(d.price) > 0)", test: TEST, why: '회색 빈 칸이 폰 한가운데 뜬다.' },
]
