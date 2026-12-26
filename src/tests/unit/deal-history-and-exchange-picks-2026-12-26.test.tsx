/**
 * 2026-12-26 (대표 "계속 개선") — ① 딜 내역이 쓴 딜을 '+7,500딜' 로, 결제하지 않은 충전을 '+10,000딜' 로 보여 줬다.
 *   ② 교환권만 찾는 화면의 추천 검색어가 이용권 말(애견동반·숙소)이라 누르면 0건이었다.
 * 조회는 라이브 컬럼 그대로 만든 SQLite 에 진짜 SQL 을 돌린다. 못 보는 것: 실제 손님의 내역(라이브 확인).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HelmetProvider } from 'react-helmet-async'
import { DEAL_SPEND_TYPES, dealDelta, dealTitle } from '@/shared/deal-history'
import { readDealHistory } from '@/features/points/api/deal-history'
import { EXCHANGE_PICKS, SEARCH_PICKS, loadSearchPicks } from '@/features/products/api/search-picks'
import { buildSearchFirstScreen } from '@/worker/utils/search-first-screen'
import { readCode } from '../helpers/source-text'

const get = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: vi.fn() } }))
vi.mock('@/utils/auth', async (orig) => ({ ...(await orig<object>()), isLoggedInSync: () => true }))
vi.mock('@/hooks/queries', async (orig) => ({ ...(await orig<object>()), useBalance: () => ({ data: 1200 }) }))
import MyDealHistoryPage from '@/pages/MyDealHistoryPage'
import SearchStates from '@/components/search/SearchStates'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const snap = JSON.parse(readFileSync('src/shared/db/live-schema.snapshot.json', 'utf-8')) as { tables: Record<string, string> }
const open = (tables: string[]) => {
  const db = new DatabaseSync(':memory:')
  for (const t of tables) db.exec(`CREATE TABLE ${t} (${snap.tables[t].split(',').map((c) => (c === 'id' ? 'id INTEGER PRIMARY KEY' : `"${c}"`)).join(',')})`)
  const d = { prepare: (sql: string) => { const s = (p: never[]) => ({ bind: (...q: never[]) => s(q), all: async () => ({ results: db.prepare(sql).all(...p) }), first: async () => db.prepare(sql).get(...p) ?? null }); return s([]) } }
  return { db, d: d as never }
}

/** 라이브에서 본 모양 그대로: [종류, amount, points_amount, 설명, payment_key]. */
const ROWS: Array<[string, number, number, string, string | null]> = [
  ['charge', 10000, 8500, '딜 8,500개 충전', 'pk_1'],
  ['charge', 10000, 8500, '딜 8,500개 충전', null], // 결제창만 열고 닫았다
  ['charge', 0, 50, '[광고리워드] 광고 시청 리워드 (+50딜)', null],
  ['donate', 7500, 7500, '공동구매: 홍대 돈가스 세트', null],
  ['refund', 1800, 1800, '공동구매 자동 환불 (주문 실패): 아메리카노(Hot)', null],
  ['cash_withdraw', 4700, 4700, '현금 환급 신청 — 딜 차감 (#1)', null],
  ['refund', 4700, 0, '환급 신청 반려 — 딜 되돌림 (#1)', null],
  ['referral_bonus_reversed', -100, -100, '추천 보너스 환불 회수', null],
  ['bucket_reclass', 0, 0, '버킷 재분류 2026-10-15', null],
  ['legacy_reconcile', 3000, 0, '정합 보정(출처 불명) 2026-08-31', null],
]
const seeded = () => {
  const { db, d } = open(['point_transactions'])
  ROWS.forEach((r, i) => db.prepare('INSERT INTO point_transactions (id,user_id,type,amount,points_amount,description,payment_key,created_at) VALUES (?,?,?,?,?,?,?,?)').run(i + 1, '3', ...r, '2026-12-20 00:00:00'))
  return d
}
type Row = { id: number; type: string; amount: number; points_amount: number; description: string }
const read = async (type = '') => { const r = await readDealHistory(seeded(), '3', type, 50, 0); return { rows: r.rows as Row[], total: r.total } }

