/**
 * 🎟️ 쿠폰 받기 화면 (2026-12-24 "계속 개선해줘") — 갈 곳이 한 번에 하나, 설명은 사실과 같게
 * 종전: 같은 뜻의 버튼 둘("쇼핑하러 가기"·"상품 둘러보기 →"), 이미 받은 사람은 홈으로만 보냈다,
 *       받기 화면은 "자동 적용" 쿠폰함은 "선택하여 적용" 이라고 서로 다르게 말했다(결제 화면은 자동으로 넣는다).
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))
vi.mock('@/utils/auth', () => ({ hasConsumerSession: () => true }))
import CouponClaimPage from '@/pages/CouponClaimPage'
import { readCode } from '../helpers/source-text'
import ko from '../../../public/locales/ko/translation.json'

const show = () => render(<HelmetProvider><MemoryRouter initialEntries={['/coupon/AAA']}><Routes>
  <Route path="/coupon/:code" element={<CouponClaimPage />} />
  <Route path="*" element={<p>다른 화면</p>} />
</Routes></MemoryRouter></HelmetProvider>)

beforeEach(() => { get.mockReset(); HTMLCanvasElement.prototype.getContext = (() => null) as never })

describe('쿠폰 받기', () => {
  it('받으면 갈 곳은 쿠폰함 하나 — 쿠폰을 못 쓰는 교환권 목록으로 보내지 않는다', async () => {
    get.mockResolvedValue({ data: { success: true, data: { name: '감사 쿠폰', type: 'fixed', value: 3000 } } })
    show()
    await screen.findByText('감사 쿠폰')
    expect(document.body.textContent).toContain('3,000원')
    const names = screen.getAllByRole('button').filter((b) => b.tagName === 'BUTTON').map((b) => b.textContent || '')
    expect(names.length).toBe(1)
    expect(names[0]).toMatch(/쿠폰함|myCoupons\.title/)
    expect(readCode('src/pages/CouponClaimPage.tsx')).not.toContain("navigate('/browse')")
  })
  it('이미 받은 쿠폰이면 쿠폰함으로 보낸다', async () => {
    get.mockResolvedValue({ data: { success: false, already_claimed: true } })
    show()
    const b = await waitFor(() => { const x = screen.getAllByRole('button'); expect(x.length).toBe(1); return x[0] })
    expect(b.textContent).toMatch(/쿠폰함|myCoupons\.title/)
    fireEvent.click(b)
    await screen.findByText('다른 화면')
  })
  it('쿠폰이 어떻게 쓰이는지 한 가지로만 말한다', () => {
    const k = ko as unknown as Record<string, Record<string, string>>
    expect(k.couponClaim.footerNote).toContain('자동으로 적용')
    expect(JSON.stringify(k.myCoupons)).not.toContain('선택하여 적용')
  })
})
