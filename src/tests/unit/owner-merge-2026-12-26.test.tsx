/**
 * 🧾 사장님 화면 합치기 (2026-12-26 대표 *"합칠 수 있는건 최대한 합쳐줘. 페이지랑 버튼 수가 많은게 중요한 건 절대 아니야"*)
 *   판매 알림 → 주문 · 오늘 매출 + 정산 → 매출과 정산 · 그 밖의 가게 소식 → 손님 알림과 같은 알림함.
 * 못 보는 것: 실제 모양과 움직임(그려서 · 라이브에서 본다), 송금.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor, renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { existsSync } from 'node:fs'
import { d1, openLiveSchema, insert } from '../helpers/live-d1'
import { readCode } from '../helpers/source-text'

const get = vi.fn(); const post = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), interceptors: { response: { use: vi.fn(() => 0), eject: vi.fn() } } } }))
const seat = vi.fn(); const leave = vi.fn(); const toastError = vi.fn()
vi.mock('@/utils/enter-store', () => ({ enterStoreSeat: (...a: unknown[]) => seat(...a) }))
vi.mock('@/pages/user-profile/seller-section/sheet-history', async (o) => ({ ...(await o<Record<string, unknown>>()), leaveAfterClose: (...a: unknown[]) => leave(...a) }))
vi.mock('@/hooks/useToast', () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }))
vi.mock('@/pages/user-profile/my-sales/SalesReport', () => ({ default: ({ after }: { after?: React.ReactNode }) => <div data-testid="report">매출{after}</div> }))

import { useNewSales, ordersHint } from '@/pages/user-profile/seller-section/useNewSales'
import MyOrdersSheet from '@/pages/user-profile/my-sales/MyOrdersSheet'
import PayoutSheet from '@/pages/user-profile/seller-section/PayoutSheet'
import { openNotif } from '@/lib/open-notif'
import { listStoreNotices, countUnreadStoreNotices, readStoreNotices } from '@/worker/utils/store-notice-inbox'

const Q = (n: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{n}</QueryClientProvider>)
beforeEach(() => { localStorage.clear(); for (const f of [get, post, seat, leave, toastError]) f.mockReset(); post.mockResolvedValue({ data: { success: true } }) })
afterEach(cleanup)

describe('주문 줄', () => {
  it('손이 필요한 것이 먼저다 — 확인 대기, 새 주문, 다른 매장', () => {
    const o = [{ sellerId: 2, name: '연남', n: 3 }]
    expect(ordersHint(2, { mine: 5, others: o })).toBe('확인 대기 2건')
    expect(ordersHint(0, { mine: 5, others: o })).toBe('새 주문 5')
    expect(ordersHint(0, { mine: 0, others: o })).toBe('다른 매장 3')
    expect(ordersHint(0, { mine: 0, others: [] })).toBeUndefined()
  })
  it('안 본 판매를 매장별로 가르고, 본 것은 그 매장 것만 보낸다', async () => {
    get.mockResolvedValue({ data: { data: { items: [{ sellerId: 1, storeName: '홍대' }, { sellerId: 2, storeName: '연남' }, { sellerId: 2, storeName: '연남' }] } } })
    const { result } = renderHook(() => useNewSales(1))
    await waitFor(() => expect(result.current.mine).toBe(1))
    expect(result.current.others).toEqual([{ sellerId: 2, name: '연남', n: 2 }])
    await act(async () => { result.current.seen() })
    expect(post).toHaveBeenCalledWith('/api/seller/my-stores/notifications/read', { sales_of: 1 })
    expect(result.current.mine).toBe(0); expect(result.current.others).toHaveLength(1)
  })
})

describe('주문 화면', () => {
  const order = (n: number, at: string) => ({ id: String(n), order_number: `N${n}`, user_name: '손님', total_amount: 1000 * n, status: 'DONE', payment_status: 'approved', shipping_name: '', shipping_phone: '', shipping_address: '', courier: null, tracking_number: null, created_at: at, updated_at: '', order_kind: 'voucher', items: [{ product_name: `이용권${n}`, quantity: 1 }] })
  beforeEach(() => { get.mockResolvedValue({ data: { success: true, data: [order(1, '2026-12-20 01:00:00'), order(2, '2026-12-26 01:00:00')] } }) })
  it('새 주문에만 점이 붙고, 본 뒤에도 닫을 때까지 남는다. 여는 것이 본 것이다', async () => {
    const seen = vi.fn(); const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const p = (mine: number) => <QueryClientProvider client={qc}><MyOrdersSheet onClose={() => {}} onVouchers={() => {}} sales={{ mine, others: [], seen }} /></QueryClientProvider>
    const r = render(p(1))
    await waitFor(() => expect(screen.getAllByLabelText('새 주문')).toHaveLength(1))
    expect(seen).toHaveBeenCalled()
    r.rerender(p(0))
    expect(screen.getAllByLabelText('새 주문')).toHaveLength(1)
  })
  it('이미 쓴 새 주문도 숨지 않는다 — 새 주문이 있으면 전체부터', async () => {
    get.mockResolvedValue({ data: { success: true, data: [order(1, '2026-12-20 01:00:00'), { ...order(2, '2026-12-26 01:00:00'), vouchers: [{ status: 'used' }] }] } })
    Q(<MyOrdersSheet onClose={() => {}} onVouchers={() => {}} sales={{ mine: 2, others: [], seen: () => {} }} />)
    await waitFor(() => expect(screen.getAllByLabelText('새 주문')).toHaveLength(2))
  })
  it('다른 매장 줄은 그 매장 자리에 앉은 뒤 연다. 못 앉으면 말하고 그대로 둔다', async () => {
    Q(<MyOrdersSheet onClose={() => {}} onVouchers={() => {}} sales={{ mine: 0, others: [{ sellerId: 2, name: '연남', n: 3 }], seen: () => {} }} />)
    seat.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    fireEvent.click(await screen.findByText('연남'))
    await waitFor(() => expect(toastError).toHaveBeenCalled()); expect(leave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('연남'))
    await waitFor(() => expect(leave).toHaveBeenCalledWith('/seller/orders')); expect(seat).toHaveBeenCalledWith(2)
  })
})

describe('매출과 정산', () => {
  const page = (payouts: unknown[]) => {
    localStorage.setItem('seller_token', `h.${btoa(JSON.stringify({ seller_id: 1, exp: 4102444800 }))}.s`)
    get.mockImplementation(async (u: string) => u.includes('payouts') ? { data: { success: true, data: { payable: 0, scheduled_total: 0, sent_total: 0, payouts } } } : { data: { success: true, data: { bank_account: '1' } } })
    return Q(<PayoutSheet sellerId={1} onClose={() => {}} onNew={() => {}} onStores={() => {}} onFixBank={() => {}} />)
  }
  const row = (status: string) => ({ id: 1, amount: 5000, period_start: null, period_end: null, status, sent_at: null })
  it('한 화면에 들어올 돈 · 매출 · 가끔 보는 것이 그 순서로 선다', async () => {
    page([row('sent')])
    const t = (await screen.findByTestId('report')).closest('[data-testid="my-analytics-sheet"]')!.parentElement!.textContent!
    expect(t.indexOf('들어올 돈')).toBeGreaterThan(-1)
    expect(t.indexOf('들어올 돈')).toBeLessThan(t.indexOf('매출')); expect(t.indexOf('매출')).toBeLessThan(t.indexOf('입금 규칙'))
    expect((screen.getByTestId('payout-history') as HTMLDetailsElement).open).toBe(false)
  })
  it('송금이 안 된 줄이 있으면 입금 내역이 펼쳐져 있다', async () => {
    page([row('failed')])
    expect((await screen.findByTestId('payout-history') as HTMLDetailsElement).open).toBe(true)
    expect(screen.getByRole('button', { name: '계좌 확인' })).toBeTruthy()
  })
  it('옛 화면 파일이 남지 않는다', () => {
    for (const f of ['seller-section/StoreNotifications.tsx', 'my-sales/MyAnalyticsSheet.tsx']) expect(existsSync(`src/pages/user-profile/${f}`), f).toBe(false)
  })
})

describe('알림함은 하나다', () => {
  function seed() {
    const db = openLiveSchema(); const DB = d1(db) as never
    insert(db, 'sellers', { id: 1, name: 'a', username: 'a', email: 'a@x', linked_user_id: 7 }); insert(db, 'sellers', { id: 2, name: 'b', username: 'b', email: 'b@x', linked_user_id: 8 })
    const n = (id: number, to: string, type: string) => insert(db, 'dashboard_notifications', { id, recipient_type: 'seller', recipient_id: to, type, title: type, is_read: 0 })
    n(1, '1', 'bank_missing'); n(2, '1', 'voucher_sold'); n(3, '2', 'bank_missing'); n(4, '1', 'seller_approved')
    return { db, DB }
  }
  it('내 가게 소식만 — 판매는 주문이 말하므로 빠지고, 남의 가게는 안 보인다. 목록과 숫자가 같다', async () => {
    const { DB } = seed()
    expect((await listStoreNotices(DB, 7, 20)).map((x) => x.id)).toEqual(['ds_1'])
    expect(await countUnreadStoreNotices(DB, 7)).toBe(1)
  })
  it('남의 가게 소식은 번호를 알아도 읽음으로 못 바꾼다', async () => {
    const { db, DB } = seed()
    await readStoreNotices(DB, 7, 'ds_3'); await readStoreNotices(DB, 7, 'ds_1')
    expect((db.prepare('SELECT id FROM dashboard_notifications WHERE is_read = 1').all() as { id: number }[]).map((x) => x.id)).toEqual([1])
  })
  it('가게 소식은 그 가게 자리에 앉은 뒤 연다. 못 앉으면 옮기지 않는다', async () => {
    const go = vi.fn()
    seat.mockResolvedValueOnce(false)
    expect(await openNotif({ link: '/seller/settlements', seller_id: 2 }, go)).toBe(false); expect(go).not.toHaveBeenCalled()
    seat.mockResolvedValueOnce(true)
    expect(await openNotif({ link: '/seller/settlements', seller_id: 2 }, go)).toBe(true); expect(go).toHaveBeenCalledWith('/seller/settlements')
    await openNotif({ link: 'https://evil.example', seller_id: null }, go); expect(go).toHaveBeenLastCalledWith('/')
  })
  it('종 창과 알림 화면이 같은 길을 쓴다', () => {
    for (const f of ['src/components/notifications/NotificationPanel.tsx', 'src/pages/NotificationsPage.tsx']) expect(readCode(f), f).toContain('openNotif(')
  })
})

describe('사업자등록 전에는 딜로 정산한다 (2026-12-26 대표)', () => {
  it('정산 안내에 교환권이 없다', () => {
    const s = readCode('src/pages/seller-settlements/BizRegStatusBanner.tsx')
    expect(s).not.toContain('교환권'); expect(s).toContain('딜로 정산돼요')
  })
})
