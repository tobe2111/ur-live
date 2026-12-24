/**
 * 🧩 같은 일은 같은 모양으로 (2026-12-24 대표 *"더욱 헷갈리지 않게끔 UI, UX, 디자인이 완성적이야?"*)
 *   이용권 관리가 두 벌, 리뷰와 문의가 두 벌, 손님 QR 찍는 화면 이름이 두 개였다.
 *   ⚠️ 못 하는 것: 보기 좋은지. 그건 실제 화면을 찍어서 봤다(인계 문서).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { existsSync } from 'node:fs'
import { readCode } from '../helpers/source-text'
import { TOOL_ICONS } from '@/pages/user-profile/seller-section/tool-icons'
import { handleOf } from '@/pages/agency-console/AgencyDealsSection'
import ReplyRow from '@/pages/owner-kit/ReplyRow'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/api', () => ({ default: { get, post: vi.fn(), put: vi.fn(), delete: vi.fn(), interceptors: { response: { use: vi.fn(() => 1), eject: vi.fn() } } } }))

describe('이용권 관리는 한 벌', () => {
  it('두 껍데기가 같은 몸통을 그리고, 옛 줄은 없다', () => {
    expect(readCode('src/pages/SellerGroupBuyPage.tsx')).toContain('<VoucherManager pickedId={pickedId}')
    expect(readCode('src/pages/user-profile/my-sales/MyVouchersSheet.tsx')).toContain('<VoucherManager pickedId={pickedId}')
    expect(existsSync('src/pages/seller-group-buy/VoucherRow.tsx')).toBe(false)
  })
  it('한쪽에만 있던 기능이 전부 자세히 화면에 있다', () => {
    const s = readCode('src/pages/user-profile/my-sales/VoucherManager.tsx')
    for (const k of ['예약 시간', '예약 현황', '<CallBookingToggle', '<BrandWideToggle', '같은 내용으로 재발행', '다른 지점에 복사', '다녀온 사람들의 영상·블로그', '알림톡으로 보내기', '새 링크로 바꿔 보내기', '이용권 삭제']) expect(s, k).toContain(k)
  })
})

describe('이용권 관리 — 그려서 본다', () => {
  beforeEach(() => {
    localStorage.setItem('seller_token', 'x.e30.x')
    get.mockImplementation((url: string) => Promise.resolve({ data: url.startsWith('/api/seller/products') && !url.includes('/', '/api/seller/products'.length)
      ? { success: true, data: [{ id: 7, name: '점심 정식', price: 8000, original_price: 10000, category: 'meal_voucher', is_active: 1, status: 'ACTIVE', group_buy_current: 3, restaurant_phone: '01000000000' }] }
      : { success: true, data: [] } }))
  })
  it('줄을 누르면 그 이용권을 골랐다고 알린다 — 글 대신 화살표가 말한다', async () => {
    const { default: VoucherManager } = await import('@/pages/user-profile/my-sales/VoucherManager')
    const onPick = vi.fn()
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><VoucherManager pickedId={null} onPick={onPick} onOpen={() => {}} onNew={() => {}} /></QueryClientProvider>)
    fireEvent.click(await screen.findByText('점심 정식'))
    expect(onPick).toHaveBeenCalledWith(7)
    expect(screen.queryByText(/누르면 고칠 수/)).toBeNull()
  })
})

describe('고치고 돌아오면', () => {
  it('묵은 목록을 그대로 두지 않고 다시 읽는다', async () => {
    localStorage.setItem('seller_token', 'x.e30.x')
    let price = 8000
    get.mockImplementation((url: string) => Promise.resolve({ data: { success: true, data: url === '/api/seller/products' ? [{ id: 7, name: '점심 정식', price, category: 'meal_voucher', is_active: 1, status: 'ACTIVE' }] : [] } }))
    const { default: VoucherManager } = await import('@/pages/user-profile/my-sales/VoucherManager')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const ui = () => <QueryClientProvider client={qc}><VoucherManager pickedId={null} onPick={() => {}} onOpen={() => {}} onNew={() => {}} /></QueryClientProvider>
    const first = render(ui())
    await screen.findByText('8,000원')
    first.unmount()
    price = 9000
    render(ui())
    expect(await screen.findByText('9,000원')).toBeTruthy()
  })
  it('마이에서는 보던 이용권으로 돌아온다', async () => {
    localStorage.setItem('seller_token', 'x.e30.x')
    get.mockImplementation((url: string) => Promise.resolve({ data: { success: true, data: url === '/api/seller/products' ? [{ id: 7, name: '점심 정식', price: 8000, category: 'meal_voucher', is_active: 1, status: 'ACTIVE' }] : [] } }))
    const { default: MyVouchersSheet } = await import('@/pages/user-profile/my-sales/MyVouchersSheet')
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const onOpenPage = vi.fn()
    const ui = () => <QueryClientProvider client={qc}><MyVouchersSheet onClose={() => {}} onOpenPage={onOpenPage} onNew={() => {}} /></QueryClientProvider>
    const first = render(ui())
    fireEvent.click(await screen.findByText('점심 정식'))
    fireEvent.click(await screen.findByText('예약 시간'))
    expect(onOpenPage).toHaveBeenCalledWith('/seller/products/7/booking-slots', '예약 시간')
    first.unmount()
    const second = render(ui())
    expect(await screen.findByTestId('my-voucher-detail')).toBeTruthy()
    second.unmount()
    render(ui())
    expect(await screen.findByTestId('my-vouchers-list')).toBeTruthy()
  })
})

describe('리뷰와 문의는 같은 줄', () => {
  it('두 화면이 같은 부품을 쓴다', () => {
    for (const f of ['src/pages/SellerReviewsPage.tsx', 'src/pages/SellerProductQuestionsPage.tsx']) expect(readCode(f), f).toContain('<ReplyRow key={r.id}')
  })
  const row = (onSave: (t: string) => Promise<string | null>, answer: string | null = null) =>
    <ReplyRow title="점심 정식" meta="김*수" body="맛있어요" answer={answer} placeholder="손님에게 답하기" onSave={onSave} />
  it('적기 전에는 버튼이 없고, 적으면 저장된다', async () => {
    const save = vi.fn().mockResolvedValue(null)
    const { rerender } = render(row(save))
    expect(screen.queryByText('답 남기기')).toBeNull()
    fireEvent.change(screen.getByLabelText('손님에게 답하기'), { target: { value: ' 고맙습니다 ' } })
    fireEvent.click(screen.getByText('답 남기기'))
    await waitFor(() => expect(save).toHaveBeenCalledWith('고맙습니다'))
    rerender(row(save, '고맙습니다'))
    expect(screen.getByText('답 고치기')).toBeTruthy()
  })
  it('저장이 안 되면 적은 글을 지우지 않고 이유를 보인다', async () => {
    render(row(() => Promise.resolve('잠시 뒤 다시 시도해 주세요')))
    fireEvent.change(screen.getByLabelText('손님에게 답하기'), { target: { value: '고맙습니다' } })
    fireEvent.click(screen.getByText('답 남기기'))
    expect((await screen.findByRole('alert')).textContent).toBe('잠시 뒤 다시 시도해 주세요')
    expect((screen.getByLabelText('손님에게 답하기') as HTMLTextAreaElement).value).toBe('고맙습니다')
  })
  it('불러오지 못한 것을 "없음"으로 말하지 않는다', () => {
    expect(readCode('src/pages/SellerReviewsPage.tsx')).toMatch(/isError \? \(\s*<NextStep title="리뷰를 불러오지 못했어요"/)
  })
})

describe('이름 하나 · 그림 하나', () => {
  it('손님 QR 찍는 화면은 어디서나 사용처리', () => {
    for (const f of ['src/pages/StoreScanPage.tsx', 'src/pages/UserProfilePage.tsx']) {
      expect(readCode(f), f).not.toContain('매장 계산대')
      expect(readCode(f), f).toContain('사용처리')
    }
  })
  it('도구 그림은 서로 다르다', () => {
    const icons = Object.values(TOOL_ICONS)
    expect(icons.length).toBeGreaterThan(12)
    expect(new Set(icons).size).toBe(icons.length)
  })
  it('사장님 화면의 돈은 전부 원', () => {
    for (const f of ['src/pages/SellerReturnsPage.tsx', 'src/pages/SellerProxyProductsPage.tsx', 'src/pages/SellerStaysBookingsPage.tsx', 'src/pages/SellerVoucherOrdersPage.tsx', 'src/pages/seller-orders/MobileOrderList.tsx', 'src/pages/seller-settlements/SettlementsTable.tsx', 'src/pages/seller-product-edit/confirm-price-change.ts', 'src/pages/my-stays/cancel-quote.ts']) {
      expect(readCode(f), f).not.toMatch(/₩|formatWon/)
    }
  })
})

describe('에이전시 — 받은 주소를 그대로 붙인다', () => {
  it.each([['https://urdeal.kr/u/busan_eats?ref=1', 'busan_eats'], ['urdeal.kr/u/mimi/', 'mimi'], ['@mimi', 'mimi'], ['  mimi ', 'mimi'], ['', '']])('%s', (typed, want) => {
    expect(handleOf(typed)).toBe(want)
  })
  it('서버에는 아이디만 보낸다', () => {
    expect(readCode('src/pages/agency-console/AgencyDealsSection.tsx')).toContain('handle: handleOf(handle), pct')
  })
})

describe('쓸 일이 없는 칸은 안 보인다', () => {
  it('배송비는 택배로 보내는 가게에만', () => {
    expect(readCode('src/pages/SellerProfileEditPage.tsx')).toContain('{profileQ.data && ships && (')
  })
  it('빈 유어샵의 버튼은 이용권 등록으로', () => {
    expect(readCode('src/pages/SellerPublicPage.tsx')).toMatch(/onClick=\{\(\) => navigate\('\/seller\/meal-voucher\/new'\)\} className="ur-btn ur-btn-md ur-btn-primary/)
  })
})

describe('유어딜 안에 쓰는 글은 리뷰, 밖(카카오맵·블로그)에 쓰는 글은 후기', () => {
  it.each(['src/pages/my-stays/StayReviewSheet.tsx', 'src/pages/stay-detail/stay-tabs.ts', 'src/pages/MyStaysPage.tsx', 'src/pages/my-orders/OrderDetailModal.tsx', 'src/shared/deal-earn-hint.ts', 'src/worker/cron/seller-daily-report.ts', 'src/worker/cron/stay-no-show.ts'])('%s', (f) => {
    expect(readCode(f)).toContain('리뷰')
    expect(readCode(f)).not.toContain('후기')
  })
  it('준비 중인 SNS 에는 못 누르는 버튼을 세우지 않는다', () => {
    expect(readCode('src/components/seeding/SnsLinkList.tsx')).toMatch(/available\[p\] && \(\s*<button/)
  })
})
