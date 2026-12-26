/**
 * 👉 막힌 길 없애기 + 겹치는 도구 합치기 (2026-12-23 대표 *"둘 다 이어서 진행해줘"*).
 *   못 보는 것: 버튼이 데려간 화면이 실제로 열리는지. 그건 점검 계정으로 눌러 본다.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { existsSync } from 'node:fs'
import { readCode } from '../helpers/source-text'
import NextStep from '@/pages/owner-kit/NextStep'
import MobileOrderList from '@/pages/seller-orders/MobileOrderList'
import { matchesTool } from '@/pages/user-profile/seller-section/all-tools-groups'

afterEach(() => cleanup())

describe('빈 화면에 다음 할 일이 있다', () => {
  it('할 일을 주면 버튼이 하나, 안 주면 버튼이 없다', () => {
    const go = vi.fn()
    const { rerender } = render(<NextStep title="아직 주문이 없어요" action={{ label: '내 이용권 보기', onClick: go }} />)
    fireEvent.click(screen.getByRole('button', { name: '내 이용권 보기' }))
    expect(go).toHaveBeenCalledTimes(1)
    rerender(<NextStep title="환불 요청이 없어요" />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('주문이 하나도 없으면 이용권 화면으로 간다', () => {
    render(<MemoryRouter initialEntries={['/seller/orders']}><Routes>
      <Route path="/seller/orders" element={<MobileOrderList orders={[]} onSelect={() => {}} />} />
      <Route path="/seller/group-buy" element={<p>이용권 화면</p>} />
    </Routes></MemoryRouter>)
    fireEvent.click(screen.getByTestId('next-step').querySelector('button')!)
    expect(screen.getByText('이용권 화면')).toBeTruthy()
  })

  it.each([
    ['src/pages/SellerAppointmentsPage.tsx', "navigate('/seller/group-buy')"],
    ['src/pages/SellerPromoSpendPage.tsx', "navigate('/seller/influencer-deals')"],
    ['src/pages/SellerInfluencersPage.tsx', "navigate('/seller/influencer-deals')"],
    ['src/pages/SellerFollowersPage.tsx', 'copyStoreLink()'],
    // 🩸 마이 안의 주문은 대시보드 화면과 **다른 파일**이다(이용권은 2026-12-24 한 벌로 합쳤다) — 처음엔 대시보드 쪽만 고쳐 사장님 화면이 그대로였다.
    ['src/pages/user-profile/my-sales/VoucherManager.tsx', "setSeg('off')"],
    ['src/pages/user-profile/my-sales/MyOrdersSheet.tsx', 'onClick: onVouchers'],
    ['src/pages/user-profile/SellerSection.tsx', "onVouchers={(from) => { setPageFrom(from); setTool('myVouchers') }}"],
  ])('%s', (file, next) => {
    const s = readCode(file)
    if (!file.endsWith('SellerSection.tsx')) expect(s).toContain('<NextStep')
    expect(s).toContain(next)
  })

  it('바꾸는 화면이 없는 일을 시키지 않는다', () => {
    expect(readCode('src/pages/SellerInfluencersPage.tsx')).not.toContain('등록 유형')
  })
})

describe('같은 일은 한 곳에서', () => {
  it('쓸 수 없던 화면 셋이 없다', () => {
    for (const n of ['Coupons', 'PromoCodes', 'Bundles']) expect(existsSync(`src/pages/Seller${n}Page.tsx`)).toBe(false)
  })
  it('이용권만 파는 가게에는 상품 목록을 따로 보여 주지 않는다 — 몰 여부를 알기 전에는 옮기지 않는다', () => {
    expect(readCode('src/pages/SellerProductsPage.tsx')).toMatch(/productsQ\.isSuccess && mallKnown && !hasMall && myOnline\.length === 0 && myVouchers\.length > 0\) return <Navigate to="\/seller\/group-buy" replace/)
  })
  it.each([['할인', '/seller/group-buy'], ['쿠폰', '/seller/group-buy'], ['상품', '/seller/group-buy'], ['계좌', '/seller/settlements'], ['qr', '/seller/scan'], ['휴무', '/seller/bookings']])('"%s" 로 찾으면 %s 가 나온다', (word, path) => {
    expect(matchesTool(path, '', word)).toBe(true)
  })
  it('소개비 화면에서 내역·찾기·막기로 바로 간다', () => {
    const s = readCode('src/pages/SellerInfluencerDealsPage.tsx')
    for (const p of ['promo-spend', 'marketing']) expect(s).toContain(`['/seller/${p}',`)
    expect(s).toContain("onFind={() => navigate('/seller/influencers')}")
  })
})
