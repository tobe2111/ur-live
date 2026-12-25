// @vitest-environment jsdom
/**
 * 📄 엑셀로 상품 올리기 — 우리가 주는 양식대로 적으면 등록된다 (2026-12-24)
 *   종전엔 양식은 '판매가격*', 읽는 쪽은 '가격' 이라 한 줄도 등록되지 않았고 옵션 줄은 상품이 둘로 갈릴 모양이었다.
 */
import { readOptions } from '@/features/bulk-upload/api/bulk-upload.routes'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { readProductSheet } from '@/lib/product-sheet'
import { ADMIN_EXAMPLE, ADMIN_HEADERS, SELLER_EXAMPLE, SELLER_HEADERS, buildCsv } from '@/utils/product-template'

const post = vi.fn()
vi.mock('@/lib/api', () => ({ default: { post: (...a: unknown[]) => post(...a) } }))
import BulkUploadModal from '@/components/BulkUploadModal'

/** 양식의 머리글 순서대로 한 줄을 만든다 — 값은 머리글 이름으로 준다. */
const row = (v: Record<string, string>) => SELLER_HEADERS.map((h) => v[h.replace('*', '')] ?? '')
const sheet = buildCsv(SELLER_HEADERS, [
  SELLER_EXAMPLE,
  row({ 상품명: '컵, 대', 판매가격: '12,000원', 재고수량: '10', 카테고리: '식품', 옵션타입: '색상', 옵션값: '흰색', 옵션재고: '4' }),
  row({ 상품명: '컵, 대', 판매가격: '12000', 재고수량: '10', 카테고리: '식품', 옵션타입: '색상', 옵션값: '검정', 옵션추가금액: '500', 옵션재고: '6' }),
  row({ 상품명: '접시', 판매가격: '가격미정', 재고수량: '1' }),
  row({ 상품명: '그릇', 판매가격: '5000', 재고수량: '3', 카테고리: '전자기기' }),
])

describe('양식 읽기', () => {
  it('🔴 양식의 머리글로 읽고, 예시 줄은 건너뛰고, 같은 상품의 옵션은 하나로 묶는다', () => {
    const { products, errors } = readProductSheet(sheet)
    expect(products.map((p) => [p.name, p.price, p.stock, p.category, p.options.length])).toEqual([['컵, 대', 12000, 10, 'food', 2], ['그릇', 5000, 3, 'electronics', 0]])
    expect(products[0].options[1]).toEqual({ option_type: '색상', option_value: '검정', price_adjustment: 500, stock: 6 })
    expect(errors).toEqual([{ line: 5, name: '접시', code: 'noPrice' }])
  })

  it('어드민 양식의 예시도 예시로 읽히고, 이름만 바꾸면 상품이 된다', () => {
    expect(readProductSheet(buildCsv(ADMIN_HEADERS, [ADMIN_EXAMPLE])).products).toEqual([])
    const [p] = readProductSheet(buildCsv(ADMIN_HEADERS, [['세트', ...ADMIN_EXAMPLE.slice(1)]])).products
    expect([p.name, p.price, p.original_price, p.category]).toEqual(['세트', 45000, 59000, 'beauty'])
  })
})

describe('올리는 창', () => {
  const pick = async (tokenKey: 'seller_token' | 'admin_token') => {
    render(<BulkUploadModal open onClose={() => {}} tokenKey={tokenKey} />)
    const f = new File([sheet], 'a.csv'); f.arrayBuffer = async () => new TextEncoder().encode(sheet).buffer as ArrayBuffer
    fireEvent.change(screen.getByTestId('bulk-file'), { target: { files: [f] } })
    return screen.findByRole('button', { name: '2개 등록하기' })
  }
  beforeEach(() => { post.mockReset() })

  it('🔴 사장님: 고르기만 하면 저장 0 · 누르면 상품 2번 + 옵션 1번 · 두 번 눌러도 한 번', async () => {
    post.mockResolvedValue({ data: { success: true, data: { id: 7 } } })
    const btn = await pick('seller_token')
    expect(post).not.toHaveBeenCalled()
    fireEvent.click(btn); fireEvent.click(btn)
    await screen.findByText('2개 등록했어요')
    expect(post.mock.calls.map((c) => c[0])).toEqual(['/api/seller/products', '/api/seller/products/7/options', '/api/seller/products'])
  })

  it('🔴 어드민: 옵션마다 적은 재고·추가금액이 서버까지 간다(종전엔 이름만 가서 전부 품절)', async () => {
    post.mockResolvedValue({ data: { success: true, data: { results: [] } } })
    fireEvent.click(await pick('admin_token'))
    await waitFor(() => expect(post).toHaveBeenCalled())
    const sent = (post.mock.calls[0][1] as { products: Array<{ options: unknown[] }> }).products
    const opts = readOptions(sent.find((p) => p.options.length)!.options)!
    expect(opts.length).toBeGreaterThan(0)
    expect(opts.every((o) => o.stock > 0), JSON.stringify(opts)).toBe(true)
  })
  it('옵션 읽기 — 이상한 값은 0, 이름 없는 줄은 버리고, 배열이 아니면 옛 칸으로', () => {
    expect(readOptions([{ option_type: '색상', option_value: '검정', price_adjustment: -500, stock: '7' }, { option_type: '색상' }, null, { option_type: 'a', option_value: 'b', stock: -3, price_adjustment: 'x' }]))
      .toEqual([{ type: '색상', value: '검정', price: -500, stock: 7 }, { type: 'a', value: 'b', price: 0, stock: 0 }])
    expect(readOptions('검정,하양')).toBeNull()
  })

  it('🔴 어드민: 서버가 준 성공·실패를 그대로 말한다', async () => {
    post.mockResolvedValue({ data: { success: true, data: { results: [{ status: 'success', name: '컵, 대' }, { status: 'error', name: '그릇', error: '저장하지 못했어요' }] } } })
    fireEvent.click(await pick('admin_token'))
    await screen.findByText('1개 등록했어요')
    await waitFor(() => expect(screen.getByText('그릇: 저장하지 못했어요')).toBeTruthy())
  })
})
