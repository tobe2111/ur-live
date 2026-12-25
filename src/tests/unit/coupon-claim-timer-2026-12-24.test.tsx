/**
 * ⏱️ 쿠폰 받기 화면은 떠날 때 타이머를 걷는다 (2026-12-24).
 *   종전엔 0.3초 타이머가 화면보다 오래 살아 단위 시험이 가끔 `window is not defined` 로 깨졌고,
 *   그때마다 main 배포가 멎었다(f69beb5f4). 못 보는 것: 다른 화면의 같은 실수.
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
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
    // 글자가 그려진 직후엔 effect 가 아직일 수 있다(붐비는 기계에서 실제로 -1 이 났다). 걸릴 때까지 기다린다.
    const at = () => set.mock.calls.findIndex((c) => c[1] === 300)
    await waitFor(() => expect(at()).toBeGreaterThanOrEqual(0))
    const i = at()
    view.unmount()
    expect(clear.mock.calls.map((c) => c[0])).toContain(set.mock.results[i].value)
  })
})
