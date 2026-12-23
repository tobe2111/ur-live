// @vitest-environment jsdom
/**
 * 🧾 사업자 정보 · 상품 등록 — 꼭 채우는 칸만 (2026-12-23 대표 *"최대한 심플하고 쉽게 … 부연설명을 넣어달라는거 아니야"*)
 *   ① 처음 보이는 칸은 필수뿐, 나머지는 접힌다 · ② 접힌 칸에 required 가 없다(있으면 저장이 말없이 막힌다)
 *   ③ 버튼 이름은 '저장' · ④ 접혀 있어도 값이 바뀌고 저장된다 · ⑤ 안내 문단이 돌아오지 않는다
 * ⚠️ 못 보는 것: 실제 화면의 줄바꿈·겹침 — 그려서 봤다(docs/design/plain-forms-2026-12-23.md).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import BusinessInfoForm from '@/pages/seller-business-info/BusinessInfoForm'
import { readCode } from '../helpers/source-text'

afterEach(cleanup)
const data = { business_number: '', business_name: '', ceo_name: '', business_type: '', business_category: '', postal_code: '', address: '', address_detail: '', mail_order_number: '', phone: '', email: '', onnuri_merchant: false }
const show = (over: Record<string, unknown> = {}) => {
  const fn = { onSubmit: vi.fn((e: React.FormEvent) => e.preventDefault()), onChange: vi.fn(), onAddress: vi.fn(), onEnterEditMode: vi.fn(), onCancelEdit: vi.fn(), onToggleOnnuri: vi.fn() }
  const r = render(<BusinessInfoForm businessInfo={null} formData={data} editMode={false} submitting={false} {...fn} {...over} />)
  return { ...r, fn }
}

describe('사업자 정보', () => {
  it('접힌 넷은 필수가 아니고, 밖에는 필수만 있다', () => {
    const { container } = show()
    const fold = screen.getByTestId('biz-more')
    expect(fold.hasAttribute('open')).toBe(false)
    const inside = [...fold.querySelectorAll('input')]
    expect(inside.map((i) => i.name || i.id)).toEqual(['business_type', 'business_category', 'mail_order_number', 'onnuri_merchant'])
    expect(inside.some((i) => i.required)).toBe(false)
    const outside = [...container.querySelectorAll('input')].filter((i) => !fold.contains(i))
    expect(outside.every((i) => i.required)).toBe(true)
  })
  it('접힌 칸도 값이 살아 있다', () => {
    const { fn } = show()
    fireEvent.click(document.getElementById('onnuri_merchant')!)
    expect(fn.onToggleOnnuri).toHaveBeenCalledWith(true)
  })
  it('주소는 칸 하나 — 누르면 검색, 고르면 상세 주소가 나온다', () => {
    const { unmount } = show()
    expect(document.querySelector('[name=address_detail]')).toBeNull()
    fireEvent.click(screen.getByTestId('biz-address'))
    expect(screen.getByRole('dialog', { name: '주소 검색' })).toBeTruthy()
    unmount()
    show({ formData: { ...data, postal_code: '06000', address: '서울 강남구' } })
    expect(screen.getByTestId('biz-address').textContent).toContain('(06000) 서울 강남구')
    expect(document.querySelector('[name=address_detail]')).toBeTruthy()
  })
  it('확인이 끝난 정보는 잠기고, 수정 신청을 눌러야 열린다', () => {
    const { fn, container } = show({ businessInfo: { is_verified: true } })
    expect([...container.querySelectorAll('input')].every((i) => i.disabled)).toBe(true)
    expect(container.querySelector('button[type=submit]')).toBeNull()
    fireEvent.click(container.querySelector('form > button')!)
    expect(fn.onEnterEditMode).toHaveBeenCalledTimes(1)
  })
  it('버튼은 저장, 안내 문단은 없다', () => {
    const s = readCode('src/pages/seller-business-info/BusinessInfoForm.tsx')
    expect(s).toContain("t('common.save')")
    expect(s).not.toMatch(/infoNotice|editInfo|NumberHint|bg-gray-900/)
  })
})

describe('상품 등록', () => {
  const s = readCode('src/pages/SellerProductNewPage.tsx')
  const folds = s.slice(s.indexOf('<Fold'), s.lastIndexOf('</Fold>'))
  it('옵션 · 상세 설명 · 상품 유형 · 엑셀은 접힌다', () => {
    for (const w of ['<ProductOptionForm', 'name="long_description"', '<DigitalProductSection', '<BulkUploadTools']) expect(folds, w).toContain(w)
    expect(folds).not.toMatch(/\brequired\b/)
    expect(readCode('src/pages/seller-product-new/DigitalProductSection.tsx')).not.toMatch(/\srequired\b/)
  })
  it('칸 아래 설명 글자가 없다', () => {
    expect(s).not.toMatch(/enterInWon|enterInUnits|cameraHint|selectCategoryDesc|common\.notices|longDescHint/)
    expect(readCode('src/components/ProductOptionForm.tsx')).not.toMatch(/tipTitle|typeGroupHint/)
  })
})

describe('정산 계좌 · 서류', () => {
  it('사진 칸은 우리 버튼이다 — 브라우저 기본 버튼(영어로 뜬다)을 드러내지 않는다', async () => {
    const { default: BizRegSection } = await import('@/pages/seller-business-info/BizRegSection')
    const props = { rejectReason: '글자가 흐려요', uploading: false, submitting: false, onFileChange: vi.fn(), onSubmit: vi.fn() }
    const { container, unmount } = render(<BizRegSection imageUrl="" status="none" {...props} />)
    expect(container.querySelector('input[type=file]')!.className).toContain('hidden')
    expect(screen.getByRole('button', { name: '사업자등록증 사진 올리기' })).toBeTruthy()
    expect(screen.queryByText('제출하기')).toBeNull()
    unmount()
    render(<BizRegSection imageUrl="/a.webp" status="rejected" {...props} />)
    expect(screen.getByText('글자가 흐려요')).toBeTruthy()
    fireEvent.click(screen.getByText('제출하기'))
    expect(props.onSubmit).toHaveBeenCalledTimes(1)
  })
  it('확인이 끝난 등록증은 바꾸지 못한다', async () => {
    const { default: BizRegSection } = await import('@/pages/seller-business-info/BizRegSection')
    render(<BizRegSection imageUrl="/a.webp" status="verified" rejectReason="" uploading={false} submitting={false} onFileChange={vi.fn()} onSubmit={vi.fn()} />)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText('제출하기')).toBeNull()
  })
})
