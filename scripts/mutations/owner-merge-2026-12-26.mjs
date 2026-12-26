/** 🧾 사장님 화면 합치기 (2026-12-26) — 가드: src/tests/unit/owner-merge-2026-12-26.test.tsx */
const test = 'src/tests/unit/owner-merge-2026-12-26.test.tsx'
const U = 'src/pages/user-profile/'
export default [
  { name: '🧾 사장님 합치기 — 확인 대기보다 새 주문을 먼저 말한다', file: U + 'seller-section/useNewSales.ts', find: 'if (waiting > 0) return', replace: 'if (waiting > 99999) return', test, why: '손이 필요한 주문이 묻힌다.' },
  { name: '🧾 사장님 합치기 — 주문을 열어도 새 주문 숫자가 안 줄어든다', file: U + 'my-sales/MyOrdersSheet.tsx', find: 'if (loaded) seen()', replace: 'if (loaded) void seen', test, why: '여는 것이 본 것이다.' },
  { name: '🧾 사장님 합치기 — 자리를 못 받아도 다른 매장 주문을 연다', file: U + 'my-sales/MyOrdersSheet.tsx', find: 'if (await enterStoreSeat(o.sellerId)) leaveAfterClose', replace: 'if ((await enterStoreSeat(o.sellerId)) || true) leaveAfterClose', test, why: '지금 매장 주문을 다른 매장 것으로 읽는다.' },
  { name: '🧾 사장님 합치기 — 송금이 안 됐는데 접어 둔다', file: U + 'seller-section/PayoutSheet.tsx', find: "defaultOpen={data.payouts.some((p) => p.status === 'failed')}", replace: 'defaultOpen={false}', test, why: '계좌를 고쳐야 하는 줄 모른다.' },
  { name: '🧾 사장님 합치기 — 남의 가게 소식이 알림함에 뜬다', file: 'src/worker/utils/store-notice-inbox.ts', find: 'SELECT CAST(id AS TEXT) FROM sellers WHERE linked_user_id = ?', replace: 'SELECT CAST(id AS TEXT) FROM sellers WHERE linked_user_id >= ? - 7', test, why: '다른 사장님의 계좌·정산 소식이 샌다.' },
  { name: '🧾 사장님 합치기 — 판매를 알림함과 주문 두 곳에서 말한다', file: 'src/worker/utils/store-notice-inbox.ts', find: "'voucher_sold', 'seller_approved'", replace: "'seller_approved'", test, why: '합친 이유가 없어진다.' },
  { name: '🧾 사장님 합치기 — 가게 소식을 지금 앉은 가게로 연다', file: 'src/lib/open-notif.ts', find: 'if (!(await enterStoreSeat(n.seller_id))) return false', replace: 'await enterStoreSeat(n.seller_id)', test, why: '가게가 둘이면 엉뚱한 가게가 열린다.' },
  { name: '🧾 사장님 합치기 — 정산 안내에 교환권이 돌아온다', file: 'src/pages/seller-settlements/BizRegStatusBanner.tsx', find: "'등록 전에는 딜로 정산돼요. 딜은 유어딜 안에서 쓸 수 있어요'", replace: "'등록 전에는 KT 교환권으로 정산돼요'", test, why: '대표 확정: 딜로 정산한다.' },
]
