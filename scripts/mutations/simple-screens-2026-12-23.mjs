/** 🧹 심플한 사장님·에이전시 화면 (2026-12-23) — 주입 매니페스트. */
const TEST = 'src/tests/unit/simple-screens-2026-12-23.test.tsx'
const EDIT = 'src/pages/SellerProductEditPage.tsx'

export default [
  {
    name: '🕳️ 화면에서 뺀 값을 저장할 때도 뺀다 (기존 상품의 유형이 조용히 바뀐다)',
    file: EDIT,
    find: '        product_type: formData.product_type,\n',
    replace: '',
    test: TEST,
    why: '칸을 숨기는 것과 값을 지우는 것은 다르다. 저장 본문에서 빠지면 서버 기본값으로 덮일 수 있다.',
  },
  {
    name: '🕳️ 스위치가 실패해도 켜진 척한다',
    file: 'src/pages/seller-products/ProductRow.tsx',
    find: '    if (!(await onToggle())) setOn(was)',
    replace: '    await onToggle()',
    test: TEST,
    why: '사장님은 팔고 있다고 믿는데 손님에게는 안 보인다.',
  },
  {
    name: '🕳️ 모르는 받는 돈을 0원으로 그린다',
    file: 'src/pages/owner-kit/GuestPreview.tsx',
    find: '      {net != null && price > 0 && (',
    replace: '      {price > 0 && (',
    test: TEST,
    why: '수수료를 못 받아 온 것과 0원을 받는 것은 다르다.',
  },
  {
    name: '🕳️ 삭제가 확인 없이 나간다',
    file: 'src/pages/seller-product-edit/DeleteProductLink.tsx',
    find: "    if (busy || !(await confirmDialog({ message: t('seller.confirmDeleteProduct'), danger: true }))) return",
    replace: '    if (busy) return',
    test: TEST,
    why: '되돌릴 수 없는 일이다.',
  },
  {
    name: '🕳️ 에이전시 돈 길이 돈이 없는 칸도 파랗게 칠한다',
    file: 'src/pages/agency-console/AgencyMoneyPath.tsx',
    find: 'const on = s.on ?? Number(s.amount) > 0',
    replace: 'const on = true',
    test: TEST,
    why: '없는 돈이 있는 것처럼 보인다.',
  },
]
