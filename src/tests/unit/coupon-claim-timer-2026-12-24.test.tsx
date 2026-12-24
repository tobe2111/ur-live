/**
 * ⏱️ 쿠폰 받기 화면은 떠날 때 타이머를 걷는다 (2026-12-24).
 *   종전엔 0.3초 타이머가 화면보다 오래 살아 단위 시험이 가끔 `window is not defined` 로 깨졌고,
 *   그때마다 main 배포가 멎었다(f69beb5f4). 못 보는 것: 다른 화면의 같은 실수.
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: { success: true, data: { name: '감사 쿠폰', type: 'fixed', value: 3000 } } }) } }))
vi.mock('@/utils/auth', () => ({ hasConsumerSession: () => true }))
import CouponClaimPage from '@/pages/CouponClaimPage'

afterEach(() => vi.restoreAllMocks())

describe('쿠폰 받기 타이머', () => {
  it('화면을 떠나면 0.3초 타이머가 남지 않는다', async () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never
    const set = vi.spyOn(globalThis, 'setTimeout')
    const clear = vi.spyOn(globalThis, 'clearTimeout')
    const view = render(<HelmetProvider><MemoryRouter initialEntries={['/coupon/AAA']}><Routes><Route path="/coupon/:code" element={<CouponClaimPage />} /></Routes></MemoryRouter></HelmetProvider>)
    await screen.findByText('감사 쿠폰')
    const i = set.mock.calls.findIndex((c) => c[1] === 300)
    expect(i).toBeGreaterThanOrEqual(0)
    view.unmount()
    expect(clear.mock.calls.map((c) => c[0])).toContain(set.mock.results[i].value)
  })
})
