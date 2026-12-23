const T = 'src/tests/unit/stay-list-price-2026-12-23.test.tsx'
export default [
  { name: '숙소정가: 연휴 요금에 정가를 지어낸다', file: 'src/shared/stay-list-price.ts', find: ' || Number(total) !== base * nights', replace: '', test: T, why: '사장님이 적지 않은 정가를 손님에게 말한다.' },
  { name: '숙소정가: 머리에서 할인율이 사라진다', file: 'src/pages/stay-detail/StayHeadCard.tsx', find: '{stayOffPct(minPrice, listPrice)}%', replace: '', test: T, why: '할인 중인데 화면에 안 보인다.' },
  { name: '숙소정가: 사진 틀과 자르는 비율이 갈린다', file: 'src/shared/detail-hero-image.ts', find: "DETAIL_HERO_ASPECT = '4/3'", replace: "DETAIL_HERO_ASPECT = '3/2'", test: T, why: '서버가 자른 사진을 화면이 한 번 더 자른다.' },
]
