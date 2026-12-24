/** 🧬 주입 — 구매 깔때기 숫자 (2026-12-24) */
const T = 'src/tests/unit/funnel-real-products-2026-12-24.test.ts'
export default [
  { name: 'funnel-real: 예시 상품 조회도 센다', file: 'src/worker/utils/funnel-silence.ts',
    find: 'WHERE seller_id IS NOT NULL AND is_active = 1', replace: 'WHERE 1 = 1', test: T,
    why: '살 수 없는 상품 조회로 매일 "계측 끊김" 거짓 경고가 나간다.' },
  { name: 'funnel-real: 첫 구매 누름을 안 센다', file: 'src/pages/group-buy/DealBottomBar.tsx',
    find: "if (open) trackFunnel('buy_clicked', { p: productId })", replace: 'void open', test: T,
    why: '구매 창만 열고 그만둔 손님이 안 보인다.' },
]
