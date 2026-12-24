/**
 * 🤝 영입 링크마다 수수료가 다르다 (2026-12-25 대표 *"매장영입 수수료 퍼센트도 매번 다르게 해서 카톡 공유링크 보낼 수 있어?"*)
 *
 * 종전: 수수료가 에이전시에 하나 · 링크도 하나. 다른 매장에 다른 % 로 보내려고 바꾸면 **이미 보낸 링크의 % 까지** 바뀌었다.
 * 지키는 것(진짜 라우트 + 진짜 SQLite):
 *  ① 링크마다 제 % — 나중에 다른 % 로 보내도 먼저 보낸 링크는 그대로고, 맡기면 **그 링크의 %** 가 그 매장에 저장된다
 *  ② 같은 조건이면 있던 링크를 다시 준다 · 내보낸 것만 목록에 선다
 *  ③ 하나만 끊을 수 있다 · 남의 에이전시 링크는 못 끊고 못 건드린다
 *  ④ 이미 나가 있던 옛 링크(% 가 안 적힌 행)에는 그때 값을 박아 둔다 — 라이브처럼 조건 표가 없는 데서 시작해도
 * ⚠️ 못 보는 것: 라이브 D1 의 표 생성(배포 뒤 확인) · 카카오가 그리는 카드.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { Hono } from 'hono'

let SESSION_USER = 0
vi.mock('@/worker/utils/session', () => ({ parseSessionCookie: async () => (SESSION_USER ? { userId: SESSION_USER } : null) }))
vi.mock('@/lib/system-email', () => ({ buildSystemEmailHtml: () => '', sendSystemEmail: async () => ({}) }))

import { storeAgencyInviteRoutes } from '@/features/seller/api/store-agency-invite.routes'
import { agencyStoresRoutes } from '@/features/agency-console/api/agency-stores.routes'
import { ensureAgencyConsoleTables } from '@/features/agency-console/api/agency-schema'
import { issueAgencyStaffToken } from '@/features/agency-console/api/agency-session'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
type Db = InstanceType<typeof DatabaseSync>
const SECRET = 'test-secret-test-secret-test-secret'

function d1(db: Db) {
  const stmt = (sql: string) => {
    let binds: unknown[] = []
    const self = {
      bind: (...a: unknown[]) => { binds = a; return self },
      first: async () => db.prepare(sql).get(...(binds as never[])) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...(binds as never[])) }),
      run: async () => { const r = db.prepare(sql).run(...(binds as never[])); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } } },
    }
    return self
  }
  return {
    prepare: stmt,
    batch: async (list: Array<ReturnType<typeof stmt>>) => {
      db.exec('BEGIN')
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out } catch (e) { db.exec('ROLLBACK'); throw e }
    },
  } as unknown as D1Database
}

function base() {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE sellers (id INTEGER PRIMARY KEY, linked_user_id INTEGER, business_name TEXT, name TEXT, username TEXT, status TEXT, email TEXT);
    CREATE TABLE seller_operators (id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER, user_id INTEGER, role TEXT, revoked_at TEXT);
    CREATE TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE seller_meta (seller_id INTEGER, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY (seller_id, key));
    INSERT INTO sellers (id, linked_user_id, business_name, name, status) VALUES (7, 3, '가 매장', '가', 'approved'), (8, 3, '나 매장', '나', 'approved');`)
  return db
}

async function fresh(db = base()) {
  const DB = d1(db)
  await ensureAgencyConsoleTables(DB)
  db.exec(`INSERT OR IGNORE INTO agency_accounts (id, name, kind, status) VALUES (2, '동네대행', 'business', 'active'), (9, '남의대행', 'business', 'active');
    INSERT INTO agency_staff (id, agency_id, email, role, is_owner, status) VALUES (5, 2, 'a@x.kr', 'admin', 1, 'active'), (6, 2, 's@x.kr', 'staff', 0, 'active'), (90, 9, 'z@x.kr', 'admin', 1, 'active')`)
  const app = new Hono()
  app.route('/a', agencyStoresRoutes as never); app.route('/i', storeAgencyInviteRoutes as never)
  const env = { DB, JWT_SECRET: SECRET }
  const as = async (staff: number, agency: number, method: string, path: string, body?: unknown) => {
    const { token } = await issueAgencyStaffToken(SECRET, { id: staff, agency_id: agency })
    const r = await app.request(`/a${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }, env)
    return { status: r.status, json: await r.json() as { invite: Inv; invites: Inv[]; sharePct: number; budgetPct: number } }
  }
  const look = async (inv: Inv) => (await (await app.request(`/i/${tokenOf(inv)}`, {}, env)).json()) as { success: boolean; sharePct: number; budgetPct: number }
  const accept = (inv: Inv, sellerId: number, share: number, budget: number) => app.request('/i/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tokenOf(inv), seller_ids: [sellerId], share_pct: share, budget_pct: budget }) }, env)
  const boss = (method: string, path: string, body?: unknown) => as(5, 2, method, path, body)
  return { db, as, boss, look, accept }
}
interface Inv { id: number; url: string; sharePct: number; budgetPct: number; useCount: number }
const tokenOf = (i: Inv) => i.url.split('/').pop() as string
const term = (db: Db, table: string, seller: number) => (db.prepare(`SELECT pct FROM ${table} WHERE seller_id = ? AND agency_id = 2`).all(seller) as { pct: number }[]).map((r) => r.pct)

beforeEach(() => { SESSION_USER = 3 })

describe('① 링크마다 제 수수료', () => {
  it('3% 로 보낸 뒤 7% 로 또 보내도, 먼저 보낸 링크는 3% 그대로고 각자 제 % 로 맡겨진다', async () => {
    const { db, boss, look, accept } = await fresh()
    const a = (await boss('POST', '/store-invite', { pct: 3, budget_pct: 0 })).json.invite
    const b = (await boss('POST', '/store-invite', { pct: 7, budget_pct: 17 })).json.invite
    expect(a.url).not.toBe(b.url)
    expect(await look(a)).toMatchObject({ success: true, sharePct: 3, budgetPct: 0 })
    expect(await look(b)).toMatchObject({ success: true, sharePct: 7, budgetPct: 17 })
    expect((await accept(a, 7, 3, 0)).status).toBe(200)
    expect((await accept(b, 8, 7, 17)).status).toBe(200)
    expect(term(db, 'agency_share_terms', 7)).toEqual([3]); expect(term(db, 'agency_share_terms', 8)).toEqual([7])
    expect(term(db, 'agency_budget_terms', 7)).toEqual([]); expect(term(db, 'agency_budget_terms', 8)).toEqual([17])
  })
  it('0% 링크는 0% 다 — 예전에 정해 둔 값이 끼어들지 않는다', async () => {
    const { db, boss, look } = await fresh()
    db.exec('INSERT INTO agency_share_defaults (agency_id, pct) VALUES (2, 9)')
    const z = (await boss('POST', '/store-invite', { pct: 0 })).json.invite
    expect((await look(z)).sharePct).toBe(0)
  })
  it('말이 안 되는 값은 링크를 만들지 않는다', async () => {
    const { db, boss } = await fresh()
    for (const body of [{ pct: 91 }, { pct: -1 }, { pct: 'x' }, { pct: 10, budget_pct: 5 }]) expect((await boss('POST', '/store-invite', body)).status).toBe(400)
    expect(db.prepare('SELECT COUNT(*) n FROM agency_store_invites').get()).toMatchObject({ n: 0 })
  })
})

describe('② 같은 조건은 같은 링크 · 내보낸 것만 목록에', () => {
  it('숫자를 오가도 링크가 늘지 않고, 곧 만료될 링크는 다시 주지 않는다', async () => {
    const { db, boss } = await fresh()
    const a = (await boss('POST', '/store-invite', { pct: 3 })).json.invite
    await boss('POST', '/store-invite', { pct: 4 })
    expect((await boss('POST', '/store-invite', { pct: 3 })).json.invite.id).toBe(a.id)
    db.exec(`UPDATE agency_store_invites SET expires_at = datetime('now', '+3 days') WHERE id = ${a.id}`)
    expect((await boss('POST', '/store-invite', { pct: 3 })).json.invite.id).not.toBe(a.id)
  })
  it('보낸 뒤에만 목록에 서고, 다음 시작값은 마지막에 보낸 조건이다 · 직원도 보낼 수 있다', async () => {
    const { as, boss } = await fresh()
    const a = (await boss('POST', '/store-invite', { pct: 3, budget_pct: 12 })).json.invite
    await boss('POST', '/store-invite', { pct: 44 })
    expect((await boss('GET', '/store-invite')).json.invites).toEqual([])
    expect((await as(6, 2, 'POST', '/store-invite/sent', { id: a.id })).status).toBe(200)
    const g = (await as(6, 2, 'GET', '/store-invite')).json
    expect(g.invites.map((i) => i.id)).toEqual([a.id])
    expect([g.sharePct, g.budgetPct]).toEqual([3, 12])
    expect((await as(6, 2, 'POST', '/store-invite', { pct: 1 })).status, '직원이 수수료를 정한다').toBe(403)
  })
})

describe('③ 거두기', () => {
  it('하나만 끊으면 나머지는 산다', async () => {
    const { boss, look } = await fresh()
    const a = (await boss('POST', '/store-invite', { pct: 3 })).json.invite
    const b = (await boss('POST', '/store-invite', { pct: 5 })).json.invite
    await boss('POST', '/store-invite/revoke', { id: a.id })
    expect((await look(a)).success).toBe(false); expect((await look(b)).success).toBe(true)
  })
  it('이상한 번호로 끊으면 거절한다 — 전부 끊기로 번지지 않는다', async () => {
    const { boss, look } = await fresh()
    const a = (await boss('POST', '/store-invite', { pct: 3 })).json.invite
    expect((await boss('POST', '/store-invite/revoke', { id: 'x' })).status).toBe(400)
    expect((await look(a)).success).toBe(true)
  })
  it('🔐 남의 에이전시 링크는 끊지도, 보낸 것으로 적지도 못한다', async () => {
    const { db, as, boss, look } = await fresh()
    const a = (await boss('POST', '/store-invite', { pct: 3 })).json.invite
    await as(90, 9, 'POST', '/store-invite/revoke', { id: a.id }); await as(90, 9, 'POST', '/store-invite/sent', { id: a.id })
    expect((await look(a)).success).toBe(true)
    expect(db.prepare('SELECT sent_at FROM agency_store_invite_terms WHERE invite_id = ?').get(a.id)).toMatchObject({ sent_at: null })
  })
})

describe('④ 이미 나가 있는 옛 링크', () => {
  it('라이브 모양(조건 표 없음)에서 시작해도 표가 생기고, 그때 % 가 박혀 이후 바뀌지 않는다', async () => {
    const db = base()
    db.exec(`CREATE TABLE agency_store_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, agency_id INTEGER NOT NULL, token TEXT NOT NULL, created_by_staff_id INTEGER NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, use_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE agency_share_defaults (agency_id INTEGER PRIMARY KEY, pct REAL NOT NULL, updated_at TEXT);
      CREATE TABLE agency_budget_defaults (agency_id INTEGER PRIMARY KEY, pct REAL NOT NULL, updated_at TEXT);
      INSERT INTO agency_share_defaults (agency_id, pct) VALUES (2, 5); INSERT INTO agency_budget_defaults (agency_id, pct) VALUES (2, 15);
      INSERT INTO agency_store_invites (agency_id, token, created_by_staff_id, expires_at, use_count) VALUES (2, '${'c'.repeat(64)}', 5, datetime('now', '+20 days'), 1)`)
    const { boss, look } = await fresh(db)
    db.exec('UPDATE agency_share_defaults SET pct = 30')
    await ensureAgencyConsoleTables(d1(db)) // 다음 워커 — 빠른 경로
    const g = (await boss('GET', '/store-invite')).json
    expect(g.invites).toHaveLength(1)
    expect(g.invites[0]).toMatchObject({ sharePct: 5, budgetPct: 15, useCount: 1 })
    expect(await look(g.invites[0])).toMatchObject({ sharePct: 5, budgetPct: 15 })
  })
})
