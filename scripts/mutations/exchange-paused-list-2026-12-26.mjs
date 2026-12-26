/** 🧬 주입: 못 사는 교환권은 목록에서 품절이라 말한다 (2026-12-26) · 가드: src/tests/unit/exchange-paused-list-2026-12-26.test.tsx */
const T = 'src/tests/unit/exchange-paused-list-2026-12-26.test.tsx'
const WHY = '하나도 못 사는 목록이 값만 보여 손님이 상세 버튼까지 가서야 품절인 줄 안다.'
export default [
  { name: 'ktlist: 목록 API 가 표시를 안 붙인다', file: 'src/features/products/api/products.routes.ts',
    find: '? await markKtPaused(DB, result.data) : result.data', replace: '? result.data : result.data', test: T, why: WHY },
  { name: 'ktlist: 잔액과 무관하게 전부 품절', file: 'src/features/group-buy/api/kt-balance-gate.ts',
    find: '(costs.get(Number(r.id)) ?? 0) > balance ?', replace: '(costs.get(Number(r.id)) ?? 0) >= 0 ?', test: T, why: '살 수 있는 교환권까지 품절로 보여 안 팔린다.' },
  { name: 'ktlist: 서버 첫 화면만 표시가 빠진다', file: 'src/worker/utils/vouchers-first-screen.ts',
    find: "(p.kt_paused ? `<p class=\"${T.paused}\">", replace: "(false ? `<p class=\"${T.paused}\">", test: T, why: '첫 화면과 앱 화면이 달라 화면이 바뀐다.' },
  { name: 'ktlist: 앱 타일이 표시를 무시한다', file: 'src/pages/vouchers/shared.tsx',
    find: '{p.kt_paused ? <p className={T.paused}>', replace: '{false ? <p className={T.paused}>', test: T, why: WHY },
  { name: 'ktlist: 상세가 멈췄는데 수량 칸을 그린다', file: 'src/pages/VoucherDetailPage.tsx',
    find: '{loggedIn && !paused && (', replace: '{loggedIn && (', test: T, why: '살 수 없는 상품에 "딜 부족" 을 빨갛게 적어 딜을 모으면 되는 줄 안다.' },
  { name: 'ktlist: 운영 메일이 말하지 않는다', file: 'src/worker/cron/ops-daily-digest.ts',
    find: 'if (line) lines.push(line)', replace: 'void line', test: T, why: '충전이 빈 채 며칠이 지나도 대표가 모른다.' },
]
