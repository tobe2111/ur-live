/**
 * 🏪 시범 상품은 실제 상호로 되돌리고 전화만 숨긴다 (2026-12-22 대표 "2").
 *   진짜 SQLite 로 판정한다. ⚠️ 못 막는 것: 사진 속 간판 · 라이브 D1 의 실제 행(배포 뒤 매시 25분 회차가 돈 다음 확인).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { demoSrcSql, restoreDemoStores } from '@/worker/utils/demo-store-alias'
import { findExistingStay, mergeDuplicateDemoStays } from '@/features/admin/api/admin-stays/dedupe-demo-stays'
import { stripComments } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const code = (p: string) => stripComments(readFileSync(p, 'utf8'))
let db: InstanceType<typeof DatabaseSync>
type Stmt = { run: () => Promise<{ meta: { changes: number } }> }
const D1 = () => ({
  prepare(sql: string) {
    let args: unknown[] = []
    const api = {
      bind(...v: unknown[]) { args = v; return api },
      async all() { return { results: db.prepare(sql).all(...(args as never[])) } },
      async first() { return db.prepare(sql).get(...(args as never[])) ?? null },
      async run() { return { meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } } },
    }
    return api
  },
  async batch(s: Stmt[]) { const out = []; for (const x of s) out.push(await x.run()); return out },
}) as never
const P = (id: number) => db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>

const meta = (id: number) => (db.prepare('SELECT key FROM product_supply_meta WHERE product_id = ? ORDER BY key').all(id) as { key: string }[]).map((r) => r.key)
const phone = (id: number) => (db.prepare("SELECT value FROM product_supply_meta WHERE product_id = ? AND key = 'demo_src_phone'").get(id) as { value: string } | undefined)?.value

// 1·3·4 = 지금 라이브와 같은 가려진 상태 · 2 = 진짜 매장 · 5 = 방금 만든 시범 상품(실제 상호 + 전화)
beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, slug TEXT, seller_id INTEGER, category TEXT, name TEXT, price INTEGER, is_active INTEGER DEFAULT 1, restaurant_name TEXT, restaurant_address TEXT,
      restaurant_phone TEXT, restaurant_lat REAL, restaurant_lng REAL, updated_at TEXT);
    CREATE TABLE product_supply_meta (product_id INTEGER, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY (product_id, key));
    CREATE TABLE product_stay_info (product_id INTEGER, address TEXT, latitude REAL, longitude REAL);
    CREATE TABLE product_stay_rooms (id INTEGER PRIMARY KEY, product_id INTEGER, name TEXT, base_price_weekday INTEGER, is_active INTEGER DEFAULT 1);
    CREATE TABLE product_stay_calendar (id INTEGER PRIMARY KEY, room_id INTEGER, product_id INTEGER);
    INSERT INTO products (id,slug,seller_id,category,name,restaurant_name,restaurant_address,restaurant_phone,restaurant_lat,restaurant_lng) VALUES
      (1,'demo-deal-1',NULL,'meal_voucher','소금빵 5개','연제구 베이커리','부산 연제구',NULL,35.178,129.082),
      (2,NULL,34,'stay_voucher','1박','실제숙소','부산 영도구 목련길 48','051-000-0000',35.1,129.1),
      (3,'demo-stay-1',NULL,'stay_voucher','1박','경주시 숙소','경북 경주시',NULL,35.84,129.281),
      (4,'demo-stay-2',NULL,'stay_voucher','1박','경주시 숙소','경북 경주시',NULL,35.841,129.282),
      (5,'demo-deal-5',NULL,'meal_voucher','국밥','마바국밥','부산 남구 용소로 1','010-1111-2222',35.13,129.09);
    INSERT INTO product_stay_info VALUES (3,'경북 경주시',35.84,129.281);
  `)
  const keep = (id: number, m: Record<string, string>) => Object.entries(m).forEach(([k, v]) => db.prepare('INSERT INTO product_supply_meta VALUES (?,?,?,NULL)').run(id, k, v))
  keep(1, { demo_biz: '베이커리', demo_alias: '연제구 베이커리', demo_src_name: '가나다빵집', demo_src_addr: '부산 연제구 중앙천로39번길 13', demo_src_phone: '010-0000-0000', demo_src_lat: '35.17828', demo_src_lng: '129.08184' })
  keep(3, { demo_alias: '경주시 숙소', demo_src_name: '라마바호텔', demo_src_addr: '경북 경주시 보문로 1', demo_src_lat: '35.84001', demo_src_lng: '129.28123' })
  keep(4, { demo_alias: '경주시 숙소', demo_src_name: '사아자호텔', demo_src_addr: '경북 경주시 보문로 9', demo_src_lat: '35.84101', demo_src_lng: '129.28223' })
})

describe('실제 상호로 되돌리기', () => {
  it('① 이름, 주소, 위치가 원래대로. 전화는 계속 빈칸이고 원본은 남는다', async () => {
    expect(await restoreDemoStores(D1())).toBe(3)
    expect(P(1)).toMatchObject({ restaurant_name: '가나다빵집', restaurant_address: '부산 연제구 중앙천로39번길 13', restaurant_phone: null, restaurant_lat: 35.17828, restaurant_lng: 129.08184 })
    expect(phone(1)).toBe('010-0000-0000')
    expect(meta(1)).toEqual(['demo_biz', 'demo_src_phone'])
    expect(db.prepare('SELECT * FROM product_stay_info').get()).toMatchObject({ address: '경북 경주시 보문로 1', latitude: 35.84001 })
  })
  it('② 진짜 매장은 전화까지 그대로', async () => {
    const before = P(2); await restoreDemoStores(D1()); expect(P(2)).toEqual(before)
  })
  it('③ 새로 만든 시범 상품은 상호를 지어내지 않고 전화만 숨긴다', async () => {
    await restoreDemoStores(D1())
    expect(P(5)).toMatchObject({ restaurant_name: '마바국밥', restaurant_address: '부산 남구 용소로 1', restaurant_phone: null })
    expect(phone(5)).toBe('010-1111-2222')
  })
  it('④ 두 번째는 할 일이 없고, 그 사이 바뀐 상호는 덮지 않는다', async () => {
    db.exec("UPDATE products SET restaurant_name = '새가게' WHERE id = 1")
    expect(await restoreDemoStores(D1())).toBe(2)
    expect(P(1).restaurant_name).toBe('새가게')
    expect(await restoreDemoStores(D1())).toBe(0)
  })
  it('⑤ 되돌리기 전에도 뒤에도 원래 상호로 찾고, 서로 다른 숙소를 합치지 않는다', async () => {
    const src = () => db.prepare(`SELECT ${demoSrcSql('restaurant_name')} AS n FROM products p WHERE p.id = 1`).get()
    expect(await mergeDuplicateDemoStays(D1())).toBe(0)
    expect(src()).toEqual({ n: '가나다빵집' })
    await restoreDemoStores(D1())
    expect(src()).toEqual({ n: '가나다빵집' })
    expect(await findExistingStay(D1(), '라마바호텔')).toBe(3)
    expect(await mergeDuplicateDemoStays(D1())).toBe(0)
  })
})

describe('배선', () => {
  it('매시간 회차와 새로 만들 때 부른다', () => {
    for (const p of ['src/worker/cron/demo-image-rehost.ts', 'src/features/admin/api/admin-products.routes.ts', 'src/features/admin/api/admin-stays.routes.ts'])
      expect(code(p), p).toMatch(/await restoreDemoStores\(DB/)
  })
  it('사진 수리가 전화번호를 다시 채워 넣지 않는다', () => {
    expect(code('src/worker/cron/demo-image-rehost.ts')).not.toMatch(/SET restaurant_phone/)
  })
})
