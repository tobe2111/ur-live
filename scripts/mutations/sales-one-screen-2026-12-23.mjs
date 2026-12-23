/** 🧬 주입 — 매출 한 화면(2026-12-23). 가드: src/tests/unit/sales-one-screen-2026-12-23.test.tsx */
const TEST = 'src/tests/unit/sales-one-screen-2026-12-23.test.tsx'
const API = 'src/features/seller/api/seller-sales-month.ts'
const UI = 'src/pages/user-profile/my-sales/'
export default [
  { name: '📅 [매출] 하루를 UTC 로 묶는다(오전 판매가 전날로)', file: API, find: "`SELECT DATE(o.created_at, '+9 hours') AS date", replace: '`SELECT DATE(o.created_at) AS date', test: TEST, why: '오전 9시 전 매출이 전날 칸에 찍힌다.' },
  { name: '📅 [매출] 결제 안 끝난 주문도 매출로 센다', file: API, find: 'AND o.status IN ${PAID_ORDER_SQL}`', replace: "AND o.status != ''`", test: TEST, why: '결제 대기·환불이 매출로 보인다(종전 차트가 그랬다).' },
  { name: '📅 [매출] 지난달 한 달 전부와 견준다', file: 'src/shared/sales-month.ts', find: 'return { from: prev.from, to: to < prev.to ? to : prev.to, partial: true }', replace: 'return { ...prev, partial: true }', test: TEST, why: '달 초마다 "지난달보다 적어요" 라고 겁을 준다.' },
  { name: '📅 [매출] 누가 팔았나가 고른 달을 안 본다', file: 'src/features/agency-console/api/channel-sales.ts', find: 'const until = range ? range.to : null', replace: 'const until = null', test: TEST, why: '지난달을 봐도 이번 달 판매까지 섞인다.' },
  { name: '📅 [매출] 매장이 하나인데 [모든 매장] 탭이 선다', file: UI + 'SalesReport.tsx', find: "stores.length > 1 || stores.some((s) => s.source === 'grant')", replace: 'stores.length > 0', test: TEST, why: '견줄 것이 없는 탭 — 누르면 같은 숫자가 한 번 더 나온다.' },
  { name: '📅 [매출] 한 번도 안 팔았는데 0원 달력을 그린다', file: UI + 'SalesReport.tsx', find: 'const fresh = d.customers.total === 0', replace: 'const fresh = false', test: TEST, why: '새 사장님이 첫 화면에서 0원만 보고 할 일을 모른다.' },
  { name: '📅 [매출] 탭이 늦게 끼어 읽던 줄이 밀린다', file: UI + 'SalesReport.tsx', find: 'if (!d || storesQ.isPending || (whoQ.isPending && !whoQ.isError)) return', replace: 'if (!d) return', test: TEST, why: '매장 탭과 누가 팔았나가 늦게 와서 달력이 아래로 밀린다.' },
  { name: '📅 [매출] 같은 금액인 날이 둘인데 하나를 가장 많이 판 날이라 한다', file: UI + 'SalesCalendar.tsx', find: "days.length > 1 && single && sel.date === best?.date", replace: 'sel.date !== best?.date', test: TEST, why: '틀린 말이 숫자 옆에 붙는다.' },
  { name: '📅 [매출] 매장의 매출을 내 실적처럼 쓴다', file: UI + 'StoresSales.tsx', find: '매장의 매출이에요. 내가', replace: '내가 만든 매출이에요. 내가', test: 'src/tests/unit/store-operator-scope.test.ts', why: '누가 운영해서 난 매출인지는 추적하지 않는다 — 거짓말이 된다.' },
]
