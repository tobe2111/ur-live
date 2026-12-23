/** 🧹 사장님 화면 3차 (2026-12-24 대표 "남은 것 모두 고쳐주고, 계속 개선해줘") */
const TEST = 'src/tests/unit/owner-screens-3-2026-12-24.test.tsx'
export default [
  {
    name: '[소개비 내역] 유어딜이 낸 영입 보상까지 가게가 낸 돈으로 센다',
    file: 'src/features/seller/api/seller-promo-spend.routes.ts',
    find: ` AND COALESCE(a.source, '') != 'store_intro'`,
    replace: '',
    test: TEST,
    why: '사장님이 안 낸 돈을 냈다고 보여 준다.',
  },
  {
    name: '[소개비 내역] 환불로 취소된 소개비를 합계에 넣는다',
    file: 'src/features/seller/api/seller-promo-spend.routes.ts',
    find: `WHERE s.state != 'canceled' GROUP BY`,
    replace: `WHERE 1 = 1 GROUP BY`,
    test: TEST,
    why: '안 나간 돈이 합계에 남는다.',
  },
  {
    name: '[소개 받기] 못 바꿨는데 스위치는 바뀐 채로 둔다',
    file: 'src/pages/SellerMarketingPage.tsx',
    find: '      setOn(!next)\n',
    replace: '',
    test: TEST,
    why: '껐다고 보이는데 소개비는 계속 나간다.',
  },
  {
    name: '[단골 손님] 이번 주 숫자를 단골이 생긴 날 일곱 개로 센다',
    file: 'src/pages/SellerFollowersPage.tsx',
    find: 'd.day >= from ?',
    replace: 'd.day >= from || true ?',
    test: TEST,
    why: '몇 달 전에 온 단골을 이번 주라고 말한다.',
  },
  {
    name: '[예약 관리] 지난 예약을 다가오는 예약에 섞는다',
    file: 'src/pages/SellerAppointmentsPage.tsx',
    find: 'sorted.filter((x) => key(x) > nowKey)',
    replace: 'sorted',
    test: TEST,
    why: '지난 손님이 맨 앞에 와 다음 손님이 안 보인다.',
  },
  {
    name: '[첫 누름] 입력 중 버튼을 누르면 화면이 밀려 빗나간다',
    file: 'src/pages/StoreClaimPage.tsx',
    find: ' onMouseDown={keepFocusOnTap}',
    replace: '',
    test: 'src/tests/unit/first-tap-while-typing-2026-12-24.test.tsx',
    why: '가게 이름을 적고 주소 칸이나 진행을 누르면 첫 번째는 아무 일도 안 일어난다.',
  },
]
