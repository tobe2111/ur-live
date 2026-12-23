// @vitest-environment jsdom
/**
 * 🏪 사장님 화면 3차 (2026-12-24 대표 *"계속 개선해줘"* · *"최대한 심플하고 쉽게"*)
 *   ① 소개비 내역은 **실제로 나간 장부**를 읽는다(옛 레일은 라이브 0행이라 늘 비어 있었다)
 *   ② 소개 막기 — 비어 있으면 스위치 하나, 사람은 이름으로, 이유를 쓰게 하지 않는다
 *   ③ 단골에게 알림 — 0명이면 쓰는 칸이 없다 · 보낼 사람 수가 버튼에 있다 · 처음 열리는 곳은 우리 가게
 *   ④ PIN — 비밀번호 칸은 서버가 달라고 할 때만 ⑤ 단골 '이번 주' 는 달력으로 센다
 *   ⑥ 예약은 가까운 손님부터, 시각이 지난 예약은 왔는지 묻는다
 * ⚠️ 못 보는 것: 화면이 보기 좋은지(그려서 봤다) · 실제 푸시 도착.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { sign } from 'hono/jwt'
import { sellerPromoSpendRoutes } from '@/features/seller/api/seller-promo-spend.routes'
import SellerMarketingPage from '@/pages/SellerMarketingPage'
import SellerNotifyFollowersPage from '@/pages/SellerNotifyFollowersPage'
import SellerAppointmentsPage, { dayLabel, splitByDay, type Appointment } from '@/pages/SellerAppointmentsPage'
import { newInLast7Days } from '@/pages/SellerFollowersPage'
import { SellerPinSetup } from '@/components/auth/SellerPinPrompt'
import { d1, insert, openLiveSchema, SECRET, type Raw } from '../helpers/live-d1'

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('@/lib/api', () => ({ default: { get: h.get, post: h.post, patch: h.patch } }))
vi.mock('@/components/SellerLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('@/lib/seller-auth', () => ({ getSellerId: () => 7, getSellerToken: () => 't', isSellerAuthenticated: () => true, redirectToLogin: () => {} }))
vi.mock('@/components/ui/confirm-dialog', () => ({ confirmDialog: async () => true }))

const show = (el: React.ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{el}</MemoryRouter></QueryClientProvider>)
const ok = (data: unknown) => ({ data: { success: true, data } })
beforeEach(() => { h.get.mockReset(); h.post.mockReset(); h.post.mockResolvedValue(ok({})) })
afterEach(cleanup)

describe('① 소개비 내역 — 가게가 낸 돈만, 빠짐없이', () => {
  async function load(db: Raw, seller = 7) {
    const now = Math.floor(Date.now() / 1000)
    const token = await sign({ sub: String(seller), seller_id: seller, id: seller, type: 'seller', role: 'seller', iat: now, exp: now + 600 }, SECRET, 'HS256')
    const r = await sellerPromoSpendRoutes.request('/', { headers: { Authorization: `Bearer ${token}` } }, { DB: d1(db), JWT_SECRET: SECRET } as never)
    expect(r.status).toBe(200)
    return (await r.json() as { data: { total: number; count: number; rows: Array<Record<string, unknown>>; recipients: Array<Record<string, unknown>> } }).data
  }
  const at = new Date().toISOString().slice(0, 19).replace('T', ' ')
  function seed() {
    const db = openLiveSchema()
    insert(db, 'users', { id: 21, kakao_id: 'k21', name: '김소개', handle: 'sogae' })
    insert(db, 'products', { id: 5, seller_id: 7, name: '갈비 이용권' })
    const add = (v: Record<string, unknown>) => insert(db, 'influencer_attributions', { influencer_id: '21', product_id: 5, seller_id: 7, created_at: at, ...v })
    add({ order_id: 1, commission_amount: 1000, status: 'pending' })
    add({ order_id: 2, commission_amount: 2000, status: 'paid' })
    add({ order_id: 3, commission_amount: 4000, status: 'clawed_back' })
    add({ order_id: 4, commission_amount: 8000, status: 'pending', source: 'store_intro' }) // 영입 보상 = 유어딜이 낸다
    add({ order_id: 5, commission_amount: 16000, status: 'pending', seller_id: 8 }) // 남의 가게
    insert(db, 'affiliate_earnings', { referrer_id: '21', order_id: 9, product_id: 5, commission: 500, status: 'granted', created_at: at })
    return db
  }
  it('협업으로 팔린 것이 이름과 함께 나오고, 환불된 것은 합계에서 빠진다', async () => {
    const d = await load(seed())
    expect(d.total).toBe(3000)
    expect(d.count).toBe(2)
    expect(d.recipients).toMatchObject([{ person_id: '21', name: '김소개', total: 3000, cnt: 2 }])
    expect(d.rows.map((r) => r.state).sort()).toEqual(['canceled', 'paid', 'pending'])
    expect(d.rows[0].product_name).toBe('갈비 이용권')
  })
  it('옛 레일은 가게가 내기로 했을 때만 더한다', async () => {
    const db = seed()
    db.prepare("INSERT OR REPLACE INTO platform_settings (key, value) VALUES ('promo_funding_source', 'owner')").run()
    expect((await load(db)).total).toBe(3500)
  })
})

describe('② 소개 막기', () => {
  it('소개한 사람이 없으면 스위치 하나뿐이다', async () => {
    h.get.mockResolvedValue(ok({ marketing_enabled: true, blocked: [], recent: [] }))
    show(<SellerMarketingPage />)
    await screen.findByRole('switch')
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('list')).toBeNull()
  })
  it('사람은 이름으로 나오고, 한 번 물어본 뒤 바로 막는다', async () => {
    h.get.mockResolvedValue(ok({ marketing_enabled: true, blocked: [{ influencer_id: '30', name: '박막힘' }], recent: [{ influencer_id: '21', name: '김소개', count: 2, total_commission: 3000 }] }))
    show(<SellerMarketingPage />)
    expect(await screen.findByText('김소개')).toBeTruthy()
    expect(screen.queryByText('21')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '막기' }))
    await waitFor(() => expect(h.post).toHaveBeenCalledWith('/api/seller-marketing/block', expect.objectContaining({ influencer_id: '21', reason: expect.any(String) }), expect.anything()))
    expect(screen.getByRole('button', { name: '다시 받기' })).toBeTruthy()
  })
  it('바꾸지 못했으면 스위치가 원래대로 돌아온다', async () => {
    h.get.mockResolvedValue(ok({ marketing_enabled: true, blocked: [], recent: [] }))
    h.post.mockRejectedValue(new Error('x'))
    show(<SellerMarketingPage />)
    fireEvent.click(await screen.findByRole('switch'))
    await waitFor(() => expect(h.post).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true'))
  })
})

describe('③ 단골에게 알림', () => {
  const reach = (total: number, gb: number) => h.get.mockImplementation(async (u: string) => (u.includes('analytics') ? ok({ total, notify_on: { group_buy: gb } }) : ok([])))
  it('단골이 0명이면 쓰는 칸 대신 할 일 하나', async () => {
    reach(0, 0)
    show(<SellerNotifyFollowersPage />)
    expect(await screen.findByText('가게 링크 복사')).toBeTruthy()
    expect(screen.queryByLabelText('제목')).toBeNull()
  })
  it('몇 명에게 가는지 버튼이 말하고, 누르면 우리 가게가 열린다', async () => {
    reach(5, 3)
    h.post.mockResolvedValue(ok({ sent: 0, total_followers: 3 }))
    show(<SellerNotifyFollowersPage />)
    fireEvent.click(await screen.findByRole('button', { name: '단골 3명에게 보내기' }))
    await waitFor(() => expect(h.post).toHaveBeenCalledWith('/api/seller-public/notify-followers', expect.objectContaining({ url: '/s/7', reason: 'group_buy' }), expect.anything()))
    expect(await screen.findByText('3명에게 보냈어요', {}, { timeout: 2000 })).toBeTruthy()
  })
  it('직접 쓰기는 단골 모두에게 간다', async () => {
    reach(5, 3)
    show(<SellerNotifyFollowersPage />)
    fireEvent.click(await screen.findByRole('button', { name: '직접 쓰기' }))
    expect(screen.getByRole('button', { name: '단골 5명에게 보내기' })).toBeTruthy()
  })
})

describe('④ PIN 정하기', () => {
  const fill = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /PIN/ }))
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>('input[type=password]')]
    expect(boxes()).toHaveLength(2) // 비밀번호 칸은 아직 없다
    boxes().slice(0, 2).forEach((b) => fireEvent.change(b, { target: { value: '1234' } }))
    fireEvent.submit(document.querySelector('form')!)
    return boxes
  }
  it('비밀번호 없이 보내고, 서버가 달라고 할 때만 칸이 열린다', async () => {
    h.get.mockResolvedValue(ok({ pin_set: false }))
    h.post.mockRejectedValueOnce({ response: { data: { code: 'PASSWORD_REQUIRED' } } })
    render(<SellerPinSetup />)
    const boxes = await fill()
    await waitFor(() => expect(boxes()).toHaveLength(3))
    expect(h.post.mock.calls[0][1]).toEqual({ pin: '1234' })
    fireEvent.change(boxes()[2], { target: { value: 'pw' } })
    fireEvent.submit(document.querySelector('form')!)
    await waitFor(() => expect(h.post.mock.calls[1][1]).toEqual({ pin: '1234', current_password: 'pw' }))
    await waitFor(() => expect(document.querySelector('form')).toBeNull())
  })
})

describe('⑤ 이번 주에 늘어난 단골', () => {
  it('달력 7일만 센다 — 단골이 생긴 날 일곱 개를 더하지 않는다', () => {
    const now = Date.parse('2026-12-24T01:00:00Z') // 한국 24일 오전
    const day = (d: string, n: number) => ({ day: d, new_count: n })
    expect(newInLast7Days([day('2026-12-24', 1), day('2026-12-18', 2), day('2026-12-17', 4), day('2026-12-01', 8)], now)).toBe(3)
  })
})

describe('⑥ 예약 — 다음 손님이 맨 위', () => {
  const NOW = Date.parse('2026-12-24T03:00:00Z') // 한국 24일 낮 12시
  const a = (id: number, booking_date: string, start_time: string): Appointment =>
    ({ id, booking_date, start_time, end_time: '23:00', product_name: '이용권', user_id: '1', user_name: `손님${id}`, user_phone: null, status: 'confirmed' })
  it('가까운 날부터, 같은 날은 이른 시각부터. 지난 시각은 따로 뺀다', () => {
    const r = splitByDay([a(1, '2026-12-30', '10:00'), a(2, '2026-12-24', '18:00'), a(3, '2026-12-24', '11:00'), a(4, '2026-12-24', '13:00')], NOW)
    expect(r.late.map((x) => x.id)).toEqual([3])
    expect(r.days.map((d) => [d.date, d.items.map((x) => x.id)])).toEqual([['2026-12-24', [4, 2]], ['2026-12-30', [1]]])
    expect([dayLabel('2026-12-24', NOW), dayLabel('2026-12-25', NOW), dayLabel('2026-12-30', NOW)]).toEqual(['오늘', '내일', '12월 30일 (수)'])
  })
  it('지난 예약은 다녀갔는지 묻고, 누르면 그 예약이 바뀐다', async () => {
    localStorage.setItem('seller_token', 't')
    h.get.mockResolvedValue(ok([a(9, '2020-01-01', '10:00')]))
    h.patch.mockResolvedValue(ok({}))
    show(<SellerAppointmentsPage />)
    expect(await screen.findByText('손님이 왔나요?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '다녀갔어요' }))
    await waitFor(() => expect(h.patch).toHaveBeenCalledWith('/api/seller/appointments/9/complete'))
  })
})
