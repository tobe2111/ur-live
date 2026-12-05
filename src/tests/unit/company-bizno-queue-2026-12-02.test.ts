/**
 * 🔗 사업자번호 단건 조회 대기열 + 조회 전용 열쇠 (2026-12-02 대표 "1,2 모두").
 *
 * 지키는 것
 *   ① 쌓기: 풀에 번호 행이 **아예 없는** 것만 · 한 번 쌓인 번호는 다시 안 쌓인다(확인 끝난 것도)
 *   ② 판정: 요청 번호와 같은 항목만 믿는다 · 다른 업체가 오면 filter_ignored(필터 무시 = 남의 업체 저장 방지) ·
 *      오류는 확인 안 한 것으로 남긴다
 *   ③ 회차: 찾은 업체는 풀에 저장 · filter_ignored 가 나오면 그 회차를 멈춘다 · 오류 번호는 다음 회차로
 *   ④ 열쇠 입구: 열쇠 없음·틀림·발급 전 = 401 · 맞으면 조회 · 비교는 길이·값 전부
 *   ⑤ 배선: 통신판매 레인이 대기열을 돈다 · 열쇠 입구가 따로 마운트된다
 * ⚠️ 못 보는 것: 원부 API 가 `brno` 필터를 실제로 받는지 — 배포 후 `ads_bizno_lookup_stats.filter_ignored` 로 판정.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRequire } from 'module'
import { readFileSync } from 'node:fs'
import { ENQUEUE_SQL, MARK_SQL, BIZNO_QUEUE_DDL, judgeBizno } from '@/features/marketing/api/company-bizno-queue'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const setup = () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE ad_company_leads (id INTEGER PRIMARY KEY, company_key TEXT NOT NULL UNIQUE)`)
  for (const sql of BIZNO_QUEUE_DDL) db.exec(sql)
  db.prepare("INSERT INTO ad_company_leads (company_key) VALUES ('b:1111111111')").run()
  return db
}

describe('① 쌓기', () => {
  it('풀에 없는 번호만 · 두 번 쌓지 않는다 · 확인 끝난 것도 다시 안 쌓는다', () => {
    const db = setup()
    expect(Number(db.prepare(ENQUEUE_SQL).run(JSON.stringify(['1111111111', '2222222222', '3333333333'])).changes)).toBe(2)
    expect(Number(db.prepare(ENQUEUE_SQL).run(JSON.stringify(['2222222222'])).changes)).toBe(0)
    db.prepare(MARK_SQL).run(JSON.stringify([['2222222222', 'none']]))
    expect(Number(db.prepare(ENQUEUE_SQL).run(JSON.stringify(['2222222222'])).changes)).toBe(0)
    const rows = db.prepare('SELECT business_no, outcome, checked_at IS NOT NULL AS done FROM ad_bizno_lookup_queue ORDER BY 1').all()
    expect(rows).toEqual([{ business_no: '2222222222', outcome: 'none', done: 1 }, { business_no: '3333333333', outcome: null, done: 0 }])
  })
  it('존재 확인이 company_key 인덱스를 탄다', () => {
    const db = setup()
    const plan = (db.prepare(`EXPLAIN QUERY PLAN ${ENQUEUE_SQL}`).all('[]') as Array<{ detail: string }>).map(x => x.detail).join(' | ')
    expect(plan).toMatch(/USING (COVERING )?INDEX sqlite_autoindex_ad_company_leads_1 \(company_key=\?\)/)
  })
})

describe('② 판정', () => {
  const rec = (brno: string, email = 'a@shop.co.kr') => ({ bzmnNm: '상회', brno, rprsvEmladr: email })
  it('같은 번호만 믿는다', () => {
    expect(judgeBizno('4358101728', [rec('435-81-01728')]).outcome).toBe('found_email')
    expect(judgeBizno('4358101728', [rec('4358101728', 'ab**@naver.com')]).outcome).toBe('found')
  })
  it('다른 업체만 오면 필터를 무시한 것이다', () => {
    const r = judgeBizno('4358101728', [rec('1234567890')])
    expect(r.outcome).toBe('filter_ignored')
    expect(r.lead).toBeUndefined()
  })
  it('빈 결과는 없음 · 오류는 error', () => {
    expect(judgeBizno('4358101728', []).outcome).toBe('none')
    expect(judgeBizno('4358101728', [], '03 NODATA_ERROR').outcome).toBe('none')
    expect(judgeBizno('4358101728', [], 'HTTP 500').outcome).toBe('error')
    expect(judgeBizno('4358101728', [], '22 LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR').outcome).toBe('error')
  })
})

describe('③ 회차', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); vi.doUnmock('@/features/marketing/api/company-save') })
  const run = async (respond: (no: string) => Response, queue: string[]) => {
    vi.resetModules()
    const db = setup()
    db.exec('CREATE TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT)')
    db.prepare(ENQUEUE_SQL).run(JSON.stringify(queue))
    const saved: unknown[] = []
    vi.doMock('@/features/marketing/api/company-save', () => ({ saveCompanyLeadsCounted: async (_: unknown, l: unknown[]) => { saved.push(...l); return { inserted: l.length, upserted: 0 } } }))
    vi.doMock('@/features/marketing/api/ads-schema-guard', () => ({ runDdlOnce: async () => ({ ran: false, gateStuck: false }) }))
    vi.stubGlobal('fetch', vi.fn(async (url: string) => respond(/brno=(\d+)/.exec(url)![1]!)))
    const { processBiznoQueue } = await import('@/features/marketing/api/company-bizno-queue')
    const wrap = (sql: string) => {
      const st = db.prepare(sql)
      const bound = (...a: unknown[]) => ({
        run: async () => ({ meta: { changes: Number(st.run(...(a as never[])).changes) } }),
        all: async () => ({ results: st.all(...(a as never[])) }),
        first: async () => st.get(...(a as never[])) ?? null,
      })
      return { bind: bound, ...bound() }
    }
    const DB = { prepare: wrap }
    const s = await processBiznoQueue({ ADS_DB: DB, DB, PUBLIC_DATA_SERVICE_KEY: 'k' } as never, { concurrency: 2 })
    return { s, db, saved }
  }
  const body = (items: unknown[]) => new Response(JSON.stringify({ response: { header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' }, body: { items } } }))

  it('찾은 업체를 저장하고 확인 표시 · 오류 번호는 다음 회차로 남긴다', async () => {
    const { s, db, saved } = await run(no => no === '3333333333' ? new Response('x', { status: 500 }) : body(no === '2222222222' ? [{ bzmnNm: '가', brno: no, rprsvEmladr: 'ga@shop.co.kr' }] : []),
      ['2222222222', '3333333333', '4444444444'])
    expect(s).toMatchObject({ picked: 3, checked: 2, found_email: 1, none: 1, errors: 1, saved: 1, filter_ignored: false, pending: 1 })
    expect(saved).toHaveLength(1)
    const rows = db.prepare('SELECT business_no, outcome FROM ad_bizno_lookup_queue ORDER BY 1').all()
    expect(rows).toEqual([{ business_no: '2222222222', outcome: 'found_email' }, { business_no: '3333333333', outcome: null }, { business_no: '4444444444', outcome: 'none' }])
  })
  it('필터가 무시되면 남의 업체를 저장하지 않고 그 회차를 멈춘다', async () => {
    const { s, saved } = await run(() => body([{ bzmnNm: '남', brno: '9999999999', rprsvEmladr: 'x@y.kr' }]), ['2222222222', '3333333333', '4444444444', '5555555555'])
    expect(s.filter_ignored).toBe(true)
    expect(saved).toHaveLength(0)
    expect(s.picked).toBe(4)
    expect(s.pending).toBe(2) // 첫 묶음(2개)만 묻고 멈췄다
  })
})

describe('④ 열쇠 입구', () => {
  it('없음·틀림·발급 전 = 401 · 맞으면 통과', async () => {
    const { emailLookupKeyRoutes, sameHex, LOOKUP_KEY_SETTING } = await import('@/features/marketing/api/partner-pool-email-lookup.routes')
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('urk_good')))].map(b => b.toString(16).padStart(2, '0')).join('')
    const mk = (stored: string | null) => ({ DB: { prepare: (sql: string) => ({ bind: (k: string) => ({ first: async () => (sql.includes('platform_settings') && k === LOOKUP_KEY_SETTING && stored ? { value: stored } : null) }) }) } })
    const call = (env: unknown, key?: string) => emailLookupKeyRoutes.request('/', { method: 'POST', headers: key ? { 'X-Lookup-Key': key } : {}, body: '{}' }, env as never)
    expect((await call(mk(hash))).status).toBe(401)
    expect((await call(mk(hash), 'urk_bad')).status).toBe(401)
    expect((await call(mk(null), 'urk_good')).status).toBe(401)
    expect((await call(mk(hash), 'urk_good')).status).not.toBe(401)
    expect(sameHex('ab', 'ab')).toBe(true)
    expect(sameHex('ab', 'ac')).toBe(false)
    expect(sameHex('ab', 'abc')).toBe(false)
    expect(sameHex('', '')).toBe(false)
  })
})

describe('⑤ 배선', () => {
  it('통신판매 레인이 대기열을 돈다 · 열쇠 입구가 마운트된다 · 조회가 못 찾은 번호를 쌓는다', () => {
    expect(readFileSync('src/worker-ads/lane-alarm-runners.ts', 'utf8')).toMatch(/const bizno = await processBiznoQueue\(env\)/)
    expect(readFileSync('src/worker/index.ts', 'utf8')).toMatch(/app\.route\('\/api\/partner-email-lookup', emailLookupKeyRoutes\)/)
    expect(readFileSync('src/features/marketing/api/partner-pool-email-lookup.routes.ts', 'utf8')).toMatch(/const queued = await enqueueMissingBizNos\(DB, nos\.filter\(n => !hit\.has\(n\)\)\)/) // 2026-12-05: 바로 묻고 남은 것만
  })
})
