/**
 * 🚀 '시작하기' 단계 판정 (2026-12-23) — 첫 손님이 쓰면 사라지고, QR 을 안 쓰는 가게(숙소·일반 상품)엔 안 뜬다.
 * 실제 SQL 을 메모리 DB 로 돌린다. 못 보는 것: 라이브 자료 분포(어드민 조회로 본다).
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import type { D1Database } from '@cloudflare/workers-types'
import { decideStartStep, loadStartSteps } from '@/features/seller/api/store-start-step'
import { stripComments } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const code = (p: string) => stripComments(readFileSync(p, 'utf-8'))

describe('① 시작하기 단계 판정 (실제 SQL)', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE sellers (id INTEGER); CREATE TABLE products (id INTEGER, seller_id INTEGER, is_active INTEGER, status TEXT, category TEXT);
    CREATE TABLE orders (id INTEGER, seller_id INTEGER, status TEXT); CREATE TABLE vouchers (order_id INTEGER, status TEXT, stay_booking_id INTEGER);
    INSERT INTO sellers VALUES (1),(2),(3),(4),(5),(6),(7),(8);
    INSERT INTO products VALUES (1,2,1,NULL,'meal_voucher'),(2,3,1,NULL,'etc_voucher'),(3,4,1,NULL,'meal_voucher'),(4,5,0,NULL,'stay_voucher'),(5,6,1,NULL,'food'),(6,7,0,'DELETED','stay_voucher'),(7,8,1,NULL,'stay_voucher');
    INSERT INTO orders VALUES (30,3,'PAID'),(40,4,'DONE'),(80,8,'PAID');
    INSERT INTO vouchers VALUES (30,'unused',NULL),(40,'used',NULL),(40,'unused',NULL),(80,'unused',9);`)
  const D1 = { prepare: (sql: string) => ({ bind: (...a: number[]) => ({ all: async () => ({ results: db.prepare(sql).all(...a) }) }) }) } as unknown as D1Database
  it('올린 것 없음 1 · 올렸는데 안 팔림 2 · 팔렸는데 안 씀 3 · 한 번이라도 씀 → 원래 화면', async () => {
    const m = await loadStartSteps(D1, [1, 2, 3, 4])
    expect([1, 2, 3, 4].map((i) => m.get(i))).toEqual([1, 2, 3, null])
  })
  it('숙소(준비 중 포함) · 일반 상품 · 숙소 예약이 팔린 가게는 원래 화면, 지운 상품은 없는 것과 같다', async () => {
    const m = await loadStartSteps(D1, [5, 6, 7, 8])
    expect([5, 6, 7, 8].map((i) => m.get(i))).toEqual([null, null, 1, null])
  })
  it('쓴 이용권이 있으면 나머지가 무엇이든 끝난 것이다', () => expect(decideStartStep({ used: 1, waiting: 1, qr_live: 1, other: 1 })).toBeNull())
  it('못 구하면 원래 화면으로 — 요약 전체를 실패시키지 않는다', () => {
    const s = code('src/features/seller/api/seller-operators.routes.ts')
    expect(s).toMatch(/loadStartSteps\(c\.env\.DB, ids\)\.catch\(/)
    expect(s).toContain('start_step: startSteps.get(s.seller_id) ?? null')
  })
})

