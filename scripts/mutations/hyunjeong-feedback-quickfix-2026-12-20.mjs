/**
 * 🧾 현정 피드백 바로 고칠 6건 (2026-12-20) — 주입 매니페스트.
 * 가드: src/tests/unit/hyunjeong-feedback-quickfix-2026-12-20.test.ts
 */
const TEST = 'src/tests/unit/hyunjeong-feedback-quickfix-2026-12-20.test.ts'

export default [
  {
    name: '[현정 6건] 달력 막기 버튼이 아무것도 안 막는다',
    file: 'src/pages/seller-product-edit/StayCalendarTab.tsx',
    find: 'selected.forEach((ds) => updateDay(ds, { is_blocked: true }))',
    replace: 'selected.forEach(() => null)',
    test: TEST,
    why: '폰에서 날짜를 막을 방법이 다시 없어진다(이중 예약 위험).',
  },
  {
    name: '[현정 6건] 객실을 바꿔도 고른 날짜가 남는다',
    file: 'src/pages/seller-product-edit/StayCalendarTab.tsx',
    find: 'setActiveRoomId(r.id); setEdits({}); setSelected([])',
    replace: 'setActiveRoomId(r.id); setEdits({})',
    test: TEST,
    why: '앞 객실에서 고른 날짜가 다른 객실에 그대로 적용된다.',
  },
  {
    name: '[현정 6건] 이용권에도 색상·사이즈 옵션이 다시 뜬다',
    file: 'src/pages/SellerProductEditPage.tsx',
    find: '{(!isVoucherCategory(formData.category) || productOptions.length > 0) && <div',
    replace: '{true && <div',
    test: TEST,
    why: '숙소 사장님이 쇼핑 옵션을 숙소 설정으로 오해한다.',
  },
  {
    name: '[현정 6건] 숙소 이용 방법이 다시 프런트를 전제한다',
    file: 'src/pages/stay-detail/stay-howto.ts',
    find: "t: '숙소에 보여주기'",
    replace: "t: '프런트에 보여주기'",
    test: TEST,
    why: '무인 펜션 손님이 보여줄 곳을 찾지 못한다.',
  },
  {
    name: '[현정 6건] 에이전시 좌석이 업체 정보를 다시 부른다',
    file: 'src/pages/SellerStoreInfoPage.tsx',
    find: 'useStoreInfo(agencySeat ? null : sellerId)',
    replace: 'useStoreInfo(sellerId)',
    test: TEST,
    why: '에이전시가 고장 문구("불러오지 못했습니다")를 다시 본다.',
  },
  {
    name: '[현정 6건] 에이전시 주문 차단을 실패로 센다',
    file: 'src/pages/user-profile/seller-section/useSellerWork.ts',
    find: 'if (isAgencyScope(oRes)) { setAgencyScoped(true); setOrders([]); setFailed(false)',
    replace: 'if (false) { setAgencyScoped(true); setOrders([]); setFailed(false)',
    test: TEST,
    why: '의도된 차단이 "목록을 불러오지 못했습니다" 로 다시 보인다.',
  },
]
