/**
 * 🔗 사업자등록번호 → 업체 이메일 조회 (2026-12-02 대표 *"거기에 이메일정보를 붙혀주면 돼"* · 방법 A).
 *
 * 지키는 것
 *   ① 번호 정규화: 숫자 10자리만 · 하이픈/공백 허용 · 중복 제거 · 이상한 값은 버린다
 *   ② 진짜 SQLite: 번호로만 맞춘다 · 내린 행(active=0)·병합된 행·이메일 없는 행은 안 나간다 ·
 *      기본은 공공 원부 출처만, all 이면 전부 · `company_key` UNIQUE 인덱스를 탄다(풀 스캔 금지)
 *   ③ 배선: 인증 뒤 · 통계 캐시 폐기 앞에 마운트 · 한 번에 500개 상한 · 에러 원문을 밖에 안 낸다
 * ⚠️ 못 보는 것: 라이브 D1 의 실제 플랜과 응답(배포 후 실제 번호 1건으로 확인).
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'
import { readFileSync } from 'node:fs'
import { normalizeBusinessNos, lookupEmailsByBusinessNo, EMAIL_LOOKUP_SQL, LOOKUP_MAX, PUBLIC_SOURCES } from '@/features/marketing/api/company-email-lookup'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const setup = () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE ad_company_leads (id INTEGER PRIMARY KEY, company_key TEXT NOT NULL, company_name TEXT NOT NULL, email TEXT,
    contact_source TEXT, active INTEGER DEFAULT 1, merged_into INTEGER, UNIQUE(company_key))`)
  db.exec('CREATE INDEX idx_company_leads_list_order ON ad_company_leads(active, id)')
  const ins = db.prepare('INSERT INTO ad_company_leads (id, company_key, company_name, email, contact_source, active, merged_into) VALUES (?, ?, ?, ?, ?, ?, ?)')
  ins.run(1, 'b:1111111111', '가', 'a@x.kr', 'commerce', 1, null)
  ins.run(2, 'b:2222222222', '나', 'b@x.kr', 'homepage', 1, null)   // 홈페이지 수집분
  ins.run(3, 'b:3333333333', '다', 'c@x.kr', 'commerce', 0, null)   // 내린 행(폐업·보류)
  ins.run(4, 'b:4444444444', '라', 'd@x.kr', 'commerce', 1, 1)      // 병합된 행
  ins.run(5, 'b:5555555555', '마', '', 'commerce', 1, null)         // 이메일 없음
  ins.run(6, 'n:가|seoul', '가', 'z@x.kr', 'commerce', 1, null)     // 번호 열쇠가 아닌 행(이름이 같아도 안 맞춘다)
  ins.run(7, 'b:7777777777', '사', 'g@x.kr', 'govreg', 1, null)
  const DB = { prepare: (sql: string) => ({ bind: (...a: unknown[]) => ({ all: async () => ({ results: db.prepare(sql).all(...(a as never[])) }) }) }) } as unknown as D1Database
  return { db, DB }
}

describe('① 번호 정규화', () => {
  it('숫자 10자리만 · 하이픈 허용 · 중복 제거 · 이상한 값 버림', () => {
    expect(normalizeBusinessNos(['111-11-11111', '1111111111', ' 222 22 22222 ', '123', null, {}, 3333333333, '12345678901'])).toEqual(['1111111111', '2222222222', '3333333333'])
    expect(normalizeBusinessNos('1111111111')).toEqual([])
    expect(normalizeBusinessNos(undefined)).toEqual([])
  })
})

describe('② 조회', () => {
  const ALL = ['1111111111', '2222222222', '3333333333', '4444444444', '5555555555', '7777777777', '9999999999']
  it('기본: 살아 있는 행의 공공 원부 이메일만', async () => {
    const { DB } = setup()
    const r = await lookupEmailsByBusinessNo(DB, ALL, false)
    expect(r.map(x => [x.business_no, x.email, x.source]).sort()).toEqual([['1111111111', 'a@x.kr', 'commerce'], ['7777777777', 'g@x.kr', 'govreg']])
  })
  it('all: 홈페이지 수집분도 — 그래도 내린 행·병합된 행·빈 이메일은 안 나간다', async () => {
    const { DB } = setup()
    const r = await lookupEmailsByBusinessNo(DB, ALL, true)
    expect(r.map(x => x.business_no).sort()).toEqual(['1111111111', '2222222222', '7777777777'])
  })
  it('번호가 없으면 DB 를 안 부른다', async () => {
    expect(await lookupEmailsByBusinessNo({ prepare: () => { throw new Error('no') } } as unknown as D1Database, [], false)).toEqual([])
  })
  it('company_key UNIQUE 인덱스를 탄다(업체 표 풀 스캔·active 인덱스 훑기 금지)', () => {
    const { db } = setup()
    const plan = (db.prepare(`EXPLAIN QUERY PLAN ${EMAIL_LOOKUP_SQL}`).all('[]', 0) as Array<{ detail: string }>).map(x => x.detail).join(' | ')
    expect(plan).toMatch(/SEARCH l USING INDEX sqlite_autoindex_ad_company_leads_1 \(company_key=\?\)/)
    expect(plan).not.toMatch(/idx_company_leads_list_order|SCAN l/)
  })
  it('공공 원부 출처 목록이 SQL 과 같다', () => {
    for (const s of PUBLIC_SOURCES) expect(EMAIL_LOOKUP_SQL).toContain(`'${s}'`)
    expect(EMAIL_LOOKUP_SQL).not.toMatch(/'homepage'|'kakao'|'web'/)
  })
})

describe('③ 배선', () => {
  const POOL = readFileSync('src/features/marketing/api/partner-pool.routes.ts', 'utf8')
  const ROUTE = readFileSync('src/features/marketing/api/partner-pool-email-lookup.routes.ts', 'utf8')
  it('인증 뒤 · 통계 캐시 폐기 앞에 마운트한다', () => {
    const auth = POOL.indexOf("app.use('*', requireAdmin())")
    const mount = POOL.indexOf("app.route('/', partnerPoolEmailLookupRoutes)")
    const inval = POOL.indexOf("app.use('*', invalidateStatsOnWrite(")
    expect(auth).toBeGreaterThan(0)
    expect(auth).toBeLessThan(mount)
    expect(mount).toBeLessThan(inval)
  })
  it('상한 500 · 넘으면 거부 · 에러 원문 비노출 · 업체 표 쓰기 없음', () => {
    expect(LOOKUP_MAX).toBe(500)
    expect(ROUTE).toMatch(/if \(raw\.length > LOOKUP_MAX\) return c\.json\(\{ success: false,/)
    expect(ROUTE).toMatch(/return safeError\(c, err,/)
    // 업체 표에는 쓰지 않는다 — 쓰는 것은 열쇠 해시(platform_settings)와 원부 조회 대기열뿐이다.
    expect(ROUTE + EMAIL_LOOKUP_SQL).not.toMatch(/\b(UPDATE|DELETE)\b/)
    expect([...ROUTE.matchAll(/INSERT[^']*?INTO (\w+)/g)].map(m => m[1])).toEqual(['platform_settings'])
  })
})
