/**
 * ⭐ 손님에게 보이는 후기 수, 별점, 구매 수는 실제 손님 기록만 센다 (2026-12-22 대표 "교환권 가짜 후기부터 모두 고쳐줘").
 *   2026-11-26 에 끈 숫자가 배포마다 되살아났다. DB 정비가 숨긴 후기까지 세고 구매 수를 후기 × 3 으로 채웠기 때문이다.
 *   그래서 실제 SQL 을 메모리 DB 에서 돌려 본다. ⚠️ 못 막는 것: 어드민이 손으로 넣는 구매 수(어드민 상품 수정).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { REVIEW_TRIGGER_REPAIRS, SYNC_REVIEW_NUMBERS_SQL, SYNC_SOLD_NUMBERS_SQL, syncRealSocialProof } from '@/worker/utils/real-social-proof'
import { stripComments } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const ROOT = resolve(__dirname, '../../..')
const read = (p: string) => stripComments(readFileSync(resolve(ROOT, p), 'utf-8'))
type Row = { review_count: number; avg_rating: number; sold_count: number }

let db: InstanceType<typeof DatabaseSync>
const product = (id: number) => db.prepare('SELECT review_count, avg_rating, sold_count FROM products WHERE id = ?').get(id) as unknown as Row
const D1 = { prepare: (sql: string) => ({ run: async () => ({ meta: { changes: Number(db.prepare(sql).run().changes) } }) }) } as never

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, seller_id INTEGER, review_count INTEGER, avg_rating REAL, sold_count INTEGER, updated_at TEXT);
    CREATE TABLE product_reviews (id INTEGER PRIMARY KEY, product_id INTEGER, rating INTEGER, is_visible INTEGER DEFAULT 1, is_generated INTEGER DEFAULT 0, created_at TEXT);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, status TEXT);
    CREATE TABLE order_items (order_id INTEGER, product_id INTEGER, quantity INTEGER);
    CREATE INDEX idx_product_reviews_product ON product_reviews(product_id, is_visible, created_at DESC);
    CREATE INDEX idx_product_reviews_real_created ON product_reviews(created_at DESC) WHERE COALESCE(is_generated,0) = 0;
    INSERT INTO products VALUES (1,NULL,25,4.6,75,NULL),(2,NULL,2,5,6,NULL),(3,9,0,0,40,NULL),(4,NULL,0,4.7,0,NULL);
    INSERT INTO orders VALUES (1,'DONE'),(2,'CANCELLED'),(3,'paid');
    INSERT INTO order_items VALUES (1,1,2),(2,1,5),(3,1,1);
  `)
  const add = db.prepare('INSERT INTO product_reviews (product_id, rating, is_visible, is_generated) VALUES (?,?,?,?)')
  for (let i = 0; i < 25; i++) add.run(1, 5, 1, 1)
  add.run(2, 4, 1, 0); add.run(2, 5, 1, 1); add.run(2, 1, 0, 0)
  for (const r of REVIEW_TRIGGER_REPAIRS) db.exec(r.sql)
})

describe('실제 손님 기록만 센다', () => {
  it('① 만든 후기만 있던 교환권은 후기 0, 별점 0, 구매 수는 결제된 수량만', async () => {
    expect(await syncRealSocialProof(D1)).toEqual({ reviews: 3, sold: 2 })
    expect(product(1)).toEqual({ review_count: 0, avg_rating: 0, sold_count: 3 })
  })
  it('② 실제 후기는 남고, 만든 것과 가린 것은 빠진다', async () => {
    await syncRealSocialProof(D1)
    expect(product(2)).toEqual({ review_count: 1, avg_rating: 4, sold_count: 0 })
  })
  it('③ 판매자 상품의 구매 수는 건드리지 않는다', async () => {
    await syncRealSocialProof(D1)
    expect(product(3).sold_count).toBe(40)
  })
  it('④ 두 번째는 할 일이 없다(매시간 도는 자리)', async () => {
    await syncRealSocialProof(D1)
    expect(await syncRealSocialProof(D1)).toEqual({ reviews: 0, sold: 0 })
  })
  it('⑤ 트리거도 같은 규칙이다. 만든 후기가 들어와도 숫자가 안 오르고, 가리면 내려간다', async () => {
    await syncRealSocialProof(D1)
    db.exec('INSERT INTO product_reviews (product_id, rating, is_generated) VALUES (1,5,1)')
    expect(product(1)).toEqual({ review_count: 0, avg_rating: 0, sold_count: 3 })
    db.exec('INSERT INTO product_reviews (product_id, rating) VALUES (1,3)')
    expect(product(1)).toEqual({ review_count: 1, avg_rating: 3, sold_count: 3 })
    db.exec('UPDATE product_reviews SET is_visible = 0 WHERE product_id = 1 AND COALESCE(is_generated,0) = 0')
    expect(product(1).review_count).toBe(0)
    db.exec('DELETE FROM product_reviews WHERE product_id = 2 AND rating = 4')
    expect(product(2).review_count).toBe(0)
  })
  it('⑥ 매시간 돌아도 후기 표 전체를 훑지 않는다', () => {
    const plan = (db.prepare(`EXPLAIN QUERY PLAN ${SYNC_REVIEW_NUMBERS_SQL}`).all() as Array<{ detail: string }>).map((r) => r.detail)
    expect(plan.filter((d) => /SCAN (r|product_reviews)\b/.test(d) && !/USING .*INDEX/.test(d))).toEqual([])
  })
})

describe('되살아나던 길', () => {
  it('⑦ DB 정비가 이 규칙을 쓰고, 구매 수를 후기로 부풀리지 않는다', () => {
    const src = read('src/worker/routes/repair-schema/column-repairs.ts')
    expect(src).toContain('...REVIEW_TRIGGER_REPAIRS')
    expect(src).toContain('sql: SYNC_REVIEW_NUMBERS_SQL')
    expect(src).toContain('sql: SYNC_SOLD_NUMBERS_SQL')
    expect(src).not.toMatch(/product_reviews[^`]*\* 3/)
    expect(SYNC_SOLD_NUMBERS_SQL).toContain('seller_id IS NULL')
  })
  it('⑧ 매시간 cron 이 맞춘다', () => {
    expect(read('src/worker/cron/auto-seed-reviews.ts')).toContain('syncRealSocialProof(env.DB)')
  })
  it('⑨ 만든 후기를 넣는 코드는 꺼진 시범 생성기 하나뿐이다', () => {
    const walk = (dir: string): string[] => readdirSync(resolve(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? (e.name === 'tests' ? [] : walk(join(dir, e.name))) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [])
    const makers = walk('src').filter((f) => /INSERT INTO product_reviews[^`]*is_generated/.test(read(f)))
    expect(makers).toEqual(['src/worker/utils/demo-review-generator.ts'])
    expect(existsSync(resolve(ROOT, 'src/worker/utils/auto-seed-fake-reviews.ts'))).toBe(false)
  })
  it('⑩ 상품 상세 후기 목록, 개수, 요약이 전부 실제 후기만 읽는다', () => {
    const src = read('src/features/reviews/api/reviews.routes.ts')
    expect((src.match(/product_id = \? AND \$\{realReviewSql\(/g) || []).length).toBeGreaterThanOrEqual(4)
    expect(src).not.toMatch(/product_id = \? AND (r\.)?is_visible = 1/)
    expect(src).not.toMatch(/sold_count/)
  })
})
