const test = 'src/tests/unit/partner-finder-2026-12-24.test.tsx'
export default [
  {
    name: '[소개 찾기] 못 불러온 것을 없다고 한다',
    file: 'src/pages/SellerInfluencersPage.tsx',
    find: "setState(res?.data?.blocked ? 'ready' : 'failed')",
    replace: "setState('ready')",
    test,
    why: '서버가 잠깐 멈춘 것을 "조건에 맞는 사람이 없어요" 로 읽고 나간다.',
  },
  {
    name: '[소개 찾기] 빈 소개비를 0% 로 보낸다',
    file: 'src/pages/seller-influencers/OfferForm.tsx',
    find: '!pct.trim() || ',
    replace: '',
    test,
    why: 'Number("") 는 0 이라 소개비 없는 제안이 나간다.',
  },
]
