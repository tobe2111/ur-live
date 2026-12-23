const T = 'src/tests/unit/no-dead-end-one-place-2026-12-23.test.tsx'
export default [
  {
    name: '[막힌 길] 주문이 없을 때 갈 곳이 없다',
    file: 'src/pages/seller-orders/MobileOrderList.tsx',
    find: "onClick: () => navigate('/seller/group-buy') }} />",
    replace: 'onClick: () => {} }} />',
    test: T,
    why: '버튼이 있어도 아무 일이 없으면 막힌 화면이 그대로다.',
  },
  {
    name: '[막힌 길] 다음 할 일 버튼이 안 그려진다',
    file: 'src/pages/owner-kit/NextStep.tsx',
    find: '      {action && (',
    replace: '      {false && action && (',
    test: T,
    why: '이 부품 하나가 여섯 화면의 다음 길이다.',
  },
  {
    name: '[한 곳에서] 몰을 가진 가게까지 상품 화면에서 내보낸다',
    file: 'src/pages/SellerProductsPage.tsx',
    find: 'mallKnown && !hasMall && ',
    replace: '',
    test: T,
    why: '공구 몰을 운영하는 가게는 첫 상품을 올릴 화면을 잃는다.',
  },
  {
    name: "[한 곳에서] '할인' 을 치면 찾는 도구가 없다",
    file: 'src/pages/user-profile/seller-section/all-tools-groups.ts',
    find: "'/seller/group-buy': '할인 쿠폰 ",
    replace: "'/seller/group-buy': '",
    test: T,
    why: '쿠폰·할인 코드 화면을 뺐으므로 할인을 정하는 자리는 이용권뿐이다 — 찾는 말로 닿아야 한다.',
  },
]
