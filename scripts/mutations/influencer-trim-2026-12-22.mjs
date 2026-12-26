/**
 * ✂️ 소개(인플루언서) 화면 정리 (2026-12-22) — 주입 매니페스트.
 * 가드: src/tests/unit/influencer-trim-2026-12-22.test.ts
 */
const TEST = 'src/tests/unit/influencer-trim-2026-12-22.test.ts'
const API = 'src/features/group-buy/api/marketing.routes.ts'

export default [
  {
    name: '[소개 화면 정리] 첫 저장이 받는 방법을 버린다',
    file: API,
    find: "      body.payout_method || 'cash',\n",
    replace: "      'cash',\n",
    test: TEST,
    why: '딜을 골라도 현금으로 남아, 최소 금액이 찰 때까지 못 받는다.',
  },
  {
    name: '[소개 화면 정리] 공개 순위가 프로필을 공개하지 않은 사람의 이름을 낸다',
    file: API,
    find: 'JOIN influencer_profiles f ON f.user_id = u.id AND f.is_open = 1',
    replace: 'JOIN influencer_profiles f ON f.user_id = u.id',
    test: TEST,
    why: '로그인 없이 보이는 화면에 동의하지 않은 이름이 나온다.',
  },
  {
    name: '[소개 화면 정리] 공개 순위에 받은 금액이 다시 실린다',
    file: API,
    find: 'attribution_count: r.attribution_count, seller_count: r.seller_count }',
    replace: 'attribution_count: r.attribution_count, seller_count: r.seller_count, total_commission: r.total_commission }',
    test: TEST,
    why: '남이 얼마 벌었는지 누구나 본다.',
  },
  {
    name: '[소개 화면 정리] 매장 찾기에서 요청 버튼이 사라진다',
    file: 'src/pages/curator-page/LinkshopPinPicker.tsx',
    find: 'onClick={() => requestDeal(p)}',
    replace: 'onClick={() => undefined}',
    test: TEST,
    why: '협업을 맺어야 받는다고 말하면서 맺을 방법이 없는 화면으로 돌아간다.',
  },
  {
    name: '[소개 화면 정리] 옛 추천 적립 주소가 정산으로 안 간다',
    file: 'src/App.tsx',
    find: '<Route path="/my-commissions" element={<Navigate to="/influencer/settlement" replace />} />',
    replace: '<Route path="/my-commissions" element={<Navigate to="/user/profile" replace />} />',
    test: TEST,
    why: '알림에 이미 박힌 주소가 소개비와 무관한 화면으로 떨어진다.',
  },
  {
    name: '[소개 화면 정리] 정산 정보 시트의 글자가 화면 끝에 붙는다',
    file: 'src/pages/influencer-settlement/SettleInfoSheet.tsx',
    find: 'space-y-5 px-5 pb-5',
    replace: 'space-y-5 pb-2',
    test: TEST,
    why: '시트는 여백을 주지 않는다 — 안쪽이 스스로 준다.',
  },
]
