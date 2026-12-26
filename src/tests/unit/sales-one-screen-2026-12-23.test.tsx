/**
 * 📅 매출은 한 화면 (2026-12-23 대표 *"매출 분석이랑 운영 요약도 합쳐줘. 더 개선해줘. 모션그래픽들도 넣어서."*)
 *
 * 지키는 것 (서버 숫자는 실제 SQLite 로 잰다):
 *   ① 달·하루는 한국 달력이다 — 오전 9시 전 판매가 전날로 가지 않는다
 *   ② 결제가 끝난 주문만 매출이다 — 결제 대기·취소·환불은 빠지고, 남의 매장도 빠진다
 *   ③ 지난달과는 "이맘때까지" 끼리 견준다(이번 달 23일치를 지난달 한 달과 견주지 않는다)
 *   ④ 화면: 팔린 날만 누를 수 있고 그날 금액이 나온다 · 한 번도 안 팔았으면 숫자 0 대신 할 일 하나
 *   ⑤ 매장이 둘 이상이거나 맡은 매장이 있을 때만 [모든 매장] · 실패는 0 이 아니라 실패라고 말한다
 *   ⑥ 옛 화면 둘(대시보드용 매출 분석 · 운영 요약)이 되살아나지 않는다
 * 못 보는 것: 움직임이 예쁜지, 달력이 실기기에서 잘 읽히는지(그려서 본다).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { readCode } from '../helpers/source-text'
import { kstToday, monthCells, monthRange, parseMonth, previousRange, shiftMonth, type SalesMonth } from '@/shared/sales-month'
import { readSalesMonth } from '@/features/seller/api/seller-sales-month'
import { storeChannelPerformance } from '@/features/agency-console/api/channel-sales'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
type Db = InstanceType<typeof DatabaseSync>
function d1(db: Db) {
  const stmt = (sql: string) => {
    let binds: unknown[] = []
    const self = {
      bind: (...a: unknown[]) => { binds = a; return self },
      first: async () => db.prepare(sql).get(...(binds as never[])) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...(binds as never[])) }),
    }
    return self
  }
  return { prepare: stmt } as unknown as D1Database
}
const NOW = Date.parse('2026-12-23T03:00:00Z') // 12월 23일 정오(한국)

function shop() {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE products (id INTEGER PRIMARY KEY, seller_id INTEGER, name TEXT, price INTEGER, status TEXT, is_active INTEGER);
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, handle TEXT);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, seller_id INTEGER, user_id INTEGER, status TEXT, total_amount INTEGER, shipping_name TEXT, created_at TEXT);
    CREATE TABLE order_items (id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, product_name TEXT, quantity INTEGER);
    CREATE TABLE vouchers (id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, status TEXT, applied_price INTEGER, is_experience INTEGER DEFAULT 0);
    INSERT INTO products VALUES (30, 7, '점심 이용권', 8000, 'ACTIVE', 1), (31, 7, '저녁 이용권', 20000, 'ACTIVE', 1), (32, 7, '내린 이용권', 1, 'HIDDEN', 0), (90, 8, '옆집', 1, 'ACTIVE', 1);
    INSERT INTO users VALUES (1, '가', NULL), (2, '나', NULL);`)
  let id = 0
  const sell = (at: string, amount: number, o: { status?: string; seller?: number; user?: number; product?: number; qty?: number } = {}) => {
    db.prepare('INSERT INTO orders VALUES (?, ?, ?, ?, ?, NULL, ?)').run(++id, o.seller ?? 7, o.user ?? 1, o.status ?? 'PAID', amount, at)
    db.prepare('INSERT INTO order_items VALUES (?, ?, ?, NULL, ?)').run(id, id, o.product ?? 30, o.qty ?? 1)
    db.prepare("INSERT INTO vouchers VALUES (?, ?, ?, 'unused', ?, 0)").run(id, id, o.product ?? 30, amount)
  }
  return { DB: d1(db), sell }
}

describe('① 한국 달력', () => {
  it('달의 시작·끝은 한국 시간 1일 0시', () => {
    expect(monthRange('2026-12')).toEqual({ from: '2026-11-30 15:00:00', to: '2026-12-31 15:00:00' })
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(kstToday(Date.parse('2026-12-31T15:00:00Z'))).toBe('2027-01-01')
  })
  it('없는 달 · 아직 안 온 달은 받지 않는다', () => {
    expect(parseMonth('2026-12', NOW)).toBe('2026-12')
    for (const bad of ['2027-01', '2026-13', '2026-1', "2026-12' OR 1", undefined]) expect(parseMonth(bad, NOW)).toBeNull()
  })
  it('달력 칸 — 12월 1일은 화요일, 31칸', () => {
    const c = monthCells('2026-12')
    expect(c.slice(0, 3)).toEqual([null, null, '2026-12-01'])
    expect(c.filter(Boolean)).toHaveLength(31)
  })
  it('오전 8시 판매는 그날로 간다(전날이 아니다) · 11월 30일 밤은 12월이 아니다', async () => {
    const { DB, sell } = shop()
    sell('2026-12-04 23:00:00', 8000) // 한국 12월 5일 08시
    sell('2026-11-30 14:59:00', 5000) // 한국 11월 30일 23:59
    const m = await readSalesMonth(DB, 7, '2026-12', NOW)
    expect(m.days).toEqual([{ date: '2026-12-05', revenue: 8000, orders: 1 }])
    expect(m.first_month).toBe('2026-11')
  })
})

describe('② 결제 끝난 이 매장 주문만', () => {
  it('대기·취소·환불·남의 매장은 매출도 이용권도 손님도 아니다', async () => {
    const { DB, sell } = shop()
    sell('2026-12-10 03:00:00', 16000, { qty: 2 })
    sell('2026-12-10 04:00:00', 20000, { status: 'DONE', product: 31, user: 2 })
    sell('2026-12-11 04:00:00', 8000, { user: 2 })
    for (const status of ['PENDING', 'FAILED', 'CANCELLED', 'REFUNDED']) sell('2026-12-12 03:00:00', 99999, { status, user: 5 })
    sell('2026-12-12 03:00:00', 77777, { seller: 8, product: 90, user: 6 })
    const m = await readSalesMonth(DB, 7, '2026-12', NOW)
    expect(m.days).toEqual([{ date: '2026-12-10', revenue: 36000, orders: 2 }, { date: '2026-12-11', revenue: 8000, orders: 1 }])
    expect(m.products).toEqual([{ id: 30, name: '점심 이용권', sold: 3 }, { id: 31, name: '저녁 이용권', sold: 1 }])
    expect(m.customers).toMatchObject({ total: 2, repeat: 1 })
    expect(m.customers.top[0]).toEqual({ name: '나', orders: 2, spent: 28000 })
    expect(m.active_products).toBe(2)
  })
  it('판 적이 없으면 전부 0 이고 첫 달이 없다', async () => {
    const m = await readSalesMonth(shop().DB, 7, '2026-12', NOW)
    expect(m).toMatchObject({ days: [], products: [], customers: { total: 0, repeat: 0, top: [] }, first_month: null })
  })
})

describe('③ 지난달 이맘때까지', () => {
  it('이번 달이면 지난달 같은 시각까지만 센다', async () => {
    const { DB, sell } = shop()
    sell('2026-11-23 02:59:00', 1000)
    sell('2026-11-23 03:01:00', 2000) // 지난달 이맘때를 막 지난 판매
    expect((await readSalesMonth(DB, 7, '2026-12', NOW)).prev).toEqual({ revenue: 1000, orders: 1, partial: true })
    expect((await readSalesMonth(DB, 7, '2027-01', Date.parse('2027-02-10T00:00:00Z'))).prev.partial).toBe(false)
  })
  it('31일에 짧은 달과 견줘도 이번 달로 넘어오지 않는다', () => {
    expect(previousRange('2026-03', Date.parse('2026-03-31T10:00:00Z')).to).toBe(monthRange('2026-02').to)
  })
  it('누가 팔았나도 고른 달만 센다', async () => {
    const { DB, sell } = shop()
    sell('2026-11-20 03:00:00', 1000); sell('2026-12-05 03:00:00', 2000); sell('2026-12-31 16:00:00', 4000)
    const row = (await storeChannelPerformance(DB, 7, 'month', '2026-12')).rows[0]
    expect(row).toMatchObject({ kind: 'owner', sold: 1, revenue: 2000 })
  })
})

const today = kstToday()
const ym = today.slice(0, 7)
const month = (x: Partial<SalesMonth> = {}): SalesMonth => ({
  month: ym, days: [{ date: `${ym}-01`, revenue: 28000, orders: 1 }], prev: { revenue: 0, orders: 0, partial: true },
  products: [{ id: 1, name: '점심 이용권', sold: 1 }], customers: { total: 1, repeat: 0, top: [] }, first_month: ym, active_products: 1, ...x,
})
const row = (id: number, x: object = {}) => ({ seller_id: id, business_name: `가게${id}`, source: 'link', granted_at: null, products_active: 1, orders_total: 1, revenue_total: 9000, orders_month: 1, revenue_month: 1000 * id, orders_since_grant: null, revenue_since_grant: null, influencers: [], ...x })
async function show(m: SalesMonth | null, stores: object[] = [row(1)]) {
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/analytics/month')) { if (!m) throw new Error('500'); return { data: { success: true, data: m } } }
    if (url.endsWith('/operating-summary')) return { data: { success: true, data: stores } }
    if (url.endsWith('/performance')) throw Object.assign(new Error('403'), { response: { status: 403 } })
    return { data: { success: false } }
  })
  const { default: SalesReport } = await import('@/pages/user-profile/my-sales/SalesReport')
  const onNew = vi.fn()
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SalesReport onNew={onNew} onStores={() => {}} /></QueryClientProvider>)
  return { onNew }
}
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })) })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); get.mockReset() })

describe('④ 달력', () => {
  it('팔린 날을 누르면 그날 금액이 나온다', async () => {
    await show(month({ days: [{ date: `${ym}-01`, revenue: 28000, orders: 1 }, { date: `${ym}-02`, revenue: 112000, orders: 4 }] }))
    expect((await screen.findByTestId('sales-total')).textContent).toBe('140,000원')
    expect(screen.getByTestId('sales-day').textContent).toContain('가장 많이 판 날')
    expect(screen.getByTestId('sales-day').textContent).toContain('112,000원')
    fireEvent.click(screen.getByRole('button', { name: /^1일 .*28,000원/ }))
    expect(screen.getByTestId('sales-day').textContent).toMatch(/^1일.*1건28,000원$/)
    expect(screen.getByTestId('sales-calendar').querySelectorAll('button')).toHaveLength(2)
    expect(screen.queryByText('누가 팔았나')).toBeNull() // 403(직원) — 지어낸 0 을 안 그린다
  })
  it('칸 금액은 짧고, 부풀리지 않는다', async () => {
    const { cellAmount } = await import('@/pages/user-profile/my-sales/SalesCalendar')
    expect([7500, 28000, 35990, 120000, 1234567].map(cellAmount)).toEqual(['7,500', '2.8만', '3.5만', '12만', '123만'])
  })
  it('견줌 문장 — 지난달 기록이 없으면 아무 말도 안 한다', async () => {
    const { compareLine } = await import('@/pages/user-profile/my-sales/SalesReport')
    expect(compareLine(5000, { revenue: 0, orders: 0, partial: true })).toBe('')
    expect(compareLine(5000, { revenue: 3000, orders: 1, partial: true })).toBe('지난달 이맘때보다 2,000원 많아요')
    expect(compareLine(1000, { revenue: 3000, orders: 1, partial: false })).toBe('그 전달보다 2,000원 적어요')
  })
  it('한 번도 안 팔았으면 0 대신 할 일 하나 — 이용권이 없으면 등록, 있으면 링크', async () => {
    const fresh = { days: [], products: [], customers: { total: 0, repeat: 0, top: [] }, first_month: null }
    const { onNew } = await show(month({ ...fresh, active_products: 0 }))
    fireEvent.click(await screen.findByRole('button', { name: '이용권 등록하기' }))
    expect(onNew).toHaveBeenCalled()
    expect(screen.getByTestId('sales-report').textContent).not.toContain('0원')
    cleanup()
    await show(month({ ...fresh, active_products: 2 }))
    expect(await screen.findByRole('button', { name: '가게 링크 복사' })).toBeTruthy()
  })
})

describe('⑤ 모든 매장', () => {
  it('매장 하나면 탭이 없다', async () => {
    await show(month())
    await screen.findByTestId('sales-total')
    expect(screen.queryByRole('button', { name: '모든 매장' })).toBeNull()
  })
  it('둘 이상이면 견준다 — 많이 판 매장부터, 합은 매장의 매출', async () => {
    await show(month(), [row(1), row(2, { source: 'grant', granted_at: '2026-10-01 00:00:00', revenue_since_grant: 7000, orders_since_grant: 3, broker_share_pct: 3 })])
    fireEvent.click(await screen.findByRole('button', { name: '모든 매장' }))
    const t = screen.getByTestId('sales-report').textContent!
    expect(t).toContain('3,000원'); expect(t.indexOf('가게2')).toBeLessThan(t.indexOf('가게1'))
    expect(t).toMatch(/맡은 뒤 매출 .*7,000원, 3건/); expect(t).toContain('매장의 매출이에요')
  })
  it('실패는 실패라고 말한다', async () => {
    await show(null)
    await vi.waitFor(() => expect(screen.queryByTestId('sales-loading')).toBeNull())
    expect(document.body.textContent).not.toMatch(/0원/)
    expect(document.querySelector('button')).toBeTruthy()
  })
})

describe('⑥ 한 벌', () => {
  it('마이와 대시보드 주소가 같은 부품을 쓰고 옛 화면은 없다', () => {
    for (const f of ['src/pages/SellerAnalyticsPage.tsx', 'src/pages/user-profile/seller-section/PayoutSheet.tsx']) expect(readCode(f)).toContain('<SalesReport ')
    for (const f of ['src/pages/SellerOperatingSummaryPage.tsx', 'src/pages/seller-analytics', 'src/components/charts/SellerAnalyticsChart.tsx']) expect(existsSync(f), f).toBe(false)
    expect(readCode('src/routes/seller.routes.tsx')).toContain('path="/seller/operating" element={<Navigate to="/seller/analytics" replace />}')
    expect(readCode('src/components/seller/seller-tab-groups.ts')).not.toContain('/seller/operating')
  })
  it('늦게 끼어드는 칸이 없다 — 탭과 누가 팔았나를 알기 전엔 그리지 않는다', () => {
    expect(readCode('src/pages/user-profile/my-sales/SalesReport.tsx')).toContain('if (!d || storesQ.isPending || (whoQ.isPending && !whoQ.isError)) return <SalesLoading />')
  })
})
vi.setConfig({ testTimeout: 20_000 })
