/**
 * 🧭 헷갈리던 여섯 곳 + 판매 알림 (2026-12-26 대표 *"여섯 곳 전부 고치기"* · *"판매 알림이라던지 … 더 UI 및 디자인 개선할 수 있을 것 같은데"*)
 *   판매 알림 · 마이 소개비 줄(서버) · 정산 실패 줄 · 소개할 사람 부르기.
 * 못 보는 것: 실제 모양과 움직임(그려서 · 라이브에서 본다).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { d1, openLiveSchema, insert } from '../helpers/live-d1'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(async () => ({ data: { success: true, data: [] } })), post: vi.fn(), patch: vi.fn() } }))

import SalesNotifPage, { type SalesNotif } from '@/pages/owner-kit/SalesNotifPage'
import { dayLabel } from '@/components/notifications/NotifDays'
import { saleOf } from '@/shared/notification-catalog'
import { loadMyIntro } from '@/features/seller/api/my-intro-summary'
import { PayoutBody } from '@/pages/user-profile/seller-section/PayoutSheet'
import InviteMenu from '@/pages/seller-influencer-deals/InviteMenu'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

const N = (o: Partial<SalesNotif>): SalesNotif => ({ id: 1, sellerId: 1, storeName: '홍대점', title: '이용권이 팔렸어요', message: null, link: null, isRead: false, createdAt: '2026-12-26 03:00:00', ...o })

describe('판매 알림', () => {
  it('판매 줄은 무엇이 · 몇 장 · 얼마인지로 선다', () => {
    render(<SalesNotifPage items={[N({ sale: { name: '돈가스 세트', qty: 2, amount: 18000 } }), N({ id: 2, title: '정산 계좌가 바뀌었어요', message: '확인해 주세요', isRead: true })]} onSeen={vi.fn()} onPick={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('돈가스 세트')).toBeTruthy()
    expect(screen.getByText('2장')).toBeTruthy()
    expect(screen.getByText('18,000원')).toBeTruthy()
    expect(screen.queryByText('이용권이 팔렸어요')).toBeNull()
    expect(screen.getByText('정산 계좌가 바뀌었어요')).toBeTruthy()
    expect(screen.queryByText('홍대점'), '가게가 하나면 이름을 되풀이하지 않는다').toBeNull()
  })
  it('여는 것이 읽은 것이다 — 한 번만 알리고, 이번에 본 새 줄의 점은 남는다', () => {
    const onSeen = vi.fn()
    const p = (isRead: boolean) => <SalesNotifPage items={[N({ isRead })]} onSeen={onSeen} onPick={vi.fn()} onClose={vi.fn()} />
    const r = render(p(false))
    r.rerender(p(true))
    expect(onSeen).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('새 알림')).toBeTruthy()
    expect(screen.queryByText('모두 읽음')).toBeNull()
  })
  it('날짜 묶음은 한국 날짜로', () => {
    const now = Date.parse('2026-12-26T16:00:00Z') // KST 12-27 새벽 1시
    expect(dayLabel('2026-12-26 15:30:00', now)).toBe('오늘')
    expect(dayLabel('2026-12-26 10:00:00', now)).toBe('어제')
    expect(dayLabel('2026-12-24 03:00:00', now)).toBe('12월 24일 목요일')
  })
  it('알림 글에서 이름·장수·금액을 나눈다. 모양이 다르면 지어내지 않는다', () => {
    expect(saleOf({ type: 'voucher_sold', message: '돈가스 세트 ×2 — ₩18,000' })).toEqual({ name: '돈가스 세트', qty: 2, amount: 18000 })
    expect(saleOf({ type: 'voucher_sold', message: 'A ×1, B ×2 — ₩30,000' })).toEqual({ name: 'A 외 1종', qty: 3, amount: 30000 })
    expect(saleOf({ type: 'voucher_sold', message: '이용권이 팔렸습니다' })).toBeNull()
    expect(saleOf({ type: 'bank_missing', message: '돈가스 ×2 — ₩18,000' })).toBeNull()
  })
})

describe('마이 소개비 줄 — 내 것만, 해당 있는 사람만', () => {
  it('서버', async () => {
    const db = openLiveSchema(); const DB = d1(db) as never
    insert(db, 'influencer_balances', { influencer_id: '7', available_amount: 12000 })
    insert(db, 'seller_influencer_deals', { seller_id: 1, influencer_id: '8', commission_pct: 5, status: 'proposed', proposed_by: 'seller' })
    expect(await loadMyIntro(DB, 7)).toEqual({ amount: 12000, proposals: 0 })
    expect(await loadMyIntro(DB, 8)).toEqual({ amount: 0, proposals: 1 })
    expect(await loadMyIntro(DB, 9)).toBeNull()
    expect(await loadMyIntro(DB, null)).toBeNull()
  })
})

describe('정산', () => {
  it('입금 실패 줄에서 바로 계좌로 간다', () => {
    const fix = vi.fn()
    const row = (status: string) => ({ id: status.length, amount: 5000, period_start: null, period_end: null, status, sent_at: null })
    render(<QueryClientProvider client={new QueryClient()}><PayoutBody data={{ payable: 0, scheduled_total: 0, sent_total: 0, payouts: [row('failed'), row('sent')] }} hasBank onFixBank={fix} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: '계좌 확인' }))
    expect(fix).toHaveBeenCalledTimes(1)
  })
})

describe('소개할 사람 부르기', () => {
  it('처음엔 버튼 하나, 누르면 길 셋', () => {
    const onStep = vi.fn(); const onFind = vi.fn()
    const r = render(<MemoryRouter><InviteMenu step={null} onStep={onStep} onFind={onFind} /></MemoryRouter>)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button')); expect(onStep).toHaveBeenCalledWith('menu')
    r.rerender(<MemoryRouter><InviteMenu step="menu" onStep={onStep} onFind={onFind} /></MemoryRouter>)
    const ways = screen.getAllByRole('button').slice(1); expect(ways).toHaveLength(3)
    ways.forEach((b) => fireEvent.click(b))
    expect(onStep).toHaveBeenCalledWith('code'); expect(onStep).toHaveBeenCalledWith('person'); expect(onFind).toHaveBeenCalledTimes(1)
  })
})
