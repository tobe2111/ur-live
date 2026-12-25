/** 2026-12-23 못 불러온 것을 "없다"고 하지 않는다 (대표 "응 모두 고쳐서 배포해줘"). 한 모양으로 말하고, 위쪽 알림은 겹치지 않는다. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ListLoadError } from '@/components/ui/list-load-error'
import { isInlineLoad } from '@/lib/quiet-load-errors'

const R = (p: string) => readFileSync(p, 'utf8')
afterEach(cleanup)

const SCREENS: [file: string, api: string][] = [
  ['MyOrdersPage', '/api/orders'], ['MyCouponsPage', '/api/coupons/my'], ['NotificationsPage', '/api/social/notifications'],
  ['MyReviewsPage', '/api/reviews/my'], ['MyReturnsPage', '/api/returns/my'], ['MyDealHistoryPage', '/api/points/history'],
  ['MyStaysPage', '/api/group-buy/stays/my-bookings'], ['MyFollowsPage', '/api/seller-public/my/follows'], ['MyVouchersPage', '/api/vouchers/my'],
  ['MyGifticonsPage', '/api/vouchers/my'], ['WishlistPage', '/api/wishlists'], ['AddressManagementPage', '/api/shipping-addresses'], ['CartPage', '/api/cart'],
]

it('다시 시도를 누르면 다시 묻는다', () => {
  const retry = vi.fn()
  render(<ListLoadError title="장바구니를 불러오지 못했어요" onRetry={retry} />)
  expect(screen.getByRole('alert').textContent).toContain('장바구니를 불러오지 못했어요')
  fireEvent.click(screen.getByRole('button')); expect(retry).toHaveBeenCalledTimes(1)
})

describe('화면이 스스로 말하고, 위쪽 알림은 안 겹친다', () => {
  it.each(SCREENS)('%s', (f, api) => {
    expect(R(`src/pages/${f}.tsx`)).toMatch(/<ListLoadError [^\n]*onRetry=/)
    expect(isInlineLoad('get', `${api}?page=1`)).toBe(true)
    expect(isInlineLoad(undefined, `https://live.ur-team.com${api}`)).toBe(true)
  })
  it('🔴 저장·취소가 실패하면 알림은 그대로 뜬다', () => {
    for (const m of ['post', 'PUT', 'patch', 'DELETE']) expect(isInlineLoad(m, '/api/cart')).toBe(false)
    expect(isInlineLoad('get', '/api/orders/12')).toBe(false)
    expect(R('src/lib/api.ts')).toContain('!isInlineLoad(error.config?.method, url)')
  })
})

it('🔴 장바구니: 실패를 비어 있다고 하지 않는다', () => {
  expect(R('src/pages/CartPage.tsx')).toMatch(/isError \? <Suspense fallback=\{null\}><ListLoadError [^\n]*<\/Suspense> : <EmptyCart \/>/)
})
it('🔴 모르는 잔액을 0 이라고 하지 않는다', () => {
  expect(R('src/pages/MyDealHistoryPage.tsx')).toContain("balance === undefined ? '-'")
  expect(R('src/pages/VoucherDetailPage.tsx')).toContain('(balanceFetching || balanceFailed) && balance === 0')
})
it('빈 화면마다 다음에 갈 곳이 있다', () => {
  for (const [f, to] of [['MyCouponsPage', '/'], ['MyReviewsPage', '/'], ['MyReturnsPage', '/my-orders']])
    expect(R(`src/pages/${f}.tsx`), f).toMatch(new RegExp(`<ListEmpty [^\\n]*cta=\\{\\{ label: [^\\n]*to: '${to}' \\}\\}`))
})
