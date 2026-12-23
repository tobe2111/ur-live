/** 🧾 사업자 정보 · 상품 등록 단순화 (2026-12-23) — 시험이 실제로 실패할 수 있는지 */
const TEST = 'src/tests/unit/plain-forms-2026-12-23.test.tsx'
const F = 'src/pages/seller-business-info/BusinessInfoForm.tsx'
export default [
  {
    name: '[단순한 입력] 접힌 칸이 필수가 된다',
    file: F,
    find: "t('seller.businessTypePlaceholder'))}",
    replace: "t('seller.businessTypePlaceholder'), { required: true })}",
    test: TEST,
    why: '접힌 채 비어 있으면 브라우저가 저장을 말없이 막는다. 사장님은 버튼이 고장 난 줄 안다.',
  },
  {
    name: '[단순한 입력] 주소 칸을 눌러도 검색이 안 뜬다',
    file: 'src/components/address/AddressField.tsx',
    find: 'onClick={() => setOpen(true)}',
    replace: 'onClick={undefined}',
    test: TEST,
    why: '주소를 넣을 방법이 사라진다.',
  },
  {
    name: '[단순한 입력] 확인 끝난 정보가 잠기지 않는다',
    file: F,
    find: 'const locked = !!businessInfo?.is_verified && !editMode',
    replace: 'const locked = false',
    test: TEST,
    why: '확인이 끝난 정보를 그냥 고치면 확인이 풀리고 정산이 멈춘다.',
  },
]
