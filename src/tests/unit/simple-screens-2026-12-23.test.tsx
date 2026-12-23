/**
 * 🧹 사장님·에이전시 화면을 더 심플하게 (2026-12-23 대표 *"계속 더 개선이 필요해. 심플해야하고"* · *"모션그래픽도 잘 넣어야하고"*)
 *   ① 접은 칸은 값이 살아 있다(접혀 있어도 저장된다) — 그리고 접힌 안에 required 입력이 없다(말없이 저장이 막힌다)
 *   ② 죽은 기능(라이브 전용 특가·상품 유형)이 수정 화면에 되살아나지 않는다. 값은 그대로 보낸다
 *   ③ 상품 목록 — 스위치로 팔기/멈추기, 실패하면 되돌아간다. 삭제는 수정 화면에만
 *   ④ 손님 화면 미리보기 — 받은 숫자만 그린다. 모르는 돈은 안 보인다
 *   ⑤ 에이전시 돈 길 — 돈이 있는 칸만 파랗다
 * 못 보는 것: 실제 모양·움직임의 느낌(그려서 본다).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import Fold from '@/pages/owner-kit/Fold'
import GuestPreview from '@/pages/owner-kit/GuestPreview'
import ProductRow from '@/pages/seller-products/ProductRow'
import AgencyMoneyPath from '@/pages/agency-console/AgencyMoneyPath'
import { categoryLeaf } from '@/pages/seller-store-info/StorePreviewCard'
import { stripComments } from '../helpers/source-text'

const code = (p: string) => stripComments(readFileSync(p, 'utf-8'))
const EDIT = code('src/pages/SellerProductEditPage.tsx')
afterEach(cleanup)

describe('① 접은 칸', () => {
  it('닫혀 있어도 안의 칸은 화면에 남아 있다', () => {
    render(<Fold title="더 설정하기" hint="2개 넣음"><input defaultValue="값" /></Fold>)
    expect(screen.getByDisplayValue('값')).toBeTruthy()
    expect(screen.getByText('2개 넣음')).toBeTruthy()
  })
  it('접힌 안에 빈칸이 될 수 있는 required 입력이 없다', () => {
    for (const f of ['src/pages/seller-product-edit/VoucherFields.tsx', 'src/pages/seller-product-edit/PromoRateField.tsx', 'src/pages/seller-product-edit/ProductShortsField.tsx'])
      expect(code(f), f).not.toMatch(/<(input|textarea|DateInput)[^>]*\srequired/)
  })
})

describe('② 수정 화면', () => {
  it('중단된 라이브 특가와 상품 유형 고르기가 없다', () => {
    expect(EDIT).not.toMatch(/seller\.liveOnly|name="product_type"|name="live_only_price"/)
  })
  it('🔴 안 보이는 값도 저장할 때 그대로 보낸다 — 화면을 줄였다고 값이 지워지면 안 된다', () => {
    for (const k of ['product_type: formData.product_type', 'live_only_price: formData.live_only_price', 'group_buy_target: Number(formData.group_buy_target)', 'group_buy_target: productData.group_buy_target'])
      expect(EDIT, k).toContain(k)
  })
})

describe('③ 상품 목록', () => {
  const p = { id: 1, name: '갈비', price: 24000, stock: 3, image_url: '', is_active: true }
  it('누르면 수정, 스위치는 팔기/멈추기 — 안 바뀌면 제자리로', async () => {
    const onEdit = vi.fn(); const onToggle = vi.fn(async () => false)
    render(<ul><ProductRow product={p} onEdit={onEdit} onToggle={onToggle} /></ul>)
    fireEvent.click(screen.getByText('갈비')); expect(onEdit).toHaveBeenCalledTimes(1)
    const sw = screen.getByRole('switch')
    fireEvent.click(sw); expect(sw.getAttribute('aria-checked')).toBe('false')
    await waitFor(() => expect(sw.getAttribute('aria-checked')).toBe('true'))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
  it('삭제는 수정 화면에 있고, 확인을 거친다', () => {
    expect(EDIT).toContain('<DeleteProductLink ')
    expect(code('src/pages/seller-products/ProductRow.tsx')).not.toMatch(/delete/i)
    expect(code('src/pages/seller-product-edit/DeleteProductLink.tsx')).toMatch(/!\(await confirmDialog\(/)
  })
  it('안 쓰는 묶음 탭이 없다', () => expect(code('src/components/seller/SellerProductTabs.tsx')).not.toContain('/seller/bundles'))
})

describe('④ 손님 화면 미리보기', () => {
  const base = { name: '갈비 2인', price: 24000, originalPrice: 30000, pct: 20 }
  it('받는 돈을 모르면 그 줄이 없다 — 지어내지 않는다', () => {
    const { rerender } = render(<GuestPreview {...base} net={null} />)
    expect(screen.queryByTestId('guest-preview-net')).toBeNull()
    rerender(<GuestPreview {...base} net={22800} />)
    expect(screen.getByTestId('guest-preview-net').textContent).toContain('22,800원')
    expect(screen.getByText('20%')).toBeTruthy()
  })
  it('할인이 없으면 할인율도 지운 가격도 없다', () => {
    render(<GuestPreview {...base} originalPrice={0} pct={0} />)
    expect(screen.getByTestId('guest-preview').textContent).not.toMatch(/%|30,000/)
  })
  it('가게 업종 자리에 코드 이름이 안 나온다', () => {
    expect(categoryLeaf('stay_voucher')).toBe('숙소')
    expect(categoryLeaf('음식점 > 일식')).toBe('일식')
  })
})

describe('⑤ 에이전시 돈 길', () => {
  it('돈이 있는 칸만 파랗다', () => {
    const { container } = render(<AgencyMoneyPath balance={{ pending: 3000, available: 0, requested: 0, paid: 0 }} payDay="매월 10일" sent={0} />)
    expect(container.querySelectorAll('li .bg-brand')).toHaveLength(1)
    expect(container.querySelector('li .bg-brand')!.closest('li')!.textContent).toContain('기다리는 중3,000원')
  })
})

describe('움직임 — 동작 줄이기를 지키고 끝없이 돌지 않는다', () => {
  it.each(['src/pages/owner-kit/Fold.tsx', 'src/pages/owner-kit/GuestPreview.tsx', 'src/pages/owner-kit/Tick.tsx', 'src/pages/agency-console/AgencyMoneyPath.tsx'])('%s', (f) => {
    const css = readFileSync(f, 'utf-8').match(/injectMotionCss\('[\w-]+', `([^`]*)`\)/)?.[1] ?? ''
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).not.toMatch(/infinite/)
    expect(css).not.toMatch(/transition: (width|height)/)
  })
})
