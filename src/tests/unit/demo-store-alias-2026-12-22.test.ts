/**
 * 🙈 시범 상품에 실제 가게의 상호, 번지, 전화를 쓰지 않는다 (2026-12-22 대표 "모두 고쳐줘").
 *   진짜 SQLite 로 판정한다. ⚠️ 못 막는 것: 사진 속 간판 · 라이브 D1 의 실제 행(배포 뒤 매시 25분 회차가 돈 다음 확인).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { areaOf, demoAliasName, demoSrcSql, hideDemoStores, maskStoreName } from '@/worker/utils/demo-store-alias'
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

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, slug TEXT, seller_id INTEGER, category TEXT, name TEXT, price INTEGER, is_active INTEGER DEFAULT 1, restaurant_name TEXT, restaurant_address TEXT,
      restaurant_phone TEXT, restaurant_lat REAL, restaurant_lng REAL, description TEXT, long_description TEXT, updated_at TEXT);
    CREATE TABLE product_supply_meta (product_id INTEGER, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY (product_id, key));
    CREATE TABLE product_stay_info (product_id INTEGER, address TEXT, address_detail TEXT, latitude REAL, longitude REAL);
    CREATE TABLE product_stay_rooms (id INTEGER PRIMARY KEY, product_id INTEGER, name TEXT, base_price_weekday INTEGER, is_active INTEGER DEFAULT 1);
    CREATE TABLE product_stay_calendar (id INTEGER PRIMARY KEY, room_id INTEGER, product_id INTEGER);
    INSERT INTO products (id,slug,seller_id,category,name,restaurant_name,restaurant_address,restaurant_phone,restaurant_lat,restaurant_lng,long_description) VALUES
      (1,'demo-deal-1',NULL,'meal_voucher','소금빵 5개','가나다빵집','부산 연제구 중앙천로39번길 13','010-0000-0000',35.17828,129.08184,'가나다빵집은 매일 굽는 곳이에요.'),
      (2,NULL,34,'stay_voucher','1박','실제숙소','부산 영도구 목련길 48','051-000-0000',35.1,129.1,'실제숙소는 좋아요.'),
      (3,'demo-stay-1',NULL,'stay_voucher','1박','라마바호텔','경북 경주시 보문로 1','054-000-0000',35.84001,129.28123,NULL),
      (4,'demo-stay-2',NULL,'stay_voucher','1박','사아자호텔','경북 경주시 보문로 9','054-000-0001',35.84101,129.28223,NULL);
    INSERT INTO product_supply_meta VALUES (1,'demo_biz','베이커리',NULL);
    INSERT INTO product_stay_info VALUES (3,'경북 경주시 보문로 1','2층',35.84001,129.28123);
  `)
})

describe('실제 가게 정보 가리기', () => {
  it('① 상호, 번지, 전화, 정확한 위치, 소개 글이 모두 바뀐다', async () => {
    expect(await hideDemoStores(D1())).toBe(3)
    expect(P(1)).toMatchObject({ restaurant_name: '연제구 베이커리', restaurant_address: '부산 연제구', restaurant_phone: null, restaurant_lat: 35.178, restaurant_lng: 129.082, long_description: '이 가게는 매일 굽는 곳이에요.' })
    expect(db.prepare('SELECT * FROM product_stay_info').get()).toMatchObject({ address: '경북 경주시', address_detail: null, latitude: 35.84 })
  })
  it('② 진짜 매장은 건드리지 않는다', async () => {
    const before = P(2)
    await hideDemoStores(D1())
    expect(P(2)).toEqual(before)
  })
  it('③ 두 번째는 할 일이 없고, 누가 실제 상호를 다시 쓰면 또 가린다', async () => {
    await hideDemoStores(D1())
    expect(await hideDemoStores(D1())).toBe(0)
    db.exec(`UPDATE products SET restaurant_name = '새가게', restaurant_address = '부산 남구 용소로 1', restaurant_phone = '051' WHERE id = 1`)
    expect(await hideDemoStores(D1(), { onlyId: 1 })).toBe(1)
    expect(P(1)).toMatchObject({ restaurant_name: '남구 베이커리', restaurant_phone: null })
  })
  it('④ 원본은 남아 사진 수리와 중복 검사가 쓴다', async () => {
    await hideDemoStores(D1())
    const r = db.prepare(`SELECT ${demoSrcSql('restaurant_name')} AS n, ${demoSrcSql('restaurant_address')} AS a FROM products p WHERE p.id = 1`).get()
    expect(r).toEqual({ n: '가나다빵집', a: '부산 연제구 중앙천로39번길 13' })
    expect(await findExistingStay(D1(), '라마바호텔')).toBe(3)
  })
  it('⑤ 화면 이름이 같아진 서로 다른 숙소를 한 상품으로 합치지 않는다', async () => {
    await hideDemoStores(D1())
    expect(P(3).restaurant_name).toBe(P(4).restaurant_name)
    expect(await mergeDuplicateDemoStays(D1())).toBe(0)
  })
  it('⑥ 이름과 글 규칙', () => {
    expect(areaOf('경기 성남시 분당구 판교로 1')).toEqual({ area: '경기 성남시 분당구', gu: '분당구' })
    expect(areaOf(null)).toEqual({ area: '', gu: '' })
    expect(demoAliasName('서울 종로구 종로 1', 'meal_voucher', '쌀국수')).toBe('종로구 쌀국수 전문점')
    expect(demoAliasName('서울 종로구 종로 1', 'beauty_voucher', null)).toBe('종로구 뷰티샵')
    expect(maskStoreName('별밤을 찾는 분, 별밤이에요', '별밤')).toBe('이 가게를 찾는 분, 이 가게예요')
  })
})

describe('배선', () => {
  it('매시간 회차, 새로 만들 때, 다른 가게로 바꿀 때 가린다', () => {
    for (const p of ['src/worker/cron/demo-image-rehost.ts', 'src/worker/cron/demo-store-swap.ts', 'src/features/admin/api/admin-products.routes.ts', 'src/features/admin/api/admin-stays.routes.ts'])
      expect(code(p), p).toMatch(/await hideDemoStores\(DB/)
  })
  it('사진 수리가 전화번호를 다시 채워 넣지 않는다', () => {
    expect(code('src/worker/cron/demo-image-rehost.ts')).not.toMatch(/SET restaurant_phone/)
  })
  it('실제 가게의 카카오 페이지로 잇지 않는다', () => {
    expect(code('src/features/group-buy/api/detail-meta-enrich.ts')).toMatch(/demo_alias \? null : normalizeKakaoPlaceUrl/)
    expect(code('src/features/group-buy/api/stays-public.routes.ts')).toMatch(/demo_alias \? null/)
  })
})
