/** 2026-12-23 결제가 안 됐을 때의 안내 (대표 "응 모두 고쳐서 배포해줘"). 이유 → 할 일 → 닫을 때까지 남는다. 막다른 화면에는 나갈 문이 있다. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { payFail } from '@/shared/pay-fail'
import PayFailNotice, { usePayFail } from '@/components/payments/PayFailNotice'
import { CartSummary } from '@/components/cart/CartSummary'
import PaymentFailPage from '@/pages/PaymentFailPage'

const R = (p: string) => readFileSync(p, 'utf8')
function Bar() { const s = usePayFail(); return <PayFailNotice {...s} /> }
// 테스트 setup 이 window.location 을 모형으로 바꿔 둔다. 직접 채운다.
const at0 = (search: string) => Object.assign(window.location, { search, pathname: '/cart', hash: '', href: `http://localhost:5173/cart${search}` })
afterEach(() => { cleanup(); vi.restoreAllMocks(); at0('') })

describe('문장', () => {
  it('🔴 영어 코드는 어떤 경우에도 보이지 않는다', () => {
    for (const c of ['REJECT_CARD_COMPANY', 'SOMETHING_NEW', 'constructor', '', null]) {
      const f = payFail(c, 'Unauthorized key')
      expect(`${f.reason}${f.next}`).not.toMatch(/[A-Za-z_]/)
    }
  })
  it('모르는 코드면 토스의 한국어 문장을 쓴다', () => { expect(payFail('NEW', '카드 잔액이 모자랍니다').reason).toBe('카드 잔액이 모자랍니다') })
  it('이미 처리된 주문이면 다시 내라고 하지 않는다', () => {
    for (const c of ['ALREADY_APPROVED_PAYMENT', 'DUPLICATED_ORDER_ID']) expect(payFail(c).next).toMatch(/구매 내역/)
  })
})

describe('알림 줄', () => {
  it('이유를 알리고 주소를 치우고, 닫을 때까지 남는다', async () => {
    at0('?mall=a&fail=1&code=REJECT_CARD_COMPANY&message=x&orderId=1')
    const rs = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
    render(<Bar />)
    expect((await screen.findByRole('alert')).textContent).toContain('카드사에서 결제를 거절했어요.')
    expect(rs.mock.calls.at(-1)?.[2]).toBe('/cart?mall=a')
    fireEvent.click(screen.getByLabelText('안내 닫기'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('평소에는 아무것도 안 그린다', () => { render(<Bar />); expect(screen.queryByRole('alert')).toBeNull() })
  it('🔴 장바구니·이용권(폰·PC)·교환권 모두 결제 버튼 앞에 둔다', () => {
    const N = '<PayFailNotice {...payFailed}'
    expect(R('src/pages/CartPage.tsx').split(N).length).toBe(3)
    expect(R('src/pages/GroupBuyDetailPage.tsx').split(N).length).toBe(3)
    expect(R('src/pages/group-buy/DealBottomBar.tsx')).toContain('<BuyBarFrame>\n        {notice}')
    expect(R('src/pages/VoucherDetailPage.tsx')).toContain(N)
    expect(R('src/pages/vouchers/exchange-card-pay.ts')).toContain('?fail=1`')
  })
})

describe('결제 실패 화면', () => {
  const at = (q: string) => render(<HelmetProvider><MemoryRouter initialEntries={[`/payment/fail${q}`]}><PaymentFailPage /></MemoryRouter></HelmetProvider>)
  it('취소: 같은 말을 두 번 하지 않고 문의는 눌린다', () => {
    at('?code=PAY_PROCESS_CANCELED')
    expect(document.body.textContent!.match(/결제를 취소했어요/g)).toHaveLength(1)
    expect(screen.getByText('카카오톡으로 문의하기').getAttribute('href')).toMatch(/pf\.kakao\.com/)
    expect(screen.getByText('다시 결제하기').getAttribute('href')).toBe('/checkout')
  })
  it('거절: 이유와 할 일', () => {
    at('?code=REJECT_CARD_COMPANY')
    expect(document.body.textContent).toContain('카드사에서 결제를 거절했어요.다른 카드로 결제해 보세요.')
  })
})

it('🔴 막다른 화면 네 곳에 나갈 문이 있다', () => {
  expect(R('src/pages/ShippingDealsPage.tsx')).toContain("cta={{ label: '이용권 둘러보기', to: '/' }}") // 2026-12-25 공용 빈 화면
  for (const f of ['CampaignApplyPage', 'DistrictCouponPage', 'GiftClaimPage'])
    expect(R(`src/pages/${f}.tsx`), f).toMatch(/<Link to="\/" [^>]*>이용권 둘러보기<\/Link>/)
})

it('🔴 장바구니 셈이 맞는다: 상품금액 − 할인 = 결제예정금액', () => {
  render(<CartSummary totalItems={1} subtotal={7500} shippingFee={0} total={7500} savedAmount={7000} noShipping />)
  const t = document.body.textContent!
  expect(t).toContain('14,500원'); expect(t).toContain('−7,000원'); expect(t).toContain('결제예정금액7,500원')
})
