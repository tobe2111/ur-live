export default [
  {
    name: "[등록 다음] '다음' 이 등록까지 누른다",
    file: 'src/pages/SellerMealVoucherNewPage.tsx',
    find: '                key="next"\n',
    replace: '                key="submit"\n',
    test: 'src/tests/unit/voucher-wizard-next-2026-12-24.test.tsx',
    why: '수량·유효기간·예약 방식을 보지도 못하고 이용권이 올라간다.',
  },
]
