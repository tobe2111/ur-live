const T = 'src/tests/unit/pay-fail-2026-12-23.test.tsx'
export default [
  { name: '결제실패: 장바구니가 다시 말이 없다', file: 'src/pages/CartPage.tsx', find: '<PayFailNotice {...payFailed} className="mb-3" />', replace: '', test: T, why: '결제가 안 된 손님이 아무 이유도 못 듣는다.' },
  { name: '결제실패: 영어 문장이 그대로 나온다', file: 'src/shared/pay-fail.ts', find: "/[가-힣]/.test(msg) ? msg : '결제가 되지 않았어요.'", replace: "msg || '결제가 되지 않았어요.'", test: T, why: '손님에게 코드나 영어 오류가 보인다.' },
  { name: '결제실패: 이미 결제된 주문에 다시 내라고 한다', file: 'src/shared/pay-fail.ts', find: "['이미 결제된 주문이에요.', '마이에서 구매 내역을 확인해 주세요.']", replace: "['이미 결제된 주문이에요.', LATER]", test: T, why: '같은 것을 두 번 낸다.' },
  { name: '장바구니셈: 깎인 값에서 또 깎는다', file: 'src/components/cart/CartSummary.tsx', find: 'fmt(subtotal + savedAmount)', replace: 'fmt(subtotal)', test: T, why: '상품금액에서 할인을 빼도 결제예정금액이 안 나온다.' },
]
