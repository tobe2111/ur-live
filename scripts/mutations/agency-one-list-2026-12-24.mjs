/** 🧬 주입 — 에이전시 한 줄 목록(2026-12-24). 가드: src/tests/unit/agency-one-list-2026-12-24.test.tsx */
const T = 'src/tests/unit/agency-one-list-2026-12-24.test.tsx'
const P = 'src/pages/agency-console/'
export default [
  { name: '🧾 한 줄 목록 — 오늘 매출을 못 셌는데 0원이라고 말한다', file: P + 'AgencyStoresPanel.tsx', find: "return known.length === 0 ? '' : ", replace: 'return ', test: 'src/tests/unit/agency-console-plate-2026-10-12.test.tsx', why: '모르는 것을 0 이라고 하면 안 팔린 날로 읽는다.' },
  { name: '🧾 한 줄 목록 — 이용권을 올리고 닫아도 판매 중 개수가 그대로다', file: P + 'AgencyStorePlate.tsx', find: 'setTool(null); onChanged?.() }', replace: 'setTool(null) }', test: T, why: '방금 올린 이용권이 안 올라간 것처럼 보인다.' },
  { name: '🧾 한 줄 목록 — 처음 열 때도 매장이 옆에서 들어온다', file: P + 'AgencyStoresPanel.tsx', find: "const [slide, setSlide] = useState('')", replace: "const [slide, setSlide] = useState('ur-ag-next')", test: T, why: '아무것도 안 바꿨는데 화면이 움직인다.' },
  { name: '🧾 한 줄 목록 — 매장을 거꾸로 바꿔도 같은 쪽에서 들어온다', file: P + 'AgencyStoresPanel.tsx', find: "to > from ? 'ur-ag-next' : 'ur-ag-prev'", replace: "'ur-ag-next'", test: T, why: '움직임이 방향을 말하지 않으면 장식이다.' },
  { name: '🧾 한 줄 목록 — 개수가 안 바뀌어도 숫자가 튄다', file: P + 'AgencyStorePlate.tsx', find: 'active !== firstActive.current', replace: 'true', test: T, why: '열 때마다 방금 바뀐 것처럼 보인다.' },
  { name: '🧾 한 줄 목록 — 내려놓기가 첫 화면으로 돌아온다', file: P + 'AgencyStoresPanel.tsx', find: '{!stacked && <div className="hidden lg:block mt-3">', replace: '{<div className="mt-3">', test: T, why: '되돌리기 어려운 버튼이 매일 쓰는 버튼 옆에 늘 선다.' },
  { name: '🧾 한 줄 목록 — 내 가게 제목이 사라진다', file: 'src/pages/UserProfilePage.tsx', find: `data-testid="agency-store-card"><SectionTitle>{t('userProfile.ownerTitle', { defaultValue: '내 가게' })}</SectionTitle>`, replace: 'data-testid="agency-store-card">', test: T, why: '같은 이름의 이용권 버튼이 둘인데 어느 가게 것인지 알 수 없다.' },
  { name: '🧾 한 줄 목록 — 판매 막대가 환불을 판 장수에서 또 뺀다', file: P + 'AgencySalesFlow.tsx', find: 'sold - used)', replace: 'sold - used - refunded)', test: T, why: '판 장수엔 환불이 이미 빠져 있다(channel-sales). 두 번 빼면 합이 안 맞는다.' },
  { name: '🧾 한 줄 목록 — 기간을 바꾸면 그림이 지워졌다 다시 그려진다', file: P + 'AgencySalesBlock.tsx', find: "    setError('') //", replace: "    setData(null); setError('') //", test: T, why: '화면이 깜빡이고 무엇이 바뀌었는지 안 보인다.' },
]
