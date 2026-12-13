/**
 * 🤝 매장의 활성 소개 딜 목록(`findActiveDealsForSeller`) — 진짜 SQLite 로 돌린다 (2026-12-13 라이브 실측)
 *
 * 🩸 왜: 이 함수의 첫 판은 `users` 를 LEFT JOIN 하면서 `status`·`ends_at` 에 테이블 접두어를 안 붙였다.
 *   `users` 에도 `status` 가 있어 SQLite 가 'ambiguous column name: status' 로 거절했고, `.catch` 가
 *   그것을 빈 목록으로 삼켰다. 그래서 매장 특가 화면의 "딜 맺은 인플루언서" 가 **늘 비어** 전용 특가를
 *   아무에게도 걸 수 없었다. 가짜 D1(문자열 매칭) 시험은 이걸 못 잡는다 — 실제 SQL 을 실제 엔진에 넣어야 한다.
 * ⚠️ 못 막는 것: 라이브 스키마가 여기 만든 표와 달라지는 경우(live-schema 스냅샷 가드 몫).
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { findActiveDealsForSeller } from '@/worker/utils/influencer-deal'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
type Db = InstanceType<typeof DatabaseSync>
function d1(db: Db) {
  const stmt = (sql: string) => {
    let binds: unknown[] = []
    const self = {
      bind: (...a: unknown[]) => { binds = a; return self },
      first: async () => db.prepare(sql).get(...(binds as never[])) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...(binds as never[])) }),
      run: async () => { const r = db.prepare(sql).run(...(binds as never[])); return { meta: { changes: Number(r.changes) } } },
    }
    return self
  }
  return { prepare: stmt } as unknown as Parameters<typeof findActiveDealsForSeller>[0]
}

describe('findActiveDealsForSeller — users 와 같은 이름의 컬럼이 있어도 동작한다', () => {
  it('활성·무기한 딜만, 이름을 붙여 돌려준다', async () => {
    const db = new DatabaseSync(':memory:')
    // users 에도 status·ends_at 을 둔다 — 라이브처럼 이름이 겹치게.
    db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, status TEXT, ends_at TEXT)`)
    db.exec(`CREATE TABLE seller_influencer_deals (id INTEGER PRIMARY KEY, seller_id INTEGER, influencer_id TEXT, commission_pct REAL,
      ends_at TEXT, status TEXT, requires_content_proof INTEGER, proof_status TEXT)`)
    db.exec(`INSERT INTO users VALUES (54,'인플A','active',NULL),(55,'인플B','active',NULL),(56,'인플C','active',NULL)`)
    db.exec(`INSERT INTO seller_influencer_deals VALUES
      (1,32,'54',5,NULL,'active',0,NULL),
      (2,32,'55',5,NULL,'proposed',0,NULL),
      (3,32,'56',5,'2000-01-01 00:00:00','active',0,NULL),
      (4,99,'54',7,NULL,'active',0,NULL)`)
    expect(await findActiveDealsForSeller(d1(db), 32)).toEqual([{ influencerId: '54', pct: 5, name: '인플A' }])
  })
})