describe('딜 내역: 무엇이 얼마나', () => {
  it('산 딜은 줄어든 것으로, 충전은 결제한 원화가 아니라 받은 딜로 읽는다', async () => {
    const { rows } = await read()
    const by = Object.fromEntries(rows.map((r) => [r.id, dealDelta(r)]))
    expect(by).toEqual({ 1: 8500, 3: 50, 4: -7500, 5: 1800, 6: -4700, 7: 4700, 8: -100, 10: 3000 })
  })
  it('결제하지 않은 충전과 장부 정리 줄은 손님에게 안 나오고, 개수도 같이 준다', async () => {
    const { rows, total } = await read()
    expect(rows.map((r) => r.id)).not.toContain(2); expect(rows.map((r) => r.id)).not.toContain(9)
    expect(total).toBe(rows.length)
  })
  it('받은 딜·쓴 딜로 가르면 화면 부호와 똑같이 갈리고 빠지는 줄이 없다', async () => {
    const [all, inn, out] = [await read(), await read('in'), await read('out')]
    expect(inn.rows.every((r) => dealDelta(r) > 0)).toBe(true); expect(out.rows.every((r) => dealDelta(r) < 0)).toBe(true)
    expect(inn.total + out.total).toBe(all.total); expect(out.total).toBe(3)
  })
  it('쓴 종류 목록은 정합 검사와 같다', () => {
    expect(readFileSync('src/worker/utils/ledger-integrity-checks.ts', 'utf8')).toContain(`"(${DEAL_SPEND_TYPES.map((t) => `'${t}'`).join(',')})"`)
  })
  it('운영자용 표식은 이름에서 빠진다', () => {
    const t = (i: number) => dealTitle({ type: ROWS[i][0], amount: ROWS[i][1], points_amount: ROWS[i][2], description: ROWS[i][3] })
    expect([t(3), t(4), t(5), t(9)]).toEqual(['홍대 돈가스 세트', '아메리카노(Hot) 구매 취소', '현금 환급 신청, 딜 차감', '잔액 보정'])
    expect(dealTitle({ type: 'refund', amount: 900, description: '[환불] 발급 실패 딜 복원 (order:GB-3-17)' })).toBe('발급 실패 딜 복원')
  })
  it('창구가 이 조회를 쓴다', () => { expect(readCode('src/features/points/api/points.routes.ts')).toContain('await readDealHistory(DB, userId,') })
})

const wrap = (el: React.ReactNode) => render(<HelmetProvider><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{el}</MemoryRouter></QueryClientProvider></HelmetProvider>)
describe('딜 내역 화면', () => {
  beforeEach(() => get.mockReset())
  it('산 줄은 -7,500딜 이고, 받은 딜을 누르면 그것만 달라고 한다', async () => {
    const rows = ROWS.slice(3, 5).map((r, i) => ({ id: i + 1, type: r[0], amount: r[1], points_amount: r[2], description: r[3], created_at: '2026-12-20 00:00:00' }))
    get.mockResolvedValue({ data: { success: true, data: rows, pagination: { total: 2 } } })
    wrap(<MyDealHistoryPage />)
    await screen.findByText('-7,500딜'); expect(screen.getByText('+1,800딜')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '받은 딜' }))
    await waitFor(() => expect(String(get.mock.lastCall?.[0])).toContain('type=in'))
  })
  it('내역이 없으면 고르는 칸도 없다', async () => {
    get.mockResolvedValue({ data: { success: true, data: [], pagination: { total: 0 } } })
    wrap(<MyDealHistoryPage />)
    await screen.findByText('거래 내역이 없어요')
    expect(screen.queryByRole('button', { name: '쓴 딜' })).toBeNull()
  })
})

describe('교환권만 찾는 화면', () => {
  it('교환권에서 결과가 나오는 말만, 이용권 말과 섞이지 않게', async () => {
    const { db, d } = open(['products', 'sellers', 'product_supply_meta'])
    db.exec(`INSERT INTO sellers (id,is_active,status) VALUES (9,1,'approved')`)
    const ins = db.prepare(`INSERT INTO products (id,name,restaurant_name,category,seller_id,is_active,status,price,deal_only) VALUES (?,?,?,?,9,1,'active',1000,?)`)
    ins.run(1, '스타벅스 라떼', '스타벅스', '커피/음료', 1); ins.run(2, '치킨 세트', '동네 치킨집', 'meal_voucher', 0); ins.run(3, '삼겹살 2인', '고깃집', 'meal_voucher', 0)
    expect((await loadSearchPicks(d, 'exchange')).map((k) => k.keyword)).toEqual(['스타벅스'])
    expect((await loadSearchPicks(d)).map((k) => k.keyword)).toEqual(['삼겹살'])
    expect(EXCHANGE_PICKS.some((k) => SEARCH_PICKS.includes(k))).toBe(false)
  })
  it('추천어 창구가 범위를 가르고, 두 답을 한 캐시에 섞지 않는다', () => {
    const r = readCode('src/features/products/api/products.routes.ts')
    expect(r).toContain("exchange ? 'search-picks-x1' : 'search-picks-v1'"); expect(r).toContain("c.req.query('scope') === 'exchange'")
  })
  it('화면은 교환권 추천어를 받아 오고, 안내 문구가 서버가 먼저 그린 것과 같다', async () => {
    get.mockReset(); get.mockResolvedValue({ data: { success: true, data: [{ keyword: '스타벅스' }] } }); localStorage.clear()
    wrap(<SearchStates loading={false} error="" query="" hasResults={false} scope="exchange" />)
    await screen.findByRole('button', { name: '스타벅스' })
    expect(get).toHaveBeenCalledWith('/api/search/popular?scope=exchange')
    const html = buildSearchFirstScreen('', '<div id="urdeal-loader" style="min-height:100dvh"></div>', 'n', true, '', 'exchange')
    expect(screen.getByText('브랜드나 메뉴 이름으로 찾을 수 있어요')).toBeTruthy(); expect(html).toContain('브랜드나 메뉴 이름으로 찾을 수 있어요')
    expect(html).toContain('placeholder="브랜드, 교환권 검색"'); expect(html).not.toContain('동네')
  })
})
