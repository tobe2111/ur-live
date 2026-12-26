/**
 * 🧩 에이전시 화면 합치기 (2026-12-26 대표 *"오늘 매출, 판매 알림, 수익 이 3가지 합칠 수 있지 않아?"* ·
 *   *"합칠 수 있는건 최대한 합쳐줘. 페이지랑 버튼 수가 많은게 중요한 건 절대 아니야"*).
 *
 * 지키는 것: ① 에이전시 구역의 줄은 할 일(있을 때만) · 매출과 수익 · 에이전시 관리뿐이다 ② 모든 매장을 한 번에 보는 창구도
 *   이 직원이 맡은 매장만 준다 ③ 합친 금액 = 매장별 금액의 합 ④ 한 번에 산 여러 장은 한 줄이다.
 * ⚠️ 못 보는 것: 순서와 간격이 보기 좋은지(그려서 볼 것).
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readCode } from '../helpers/source-text'
import { agencyStoreSales } from '@/features/agency-console/api/channel-sales'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

function world() {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, seller_id INTEGER, name TEXT, price INTEGER);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, seller_id INTEGER, created_at TEXT, order_kind TEXT, status TEXT);
    CREATE TABLE vouchers (id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, seller_id INTEGER, status TEXT, applied_price INTEGER, used_at TEXT, created_at TEXT, is_experience INTEGER DEFAULT 0);
    CREATE TABLE agency_product_periods (id INTEGER PRIMARY KEY, product_id INTEGER, seller_id INTEGER, agency_id INTEGER, started_at TEXT, ended_at TEXT);
    CREATE TABLE agency_share_terms (id INTEGER PRIMARY KEY, seller_id INTEGER, agency_id INTEGER, pct REAL, effective_from TEXT);
    INSERT INTO products VALUES (1, 10, '가', 1000), (2, 20, '나', 5000), (3, 30, '남의 매장', 9000);
    INSERT INTO agency_product_periods (product_id, seller_id, agency_id, started_at) VALUES (1,10,7,'2026-01-01 00:00:00'),(2,20,7,'2026-01-01 00:00:00'),(3,30,7,'2026-01-01 00:00:00');
    INSERT INTO orders VALUES (1,10,'2026-02-01 00:00:00','voucher','PAID'),(2,20,'2026-02-02 00:00:00','voucher','PAID'),(3,30,'2026-02-03 00:00:00','voucher','PAID');
    INSERT INTO vouchers (id, order_id, product_id, seller_id, status, applied_price) VALUES (1,1,1,10,'unused',1000),(2,1,1,10,'unused',1000),(3,1,1,10,'refunded',1000),(4,2,2,20,'used',5000),(5,3,3,30,'used',9000);
  `)
  const DB = { prepare: (sql: string) => {
    const st = db.prepare(sql); let args: never[] = []
    const api = { bind: (...a: unknown[]) => { args = a as never[]; return api }, first: async () => st.get(...args) ?? null, all: async () => ({ results: st.all(...args) }), run: async () => st.run(...args) }
    return api
  } } as unknown as D1Database
  return DB
}

describe('① 줄 수', () => {
  it('에이전시 구역 = 할 일(있을 때만) · 매출과 수익 · 에이전시 관리', () => {
    const rows = (f: string) => [...readCode(`src/pages/agency-console/${f}.tsx`).matchAll(/<ListRow\b[\s\S]*?label="([^"]+)"/g)].map((m) => m[1])
    expect(rows('AgencyStoresPanel')).toEqual(['맡김 요청', '매출과 수익'])
    expect(rows('AgencySection').filter((l) => l !== '에이전시 로그아웃')).toEqual(['에이전시 관리'])
    expect(rows('AgencyStorePlate')).toEqual([])
    expect(rows('AgencyMyPage')).not.toContain('비밀번호 바꾸기')
  })
})

describe('②③④ 모든 매장 한 번에', () => {
  const scope = { sql: 'SELECT ? UNION SELECT ?', binds: [10, 20] }
  it('맡은 매장만 · 합 = 매장별 합 · 한 주문은 한 줄, 환불된 장은 따로', async () => {
    const DB = world()
    const all = await agencyStoreSales(DB, scope, 7, 'all')
    const [a, b] = [await agencyStoreSales(DB, 10, 7, 'all'), await agencyStoreSales(DB, 20, 7, 'all')]
    expect(all.items.map((i) => [i.sellerId, i.qty, i.price, i.status])).toEqual([[20, 1, 5000, 'used'], [10, 1, 1000, 'refunded'], [10, 2, 2000, 'unused']])
    expect(all.summary.revenue).toBe(a.summary.revenue + b.summary.revenue)
    expect(all.summary.sold).toBe(a.summary.sold + b.summary.sold)
    expect(all.share.pct).toBeNull() // 매장마다 % 가 다르다 — 하나로 말하지 않는다
  })
  it('🔴 라우트가 직원이 볼 수 있는 매장 범위를 넘긴다', () => {
    expect(readCode('src/features/agency-console/api/agency-store-sales.ts')).toContain('agencyStoreSales(c.env.DB, activeStoreScopeSql(me.staffId, me.agencyId, MAX_STORES), me.agencyId')
  })
})

describe('다크에서 보인다', () => {
  // 🩸 고르는 칸(`Select`)은 버튼이라 전역 `.dark input` 이 글자를 희게 바꿔 주지 않는다. 어두운 바탕에 검은 글자였다.
  it('마이 안 입력칸은 바탕과 글자를 함께 바꾼다', async () => {
    const { panelInputCls } = await import('@/pages/agency-console/AgencyAuthShell')
    expect(panelInputCls).toContain('dark:bg-['); expect(panelInputCls).toMatch(/(^| )dark:text-white( |$)/)
  })
})

describe('첫 화면이 안 밀린다', () => {
  // 🩸 2026-12-27 라이브 실측: 판매 알림 줄을 합친 뒤에도 예약은 줄 둘 몫이라 마이가 올 때마다 30~48px 딸려 올라갔다.
  it('불러오는 모양의 줄 수와 예약 높이가 판의 실제 줄 수와 같다', () => {
    const plate = readCode('src/pages/agency-console/AgencyStorePlate.tsx'), panel = readCode('src/pages/agency-console/AgencyStoresPanel.tsx')
    const rowCount = (plate.slice(plate.indexOf('ur-my-flat')).split('</div>')[0].match(/<[A-Z]\w+/g) ?? []).length
    expect(rowCount).toBeGreaterThan(0)
    const loading = panel.slice(panel.indexOf('agency-plate-loading')).split(') : picked')[0]
    expect((loading.match(/mt-5 h-6/g) ?? []).length).toBe(rowCount); expect(loading).not.toContain('.map(')
    expect(Number(panel.match(/PLATE_FIRST_PX = (\d+)/)?.[1])).toBe(108 + 48 * rowCount)
  })
})
