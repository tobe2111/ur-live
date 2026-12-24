const use = 'src/tests/unit/voucher-use-sheet-2026-12-24.test.tsx'
const enter = 'src/tests/unit/long-form-enter-2026-12-24.test.tsx'
const sheet = 'src/tests/unit/product-sheet-2026-12-24.test.tsx'
export default [
  {
    name: "[사용 화면] 취소해도 뒤 화면에 '사용 완료' 도장이 남는다",
    file: 'src/components/voucher/VoucherRedeemModal.tsx',
    find: '      onCancelled?.()\n',
    replace: '      onRedeemed?.()\n',
    test: use,
    why: '취소가 됐는데 손님은 이용권을 잃은 줄 안다.',
  },
  {
    name: '[사용 화면] 확인코드 칸을 한 번 헛눌러야 보여 준다',
    file: 'src/pages/my-vouchers/QRModal.tsx',
    find: "          needStoreCode={redemptionMode === 'store_code'}\n",
    replace: '',
    test: use,
    why: '계산대 앞에서 눌렀는데 아무 일도 안 일어난 것처럼 보인다.',
  },
  {
    name: '[사용 화면] 직원만 찍는 매장에도 누를 버튼을 준다',
    file: 'src/pages/my-vouchers/QRModal.tsx',
    find: ") : redemptionMode === 'scan_only' ? (",
    replace: ') : redemptionMode === null ? (',
    test: use,
    why: '눌러도 안 되는 버튼이라 손님이 매장에서 막힌다.',
  },
  {
    name: "[긴 폼 Enter] 이용권 등록에서 키보드 '완료'가 등록이 된다",
    file: 'src/pages/SellerMealVoucherNewPage.tsx',
    find: ' onKeyDown={noEnterSubmit}',
    replace: '',
    test: enter,
    why: '수량을 적다가 이용권이 올라간다.',
  },
  {
    name: '[긴 폼 Enter] 막는 장치가 아무것도 안 막는다',
    file: 'src/lib/no-enter-submit.ts',
    find: '  e.preventDefault()\n',
    replace: '',
    test: enter,
    why: '긴 폼 일곱 곳이 한꺼번에 되돌아간다.',
  },
  {
    name: '[엑셀 올리기] 양식의 머리글을 못 읽는다',
    file: 'src/lib/product-sheet.ts',
    find: "h.replace(/[\\s*\\uFEFF]/g, '')",
    replace: "h.replace(/[\\s\\uFEFF]/g, '')",
    test: sheet,
    why: '우리가 준 양식대로 적어도 한 줄도 등록되지 않는다.',
  },
  {
    name: '[엑셀 올리기] 옵션 줄이 상품으로 갈린다',
    file: 'src/lib/product-sheet.ts',
    find: '    if (same && option) { same.options.push(option); return }\n',
    replace: '',
    test: sheet,
    why: '색상 두 개를 적으면 같은 상품이 두 개 생긴다.',
  },
]
