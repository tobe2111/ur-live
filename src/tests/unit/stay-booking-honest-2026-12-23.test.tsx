/** 2026-12-23 대표 "모두 고쳐서 배포까지" — 숙소 예약: 달력 마감 · 환불 안내 · 로그인 먼저 · 추가 인원 요금. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { staysPublicRoutes } from '@/features/group-buy/api/stays-public.routes'
import { stayCancelQuote } from '@/features/group-buy/api/stay-cancel-amount'
import StayRefundNotice from '@/pages/stay-detail/StayRefundNotice'
import { mergeStayDayPrices, stayDateText } from '@/shared/stay-day-prices'
import { pickRange } from '@/pages/stay-detail/StayDateGuestPicker'
import { readStayPick, stayPickParam } from '@/pages/stay-detail/stay-pick'

const R = (p: string) => readFileSync(p, 'utf8')
afterEach(() => { vi.useRealTimers() })

const ROOM = { id: 1, name: '독채', base_guests: 2, max_guests: 4, extra_guest_fee: 20000, bed_config: null, base_price_weekday: 100000, base_price_weekend: 150000, base_price_holiday: null, total_inventory: 1, amenities: null, image_urls: null }
const DB = { prepare: (sql: string) => ({ run: async () => ({ meta: { changes: 0 } }), bind: () => ({ all: async () => ({ results: /FROM product_stay_rooms/.test(sql) ? [ROOM] : /stay_external_blocks/.test(sql) ? [] : [{ stay_date: '2027-01-05', available_count: 1, price_override: null, is_blocked: 1 }] }), first: async () => null }) }) }
const ask = async (q: string) => ((await (await staysPublicRoutes.request(`/stays/9/availability?${q}`, {}, { DB } as never)).json()) as { data: { rooms: Array<{ available: boolean; total_price: number; dates: Array<{ date: string; price: number; available: number }> }> } }).data.rooms[0]

describe('서버: 객실 조회', () => {
  it('🔴 막힌 날에서 멈추지 않는다', async () => {
    const r = await ask('check_in=2027-01-04&check_out=2027-01-08')
    expect(r.dates.map((d) => d.available)).toEqual([1, 0, 1, 1]); expect(r.available).toBe(false)
  })
  it('추가 인원 요금까지 넣어 말한다(예약 생성과 같은 식: 인원 × 요금 × 박수, 최대 인원까지)', async () => {
    const q = 'check_in=2027-01-06&check_out=2027-01-08'
    expect((await ask(q)).total_price).toBe(200000)
    expect((await ask(`${q}&guests=3`)).total_price).toBe(240000)
    expect((await ask(`${q}&guests=9`)).total_price).toBe(280000)
    expect(R('src/pages/StayDetailPage.tsx')).toContain('&guests=${guests}')
  })
})

describe('달력', () => {
  it('모두 찬 날만 마감이고, 값은 팔 수 있는 객실의 최저가', () => {
    const d = (price: number, available: number) => ({ dates: [{ date: '2027-01-05', price, available }] })
    expect(mergeStayDayPrices([d(100, 0), d(300, 1), d(200, 1)])[0]).toEqual({ date: '2027-01-05', price: 200, available: true })
    expect(mergeStayDayPrices([d(100, 0), d(300, 0)])[0].available).toBe(false)
  })
  it('🔴 예약된 밤을 끼고는 못 고른다 · 그날 체크아웃은 된다', () => {
    const sold = new Set(['2027-01-05']); const t = '2027-01-01'
    expect(pickRange('2027-01-04', '2027-01-05', 'out', '2027-01-05', t, sold)).toMatchObject({ draftOut: '2027-01-05', phase: 'in' })
    expect(pickRange('2027-01-04', '2027-01-05', 'out', '2027-01-07', t, sold)).toMatchObject({ draftIn: '2027-01-07', phase: 'out' })
    expect(pickRange('2027-01-02', '2027-01-03', 'in', '2027-01-05', t, sold)).toMatchObject({ draftIn: '2027-01-02' })
  })
})

describe('결제 전 환불 안내', () => {
  const at = (checkIn: string, policy = 'pension') => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-23T03:00:00Z')); return renderToStaticMarkup(<StayRefundNotice policy={policy} checkIn={checkIn} />) }
  it('실제 취소와 같은 비율을 말한다', () => {
    expect(at('2026-12-24')).toContain('환불되지 않아요')
    expect(at('2027-01-04')).toContain('60%만 환불')
    expect(at('2027-01-30')).toContain('전액 환불')
    expect(stayCancelQuote({ total_amount: 100, check_in_date: '2027-01-04' }, 'pension').amount).toBe(60)
  })
  it('예약 창 둘과 결제 화면에 있다 · 서버가 규칙을 싣는다', () => {
    expect(R('src/pages/stay-detail/StayBookingModals.tsx').match(/<StayRefundNotice /g)?.length).toBe(2)
    expect(R('src/pages/checkout/StayCheckout.tsx')).toContain('<StayRefundNotice policy={bookings[0]?.cancellation_policy}')
    expect(R('src/features/group-buy/api/stays-public.routes.ts')).toContain('r.name as room_name, psi.cancellation_policy')
  })
})

describe('로그인 먼저', () => {
  it('고른 객실이 주소로 갔다가 돌아온다 · 못 파는 객실은 버린다', () => {
    const rooms = [{ room_id: 1, available: true, available_count: 1 }, { room_id: 2, available: false, available_count: 0 }]
    expect(stayPickParam({ 1: 1, 2: 2, 3: 0 })).toBe('1.1,2.2')
    expect(readStayPick('1.3,2.2,x.y', rooms)).toEqual({ 1: 1 })
  })
  it('🔴 로그인 전에는 예약 창을 열지 않는다', () => {
    const s = R('src/pages/StayDetailPage.tsx')
    expect(s).toContain("if (localStorage.getItem('user_id')) openBooking(cartQty); else goLogin()")
    expect(s.match(/onBook=\{startBooking\}/g)?.length).toBe(2)
  })
})

it('날짜는 사람 말로', () => { expect(stayDateText('2026-12-23')).toBe('12월 23일(수)'); expect(stayDateText(null)).toBe('') })
