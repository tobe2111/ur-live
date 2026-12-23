/** 🧬 주입: 교환권 카드 구매 조건 (2026-12-23). */
const T = 'src/tests/unit/exchange-voucher-card-2026-12-23.test.ts', F = 'src/features/group-buy/api/exchange-card.ts'
export default [
  { name: '교환권카드: 손해 나는 상품도 판다', file: F, find: "s.exchange_voucher_card_enabled === 'true' && marginOf(p, s) >= 0)) return closed", replace: "s.exchange_voucher_card_enabled === 'true')) return closed", test: T, why: '팔 때마다 카드 수수료만큼 손해' },
  { name: '교환권카드: KT 잔액을 안 본다', file: F, find: '* o.qty ? null : later', replace: '* o.qty ? null : null', test: T, why: '돈만 받고 쿠폰을 못 보낸다' },
  { name: '교환권카드: 하루 한도가 없다', file: F, find: 'Number(day?.n ?? 0) + amount', replace: 'amount', test: T, why: '훔친 카드로 쿠폰을 무한정 산다' },
  { name: '교환권카드: 새로고침한 손님이 실패 화면을 본다', file: F, find: 'if (o.paymentKey && await', replace: 'if (false && await', test: T, why: '돈을 낸 손님에게 실패라고 말한다' },
  { name: '교환권카드: 결제 뒤 쿠폰을 안 보낸다', file: 'src/features/group-buy/api/group-buy.routes.ts', find: "if (Number(product.deal_only) === 1) await sendKtAfterPurchase(", replace: "if (false) await sendKtAfterPurchase(", test: T, why: '최대 1시간 뒤에야 쿠폰이 간다' },
  { name: '교환권카드: 환불된 주문에 쿠폰을 다시 보낸다', file: 'src/worker/cron/kt-alpha-voucher-retry.ts', find: "(ro.status IN ('REFUNDED', 'CANCELLED') OR COALESCE(ro.refunded_amount, 0) > 0)", replace: '0', test: T, why: '공짜 쿠폰' },
]
