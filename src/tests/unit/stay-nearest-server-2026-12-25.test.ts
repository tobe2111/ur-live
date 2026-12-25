/** 🗓️ 고른 날이 모두 찼을 때 서버가 가까운 빈 날을 찾는다 (2026-12-25). 화면 쪽은 `stay-nearest-2026-12-25.test.tsx`. */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { nearestStays, roomNights } from '@/features/group-buy/api/stay-nights'
import { staysPublicRoutes } from '@/features/group-buy/api/stays-public.routes'
import { STAY_PERMIT_KEY } from '@/shared/stay-permit'
import type { StaySearchItem } from '@/shared/stays-list'
import { addYmd } from '@/shared/stay-day-prices'
import { stayYmd } from '@/shared/stays-early'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const D = (n: number) => addYmd(stayYmd(0), n)

function db() {
  const raw = new DatabaseSync(':memory:')
  raw.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, image_url TEXT, seller_id INT, dominant_color TEXT, price INT, original_price INT, slug TEXT, category TEXT, is_active INT, created_at TEXT);
    CREATE TABLE product_stay_info (product_id INT, property_type TEXT, star_rating INT, region_sido TEXT, region_sigungu TEXT, address TEXT, latitude REAL, longitude REAL, amenities TEXT, sale_mode TEXT, business_reg_number TEXT, permit_number TEXT);
    CREATE TABLE product_stay_rooms (id INTEGER PRIMARY KEY, product_id INT, is_active INT, base_guests INT, max_guests INT, extra_guest_fee INT, base_price_weekday INT, base_price_weekend INT, total_inventory INT);
    CREATE TABLE product_stay_calendar (room_id INT, stay_date TEXT, available_count INT, price_override INT, is_blocked INT);
    CREATE TABLE stay_booking_reviews (product_id INT, rating_overall REAL, is_visible INT);
    CREATE TABLE product_supply_meta (product_id INT, key TEXT, value TEXT);
    INSERT INTO products VALUES (7,'바다집','https://media.ur-team.com/a.webp',34,NULL,100000,120000,'sea','stay_voucher',1,'2026-12-01');
    INSERT INTO product_stay_info (product_id, region_sido, region_sigungu, address, sale_mode) VALUES (7,'부산시','영도구','부산시 영도구','date');
    INSERT INTO product_supply_meta VALUES (7,'${STAY_PERMIT_KEY.status}','verified');
    INSERT INTO product_stay_rooms VALUES (1,7,1,2,4,10000,100000,100000,1);`)
  const prep = (sql: string) => {
    let a: unknown[] = []
    const st = {
      bind: (...x: unknown[]) => { a = x; return st },
      all: async () => ({ results: raw.prepare(sql).all(...(a as never[])) }),
      first: async () => raw.prepare(sql).get(...(a as never[])) ?? null,
      run: async () => { const r = raw.prepare(sql).run(...(a as never[])); return { meta: { changes: Number(r.changes) } } },
    }
    return st
  }
  const DB = { prepare: prep, batch: async (xs: Array<{ run: () => unknown }>) => Promise.all(xs.map((x) => x.run())), exec: async (s: string) => raw.exec(s) }
  return { raw, DB: DB as unknown as D1Database }
}
const block = (raw: InstanceType<typeof DatabaseSync>, ...days: string[]) => days.forEach((d) => raw.prepare('INSERT INTO product_stay_calendar VALUES (1,?,0,NULL,0)').run(d))
const ask = async (DB: D1Database, q: string) => (await (await staysPublicRoutes.request(`/stays/search?${q}`, {}, { DB })).json()) as { data: StaySearchItem[]; nearest?: StaySearchItem[] }

describe('서버: 가까운 빈 날', () => {
  it('고른 날이 비면 그대로, 모두 차면 nearest 에 가장 가까운 날이 온다', async () => {
    const { raw, DB } = db()
    const q = `check_in=${D(3)}&check_out=${D(4)}&guests=2&sort=recent`
    const open = await ask(DB, q)
    expect(open.data.map((s) => s.id)).toEqual([7])
    expect(open.nearest).toBeUndefined()
    block(raw, D(2), D(3), D(4))
    const full = await ask(DB, q)
    expect(full.data).toEqual([])
    expect(full.nearest?.map((s) => [s.id, s.next_check_in, s.price_from])).toEqual([[7, D(5), 100000]])
  })
  it('같은 박수로 이어서 비어야 하고, 추가 인원 요금까지 넣은 한 밤 값이다', async () => {
    const { raw, DB } = db()
    block(raw, D(3), D(5))
    const r = await nearestStays(DB, [{ id: 7 }], D(3), D(5), 3)
    expect(r.map((s) => [s.next_check_in, s.price_from])).toEqual([[D(1), 110000]])
  })
  it('인원이 안 맞거나 날짜가 이상하면 아무것도 권하지 않는다', async () => {
    const { DB } = db()
    expect(await nearestStays(DB, [{ id: 7 }], D(3), D(4), 5)).toEqual([])
    expect(await nearestStays(DB, [{ id: 7 }], D(4), D(3), 2)).toEqual([])
  })
  it('지난 날은 팔 수 없는 밤이다', async () => {
    const { DB } = db()
    const n = await roomNights(DB, { id: 1, total_inventory: 1, base_price_weekday: 1, base_price_weekend: 1 }, D(-1), D(1), 2)
    expect(n.map((d) => d.available)).toEqual([0, 1])
  })
})

