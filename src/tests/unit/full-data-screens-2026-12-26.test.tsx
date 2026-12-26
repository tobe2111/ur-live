/**
 * 2026-12-26 (대표 "계속 개선") — 거래가 가득 찬 가상의 손님·사장님으로 화면을 그려 보고 찾은 것들.
 *   ① 취소한 주문·다 쓴 이용권·숙소 예약에도 "'내 이용권'에서 사용하세요" 가 붙었고, 이용권 상세가 '배송완료'·'상품준비중' 이었다.
 *   ② 사장님 주문은 목록이 '사용 전' 인데 열면 '준비중' 이었다.
 *   ③ '돈 들어온 기록' 이 에이전시 수수료·소개비로 나간 돈을 안 빼서 '정산' 과 금액이 달랐다. 같은 줄의 이름도 달랐다.
 *   ④ 단골 알림 스위치 손잡이가 칸 밖으로 나갔다.
 *   ⑤ '오늘 매출' 이 PAID/DONE 만 세서, 주문 확인·배송으로 넘어간 오늘 주문이 매출에서 사라졌다(매출 화면과 다른 숫자).
 * 표는 라이브 구조 그대로 만든 SQLite 에 진짜 SQL 을 돌린다. 못 보는 것: 실제 손님 기록의 모양(라이브 확인).
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Hono } from 'hono'
import { d1, openLiveSchema, insert, sellerToken, makeCtx, SECRET } from '../helpers/live-d1'
import { passStateOf } from '@/shared/order-pass'
import { attachOrderPasses } from '@/worker/repositories/order-passes'
import { storeTodaySales } from '@/worker/utils/kakao-bot-commands'
import { getLedgerReceivable } from '@/worker/utils/ledger'
import { ledgerRoutes } from '@/features/ledger/api/ledger.routes'
import { OrdersTab } from '@/components/mypage/OrdersTab'
import OrderDetailModal from '@/pages/my-orders/OrderDetailModal'
import { StatusBadge } from '@/pages/seller-orders/statusHelpers'
import { VoucherCodes } from '@/pages/seller-orders/VoucherCodes'
import type { Order } from '@/types/order'
import { readCode } from '../helpers/source-text'

const now = new Date().toISOString().slice(0, 19).replace('T', ' ')
const order = (o: Partial<Order>): Order => ({
  id: 1, order_number: 'GB-1', user_id: 1, status: 'PAID', total_amount: 28000, created_at: now,
  items: [{ id: 1, product_id: 4, product_name: '찜질방 2인', quantity: 1, unit_price: 28000, subtotal: 28000, category: 'etc_voucher', group_buy_status: 'active', deal_only: 0 }] as never, ...o,
}) as Order
const P = (usable = 0, used = 0, expired = 0, refunded = 0) => ({ usable, used, expired, refunded })
const noop = () => {}
const card = (o: Partial<Order>) => render(<MemoryRouter><OrdersTab orders={[order(o)]} onCancelOrder={noop} onSelectOrder={noop} /></MemoryRouter>)

describe('산 이용권의 상태', () => {
  it('취소 → 숙소 → 남은 장 → 다 씀 → 기간 만료 순서로 읽고, 모르면 산 그대로 둔다', () => {
    expect(passStateOf({ status: 'REFUNDED', passes: P(1) })).toBe('cancelled')
    expect(passStateOf({ status: 'PAID', stay_booking_id: 3, passes: P(1) })).toBe('stay')
    expect(passStateOf({ status: 'DELIVERED', passes: P(1, 1) })).toBe('usable')
    expect(passStateOf({ status: 'DELIVERED', passes: P(0, 1) })).toBe('used')
    expect(passStateOf({ status: 'DELIVERED', passes: P(0, 0, 1) })).toBe('expired')
    expect(passStateOf({ status: 'PAID', passes: P(0, 0, 0, 1) })).toBe('cancelled')
    expect(passStateOf({ status: 'PAID' })).toBe('usable')
  })
  it('장수를 라이브 구조에서 센다 — 기간이 지난 미사용은 남은 장이 아니다(만료일 두 모양 다)', async () => {
    const db = openLiveSchema(); const DB = d1(db)
    const v = (order_id: number, status: string, expires_at: string | null, i: number) => insert(db, 'vouchers', { order_id, product_id: 4, user_id: '1', code: `c${i}`, status, expires_at })
    v(1, 'unused', '2099-01-01 00:00:00', 1); v(1, 'used', null, 2)
    v(2, 'unused', '2026-08-22T02:55:49.321Z', 3); v(3, 'unused', null, 4); v(4, 'refunded', null, 5)
    const out = await attachOrderPasses(DB as never, ['1', '2', '3', '4', '5'].map((id) => ({ id })), [{ id: 5, stay_booking_id: 9 }]) as Array<{ passes?: unknown; stay_booking_id?: number }>
    expect(out.map((o) => o.passes)).toEqual([P(1, 1), P(0, 0, 1), P(1), P(0, 0, 0, 1), undefined])
    expect(out[4].stay_booking_id).toBe(9)
    // 한 번에 100건이 넘어도 센다(D1 은 한 문장에 값 100개까지).
    const capped = { prepare: (sql: string) => { const st = DB.prepare(sql); return { bind: (...a: unknown[]) => { if (a.length > 100) throw new Error('too many SQL variables'); return st.bind(...a) } } } }
    const many = await attachOrderPasses(capped as never, Array.from({ length: 150 }, (_, i) => ({ id: String(150 - i) })), []) as Array<{ id: string; passes?: unknown }>
    expect(many.find((o) => o.id === '1')?.passes).toEqual(P(1, 1))
  })
})

describe('주문내역 카드와 상세', () => {
  it('남은 이용권만 "사용하세요" 와 취소가 붙는다', () => {
    card({ passes: P(1) })
    expect(screen.getByText("'내 이용권'에서 사용하세요")).toBeTruthy(); expect(screen.getByText('취소')).toBeTruthy()
  })
  it.each([['취소/환불', { status: 'CANCELLED', passes: P(0, 0, 0, 1) }], ['사용 완료', { passes: P(0, 1) }], ['기간 만료', { passes: P(0, 0, 1) }]])('%s: 안내도 취소 버튼도 없다', (label, o) => {
    card(o as Partial<Order>)
    expect(screen.getByText(label)).toBeTruthy()
    expect(screen.queryByText("'내 이용권'에서 사용하세요")).toBeNull(); expect(screen.queryByText('취소')).toBeNull()
  })
  it('숙소는 예약 화면으로 보내고, 서버가 거절할 취소 버튼을 두지 않는다', () => {
    card({ stay_booking_id: 3 })
    expect(screen.getByText('숙소 예약 보기').closest('a')?.getAttribute('href')).toBe('/my-stays'); expect(screen.queryByText('취소')).toBeNull()
  })
  it.each(['DELIVERED', 'PREPARING'])('이용권 상세는 배송 말을 쓰지 않는다(%s)', (status) => {
    render(<MemoryRouter><OrderDetailModal order={order({ status, passes: P(0, 1) })} onClose={noop} onCancel={noop} /></MemoryRouter>)
    expect(screen.getByText('사용 완료')).toBeTruthy(); expect(screen.getByText('리뷰 쓰기')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/배송완료|상품준비중/)
  })
})

describe('사장님 화면', () => {
  it('이용권 주문의 상태는 목록과 상세가 같고, 배송 주문은 종전 그대로다', () => {
    const { container, rerender } = render(<StatusBadge status="PREPARING" order={{ status: 'PREPARING', order_kind: 'voucher', vouchers: [{ status: 'unused' }] }} />)
    expect(container.textContent).toBe('사용 전')
    rerender(<StatusBadge status="DELIVERED" order={{ status: 'DELIVERED', order_kind: 'voucher', vouchers: [{ status: 'used' }] }} />)
    expect(container.textContent).toBe('사용 완료')
    rerender(<StatusBadge status="PREPARING" order={{ status: 'PREPARING', order_kind: 'shipping' }} />)
    expect(container.textContent).not.toMatch(/사용/)
  })
  it("'앞으로 받을 돈' 은 정산 화면과 같은 셈이다 — 수수료·소개비로 나간 돈을 뺀다", async () => {
    const db = openLiveSchema(); const DB = d1(db)
    const L = (event_type: string, amount: number, debit_account: string, credit_account: string, fee_amount = 0) => insert(db, 'ledger_entries', { event_type, reference_id: event_type, amount, debit_account, credit_account, fee_amount })
    insert(db, 'sellers', { id: 1, username: 's', name: '가게', email: 's@e.com', status: 'approved' })
    L('voucher_used', 30000, 'platform:escrow', 'merchant:1'); L('order_paid', 20000, 'user:3', 'seller:1', 1000)
    L('agency_share', 1500, 'seller:1', 'agency:1'); L('influencer_commission', 500, 'merchant:1', 'influencer:2')
    const pay = (amount: number, status: string) => insert(db, 'payouts', { payee_type: 'store_owner', payee_id: '1', amount, period_start: `2026-12-0${status.length}`, period_end: '2026-12-10', status })
    pay(10000, 'sent'); pay(7000, 'approved') // 매장 입금 행의 실제 이름은 store_owner 다
    const app = new Hono(); app.route('/api', ledgerRoutes as never)
    const r = await (await app.request('/api/ledger/my', { headers: { Authorization: `Bearer ${await sellerToken(1)}` } }, { DB, JWT_SECRET: SECRET }, makeCtx().ctx)).json() as { data: { summary: Record<string, number>; recent_payouts: unknown[] } }
    const net = await getLedgerReceivable(DB as never, 'seller:1')
    expect(net).toBe(47000)
    expect(r.data.summary).toMatchObject({ total_earned: net, total_paid: 10000, pending: 37000 })
    expect(r.data.recent_payouts).toHaveLength(2)
  })
  it('같은 입금 줄을 두 화면이 같은 이름으로 부른다', () => {
    for (const f of ['src/pages/MyLedgerPage.tsx', 'src/pages/user-profile/seller-section/PayoutSheet.tsx']) {
      const c = readCode(f)
      expect(c).toContain('PAYOUT_STATUS_LABEL['); expect(c).not.toMatch(/송금 대기|송금 실패|입금 준비/)
    }
  })
  it('단골 알림 스위치 손잡이는 왼쪽 끝을 기준으로 움직인다', () => {
    expect(readCode('src/pages/MyFollowsPage.tsx')).toMatch(/absolute left-0 top-0\.5 w-5 h-5/)
  })
})

describe('사장님 주문 상세 — 이용권 상태를 사람 말로', () => {
  it('환불·기간 만료를 영어나 미사용으로 말하지 않는다', () => {
    const { container } = render(<VoucherCodes vouchers={[
      { code: 'A1', status: 'refunded' },
      { code: 'A2', status: 'unused', expires_at: '2020-01-01 00:00:00' },
      { code: 'A3', status: 'unused', expires_at: '2099-01-01 00:00:00' },
    ]} />)
    const said = [...container.querySelectorAll('li > span')].map((x) => x.textContent)
    expect(said).toEqual(['환불됨', '기간 만료', '미사용'])
  })

  it('상세 창에 색 없는 테두리(검은 선)와 영어 자리표시가 없다', () => {
    const s = readCode('src/pages/seller-orders/OrderDetailModal.tsx')
    expect(s).not.toMatch(/className="[^"]*\bborder-[bt](?=["\s])(?! border-rule)/)
    expect(s).not.toContain('No Image')
  })
})

describe('오늘 매출은 매출 화면과 같은 주문을 센다', () => {
  it('확인·배송·완료로 넘어간 오늘 주문도 세고, 취소·환불·결제 실패는 안 센다', async () => {
    const db = openLiveSchema()
    ;['PAID', 'DONE', 'PREPARING', 'SHIPPING', 'DELIVERED', 'CANCELLED', 'REFUNDED', 'FAILED'].forEach((status, i) =>
      insert(db, 'orders', { order_number: `T-${i}`, user_id: '1', seller_id: 1, status, total_amount: 1000, created_at: now }))
    expect(await storeTodaySales(d1(db) as never, 1)).toEqual({ n: 5, rev: 5000 })
  })
  it.each(['src/features/seller/api/seller-operators.routes.ts', 'src/features/seller/api/seller-settlements.routes.ts', 'src/features/agency-console/api/agency-store-today.ts', 'src/worker/utils/kakao-bot-commands.ts'])('%s 는 상태를 손으로 적지 않는다', (f) => {
    const s = readCode(f)
    expect(s).toContain('IN ${PAID_ORDER_SQL} AND DATE(')
    expect(s).not.toMatch(/IN \('PAID', ?'DONE'\) AND DATE\(/)
  })
})
