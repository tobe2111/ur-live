/**
 * 🧹 2026-12-14 가짜 정산 없애기 — 대표 "정산 건은 다 가짜야 없애줘. 달빛한스푼, 홍대돈까스 모두."
 *  ① 매장 14: 지급 대기 15,200 → 0 · cancelled, 원장 순액 0, 다음 정산 생성 때 되살아나지 않는다(순액 − 대기 = 0).
 *  ② 매장 26: 남은 받을 돈이 있으면 0 으로. 음수(중개 몫 차감)면 건드리지 않는다.
 *  ③ 멱등 · 이름이 다르면 안 함 · 승인된 지급 행이 있으면 안 함 · 다른 매장 무영향.
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { voidTestStoreSettlements } from '@/worker/routes/repair-schema/void-test-store-settlements'
import { getLedgerReceivable } from '@/worker/utils/ledger'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

function d1(db: InstanceType<typeof DatabaseSync>) {
  return {
    prepare(sql: string) {
      let args: unknown[] = []
      const st = {
        bind: (...a: unknown[]) => { args = a; return st },
        first: async () => (db.prepare(sql).get(...(args as never[])) ?? null),
        all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
        run: async () => { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } } },
      }
      return st
    },
    batch: async (sts: Array<{ run: () => Promise<unknown> }>) => Promise.all(sts.map((s) => s.run())),
  } as unknown as D1Database
}

function fixture(opts: { name14?: string; approved14?: boolean; credit26?: number } = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE ledger_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, event_type TEXT NOT NULL, reference_id TEXT NOT NULL, amount INTEGER NOT NULL,
      debit_account TEXT NOT NULL, credit_account TEXT NOT NULL, fee_amount INTEGER DEFAULT 0, fee_account TEXT, metadata TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE payouts (id INTEGER PRIMARY KEY, payee_type TEXT, payee_id TEXT, amount INTEGER CHECK (amount > 0), status TEXT, admin_memo TEXT);
    CREATE TABLE sellers (id INTEGER PRIMARY KEY, name TEXT, business_name TEXT);`)
  const L = db.prepare('INSERT INTO ledger_entries (event_type, reference_id, amount, debit_account, credit_account, fee_amount) VALUES (?, ?, ?, ?, ?, ?)')
  L.run('voucher_used', 'voucher:3', 7125, 'platform:escrow', 'merchant:14', 0)
  L.run('voucher_used', 'voucher:5', 7125, 'platform:escrow', 'merchant:14', 0)
  L.run('voucher_used', 'voucher:2', 950, 'platform:escrow', 'merchant:14', 0)
  L.run('broker_share', 'GB-1', 620, 'seller:26', 'influencer:3', 0)
  if (opts.credit26) L.run('voucher_used', 'voucher:9', opts.credit26, 'platform:escrow', 'merchant:26', 0)
  L.run('voucher_used', 'voucher:77', 30000, 'platform:escrow', 'merchant:30', 0)
  db.prepare('INSERT INTO sellers VALUES (?, ?, ?)').run(14, opts.name14 ?? '홍대 돈까스', opts.name14 ? null : '홍대(돈까스)')
  db.prepare('INSERT INTO sellers VALUES (?, ?, ?)').run(26, '달빛 한스푼', null)
  db.prepare('INSERT INTO sellers VALUES (?, ?, ?)').run(30, '진짜가게', null)
  db.exec(`INSERT INTO payouts VALUES (1, 'store_owner', '14', 15200, 'pending', NULL), (9, 'store_owner', '30', 30000, 'pending', NULL);`)
  if (opts.approved14) db.exec(`INSERT INTO payouts VALUES (2, 'store_owner', '14', 5000, 'approved', NULL);`)
  return { db, D: d1(db) }
}

const payout = (db: InstanceType<typeof DatabaseSync>, id: number) => db.prepare('SELECT amount, status FROM payouts WHERE id = ?').get(id) as { amount: number; status: string }

describe('가짜 정산 없애기', () => {
  it('매장 14 지급 대기 15,200원이 0 · cancelled, 원장 순액 0', async () => {
    const { db, D } = fixture()
    const r = await voidTestStoreSettlements(D)
    expect(r.find((x) => x.store === 14)).toMatchObject({ status: 'done', voided: 15200 })
    expect(payout(db, 1)).toEqual({ amount: 15200, status: 'cancelled' })
    expect(await getLedgerReceivable(D, 'seller:14')).toBe(0)
  })

  it('매장 26: 받을 돈이 있으면 0 으로, 음수면 그대로', async () => {
    const a = fixture({ credit26: 9500 })
    await voidTestStoreSettlements(a.D)
    expect(await getLedgerReceivable(a.D, 'seller:26')).toBe(0)
    const b = fixture()
    const r = await voidTestStoreSettlements(b.D)
    expect(r.find((x) => x.store === 26)).toMatchObject({ status: 'nothing', voided: 0 })
    expect(await getLedgerReceivable(b.D, 'seller:26')).toBe(-620)
  })

  it('두 번 돌려도 한 번만 한다 · 다른 매장은 그대로', async () => {
    const { db, D } = fixture({ credit26: 9500 })
    await voidTestStoreSettlements(D)
    const n = (db.prepare('SELECT COUNT(*) c FROM ledger_entries').get() as { c: number }).c
    const r2 = await voidTestStoreSettlements(D)
    expect(r2.every((x) => x.voided === 0)).toBe(true)
    expect((db.prepare('SELECT COUNT(*) c FROM ledger_entries').get() as { c: number }).c).toBe(n)
    expect(payout(db, 9)).toEqual({ amount: 30000, status: 'pending' })
    expect(await getLedgerReceivable(D, 'seller:30')).toBe(30000)
  })

  it('끝난 뒤 새로 생긴 지급 대기는 건드리지 않는다', async () => {
    const { db, D } = fixture()
    await voidTestStoreSettlements(D)
    db.exec(`INSERT INTO payouts VALUES (5, 'store_owner', '14', 9000, 'pending', NULL)`)
    await voidTestStoreSettlements(D)
    expect(payout(db, 5)).toEqual({ amount: 9000, status: 'pending' })
  })

  it('이름이 다르거나 승인된 지급이 있으면 손대지 않는다', async () => {
    const a = fixture({ name14: '다른가게' })
    expect((await voidTestStoreSettlements(a.D)).find((x) => x.store === 14)?.status).toBe('skipped')
    expect(payout(a.db, 1)).toEqual({ amount: 15200, status: 'pending' })
    const b = fixture({ approved14: true })
    expect((await voidTestStoreSettlements(b.D)).find((x) => x.store === 14)?.status).toBe('skipped')
    expect(payout(b.db, 1)).toEqual({ amount: 15200, status: 'pending' })
  })
})
