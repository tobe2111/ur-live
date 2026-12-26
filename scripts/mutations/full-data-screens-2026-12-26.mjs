/** 거래가 가득 찬 화면에서 찾은 표시 오류(2026-12-26) — 되돌리면 빨간불이 떠야 한다. */
const test = 'src/tests/unit/full-data-screens-2026-12-26.test.tsx'
export default [
  { name: '🎟️ 다 쓴·취소한 주문에 다시 "사용하세요" 가 붙는다', file: 'src/components/mypage/OrdersTab.tsx', find: "{(pass === 'usable' || pass === 'stay') && (", replace: '{pass && (', test, why: '이미 환불받은 손님에게 쓰라고 말한다.' },
  { name: '🏨 숙소 주문에 막다른 취소 버튼이 돌아온다', file: 'src/components/mypage/OrdersTab.tsx', find: "canCancelOrderNow(order, kind === 'product') && (pass === null || pass === 'usable')", replace: "canCancelOrderNow(order, kind === 'product')", test, why: '서버가 STAY_CANCEL 로 거절한다 — 이유까지 고르고 실패한다.' },
  { name: '🎟️ 이용권 상세가 다시 배송 상태를 말한다', file: 'src/pages/my-orders/OrderDetailModal.tsx', find: 'const pass = isProduct ? null : passStateOf(order)', replace: 'const pass = null as ReturnType<typeof passStateOf> | null', test, why: '이용권에 배송완료·상품준비중은 없다.' },
  { name: '🎟️ 기간이 지난 미사용을 남은 장으로 센다', file: 'src/worker/repositories/order-passes.ts', find: " AND (expires_at IS NULL OR expires_at = '' OR datetime(expires_at) >= datetime('now'))", replace: '', test, why: '못 쓰는 이용권을 쓰라고 안내한다.' },
  { name: '🏪 사장님 주문 상세가 이용권을 다시 준비중으로 부른다', file: 'src/pages/seller-orders/statusHelpers.tsx', find: 'const pass = order ? passStageText(order) : null', replace: 'const pass = null as string | null', test, why: '목록은 사용 전인데 열면 준비중이다.' },
  { name: '🏦 매장 입금 행(store_owner)을 다시 못 본다', file: 'src/features/ledger/api/ledger.routes.ts', find: 'const payees = [...new Set(accounts.flatMap(paidPayeeAliases))]', replace: 'const payees = accounts', test, why: '돈을 받아도 통장으로 받은 돈이 0원이다.' },
  { name: '🏦 받을 돈에서 나간 돈을 안 뺀다', file: 'src/features/ledger/api/ledger.routes.ts', find: 'Number(summary?.total_credit ?? 0) - Number(summary?.total_debit ?? 0)', replace: 'Number(summary?.total_credit ?? 0)', test, why: '정산 화면보다 큰 금액을 약속한다.' },
  { name: '🔔 단골 알림 스위치 손잡이가 칸 밖으로 나간다', file: 'src/pages/MyFollowsPage.tsx', find: 'absolute left-0 top-0.5 w-5 h-5', replace: 'absolute top-0.5 w-5 h-5', test, why: '버튼 안 절대 위치는 기준이 없으면 가운데에서 시작한다.' },
  { name: '🎟️ 사장님 주문 상세가 환불된 이용권을 영어로 말한다', file: 'src/pages/seller-orders/VoucherCodes.tsx', find: "if (v.status === 'refunded') return", replace: "if (v.status === 'never') return", test, why: 'refunded 가 화면에 그대로 나온다.' },
  { name: '➖ 사장님 주문 상세에 검은 구분선이 돌아온다', file: 'src/pages/seller-orders/OrderDetailModal.tsx', find: '            {/* Amount Info */}\n            <div className="border-b border-rule pb-5', replace: '            {/* Amount Info */}\n            <div className="border-b pb-5', test, why: '색을 안 정한 테두리는 글자색(검정)으로 그려진다.' },
  { name: '💸 오늘 매출이 다시 결제 직후 주문만 센다', file: 'src/worker/utils/kakao-bot-commands.ts', find: 'AND status IN ${PAID_ORDER_SQL} AND DATE(', replace: "AND status IN ('PAID','DONE') AND DATE(", test, why: '주문을 확인하는 순간 오늘 매출에서 사라진다.' },
]
