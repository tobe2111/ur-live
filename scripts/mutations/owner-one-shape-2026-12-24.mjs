/** 🧩 같은 일은 같은 모양으로 — 되돌려-검증 주입 (2026-12-24). */
const test = 'src/tests/unit/owner-one-shape-2026-12-24.test.tsx'
export default [
  {
    name: '🧩 숙소에서만 리뷰를 후기라고 부른다', file: 'src/pages/stay-detail/stay-tabs.ts',
    find: "label: '리뷰'", replace: "label: '후기'", test,
    why: '같은 것을 화면마다 다르게 부르면 사장님이 리뷰 관리에서 숙소 후기를 못 찾는다.',
  },
  {
    name: '🧩 준비 중인 틱톡에 연동 버튼이 다시 선다', file: 'src/components/seeding/SnsLinkList.tsx',
    find: ') : available[p] && (', replace: ') : (', test,
    why: '누를 수 없는 버튼은 고장으로 읽힌다.',
  },
  {
    name: '🧩 고치고 돌아와도 묵은 목록을 그대로 보인다', file: 'src/pages/user-profile/my-sales/VoucherManager.tsx',
    find: 'if (stale.current) void vouchersQ.refetch()', replace: 'if (false) void vouchersQ.refetch()', test,
    why: '가격을 고쳤는데 옛 가격이 1분간 보이면 저장이 안 된 줄 알고 다시 고친다.',
  },
  {
    name: '🧩 예약 시간을 보고 오면 목록으로 튕긴다', file: 'src/pages/user-profile/my-sales/MyVouchersSheet.tsx',
    find: 'useState<number | null>(comeBack)', replace: 'useState<number | null>(null)', test,
    why: '뒤로가기 한 번에 두 단계를 나가면 보던 이용권을 다시 찾아야 한다.',
  },
  {
    name: '🧩 자세히 화면에서 전화 예약 스위치가 빠진다 (다시 한쪽에만 있는 기능)', file: 'src/pages/user-profile/my-sales/VoucherManager.tsx',
    find: '          {!isStay && <CallBookingToggle productId={v.id} />}', replace: '          {null}', test,
    why: '마이에서 열면 전화 예약·예약 시간이 없던 것이 이번에 합친 이유다.',
  },
  {
    name: '🧩 줄을 눌러도 이용권이 안 열린다', file: 'src/pages/user-profile/my-sales/VoucherManager.tsx',
    find: 'onClick={() => onPick(v.id)}', replace: 'onClick={() => undefined}', test,
    why: '고치기·재발행·삭제가 전부 그 안에 있다. 안 열리면 할 수 있는 일이 없다.',
  },
  {
    name: '🧩 답 저장이 실패해도 말하지 않는다', file: 'src/pages/owner-kit/ReplyRow.tsx',
    find: 'if (why) { setError(why); return }', replace: 'if (why) { return }', test,
    why: '사장님은 답했다고 믿고 손님은 답을 못 받는다.',
  },
  {
    name: '🧩 붙여 넣은 유어샵 주소를 통째로 보낸다', file: 'src/pages/agency-console/AgencyDealsSection.tsx',
    find: 'handle: handleOf(handle), pct', replace: 'handle, pct', test,
    why: '서버는 아이디로만 찾는다. 주소를 붙이면 "없는 사람" 이라고 나온다.',
  },
  {
    name: '🧩 이용권만 파는 가게에도 배송비 칸이 뜬다', file: 'src/pages/SellerProfileEditPage.tsx',
    find: '{profileQ.data && ships && (', replace: '{profileQ.data && (', test,
    why: '고를 일이 없는 칸은 "이것도 해야 하나" 라는 고민만 준다.',
  },
  {
    name: '🧩 손님 QR 찍는 화면 이름이 다시 둘이 된다', file: 'src/pages/StoreScanPage.tsx',
    find: 'dark:text-white">사용처리</h1>', replace: 'dark:text-white">매장 계산대</h1>', test,
    why: '누른 버튼과 열린 화면의 이름이 다르면 잘못 들어온 줄 안다.',
  },
]
