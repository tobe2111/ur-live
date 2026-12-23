export default [
  {
    name: '[결제 배송지] 저장한 곳이 없는데 빈 목록부터 보여 준다',
    file: 'src/pages/checkout/CheckoutAddressSection.tsx',
    find: '(noneSaved ? setShowNewAddressForm(true) : setShowAddressModal(true))',
    replace: 'setShowAddressModal(true)',
    test: 'src/tests/unit/checkout-address-one-tap-2026-12-24.test.tsx',
    why: '처음 사는 손님이 결제 앞에서 네 걸음을 걷는다.',
  },
]
