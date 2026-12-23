/** 🧬 주입: 결제 버튼 한 벌 · 상권 조회 실패 (2026-12-23). */
const T = 'src/tests/unit/pay-cta-2026-12-23.test.ts'
export default [
  { name: '결제버튼: 숙소만 다른 모양으로 돌아간다', file: 'src/pages/checkout/StayCheckout.tsx', find: 'className={`w-full ${PAY_CTA_CLS}`}', replace: 'className="w-full py-4 bg-gray-800 text-white rounded-full"', test: T, why: '화면마다 결제 버튼이 달랐던 상태로 돌아간다.' },
  { name: '결제버튼: 모르는 금액을 0원이라고 한다', file: 'src/shared/pay-cta.ts', find: 'Number.isFinite(n) && n > 0 ?', replace: 'true ?', test: T, why: '"0원 결제하기" · "NaN원 결제하기" 가 뜬다.' },
  { name: '결제버튼: 조회 실패를 0곳으로 답한다', file: 'src/features/marketing/api/area-report-public.routes.ts', find: 'if (!byCategory || !recent) return failed()', replace: '', test: T, why: '자료가 있는데 0곳이 15분 동안 캐시된다(2026-12-23 라이브).' },
  { name: '결제버튼: 번역이 옛말로 덮는다', file: 'public/locales/ko/translation.json', find: '"buyWithAmount": "{{amount}}원 결제하기"', replace: '"buyWithAmount": "{{amount}}원 구매하기"', test: T, why: '번역 값이 코드의 기본 문구를 이겨 화면은 안 바뀐다.' },
]
