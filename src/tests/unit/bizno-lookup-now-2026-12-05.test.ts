/**
 * ⚡ 사업자번호 즉시 조회 + 국세청 상태 (2026-12-05 — ur-team.com 실측: 23개 물음 → matched 0 · queued 23 · 처리 0).
 *
 * 지키는 것
 *   ① 즉시 조회: 같은 번호 항목만 믿는다 · 가려진 이메일은 주소 없이 masked=true · 필터 무시면 멈추고 남의 업체 저장 안 함 ·
 *      오류는 확인 표시를 안 남긴다(대기열이 다시 묻는다) · 찾은 업체는 풀에 저장 · 최대 100개
 *   ② 국세청 상태: 01/02/03 → 계속/휴업/폐업 · 100개씩 · 실패한 묶음은 비운다
 *   ③ 배선: ur-ads 경로가 정지·예산 게이트 면제 · 메인 조회가 못 찾은 번호를 바로 묻고, 실패하면 대기열로
 * ⚠️ 못 보는 것: 원부 API 가 brno 필터를 실제로 받는지(배포 후 라이브 1회로 판정 — filter_ignored).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRequire } from 'module'
import { readFileSync } from 'node:fs'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const setup = () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE ad_company_leads (id INTEGER PRIMARY KEY, company_key TEXT NOT NULL UNIQUE);
    CREATE TABLE ad_bizno_lookup_queue (business_no TEXT PRIMARY KEY, requested_at TEXT DEFAULT (datetime('now')), checked_at TEXT, outcome TEXT);`)
  const wrap = (sql: string) => { const st = db.prepare(sql); const b = (...a: unknown[]) => ({ run: async () => ({ meta: { changes: Number(st.run(...(a as never[])).changes) } }), all: async () => ({ results: st.all(...(a as never[])) }), first: async () => st.get(...(a as never[])) ?? null }); return { bind: b, ...b() } }
  return { db, DB: { prepare: wrap } }
}
const body = (items: unknown[]) => new Response(JSON.stringify({ response: { header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' }, body: { items } } }))

describe('① 즉시 조회', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })
  const load = async (saved: unknown[]) => {
    vi.resetModules()
    vi.doMock('@/features/marketing/api/company-save', () => ({ saveCompanyLeadsCounted: async (_: unknown, l: unknown[]) => { saved.push(...l); return { inserted: l.length, upserted: 0 } } }))
    vi.doMock('@/features/marketing/api/ads-schema-guard', () => ({ runDdlOnce: async () => ({ ran: false, gateStuck: false }) }))
    return import('@/features/marketing/api/company-bizno-queue')
  }
  it('찾음 · 가려짐 · 없음 · 오류', async () => {
    const saved: unknown[] = []
    const m = await load(saved)
    const { db, DB } = setup()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const no = /brno=(\d+)/.exec(url)![1]
      if (no === '1111111111') return body([{ bzmnNm: '가', brno: no, rprsvEmladr: 'ga@shop.kr' }])
      if (no === '2222222222') return body([{ bzmnNm: '나', brno: no, rprsvEmladr: 'na**@naver.com' }])
      if (no === '4444444444') return new Response('x', { status: 500 })
      return body([])
    }))
    const r = await m.lookupBiznoNow({ ADS_DB: DB, DB, PUBLIC_DATA_SERVICE_KEY: 'k' } as never, ['1111111111', '2222222222', '3333333333', '4444444444'])
    expect(r.filter_ignored).toBe(false)
    const by = Object.fromEntries(r.results.map(x => [x.business_no, x]))
    expect(by['1111111111']).toEqual({ business_no: '1111111111', outcome: 'found_email', email: 'ga@shop.kr', source: 'commerce' })
    expect(by['2222222222']).toEqual({ business_no: '2222222222', outcome: 'found', masked: true })
    expect(JSON.stringify(r)).not.toContain('na**')
    expect(by['3333333333']!.outcome).toBe('none')
    expect(by['4444444444']!.outcome).toBe('error')
    expect(saved).toHaveLength(2)
    expect(db.prepare('SELECT business_no, outcome FROM ad_bizno_lookup_queue ORDER BY 1').all()).toEqual([
      { business_no: '1111111111', outcome: 'found_email' }, { business_no: '2222222222', outcome: 'found' }, { business_no: '3333333333', outcome: 'none' }])
  })
  it('필터 무시면 멈추고 남의 업체를 저장하지 않는다 · 최대 100개', async () => {
    const saved: unknown[] = []
    const m = await load(saved)
    const { DB } = setup()
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { calls.push(url); return body([{ bzmnNm: '남', brno: '9999999999', rprsvEmladr: 'x@y.kr' }]) }))
    const nos = Array.from({ length: 150 }, (_, i) => String(1000000000 + i))
    const r = await m.lookupBiznoNow({ ADS_DB: DB, DB, PUBLIC_DATA_SERVICE_KEY: 'k' } as never, nos, { concurrency: 10 })
    expect(r.filter_ignored).toBe(true)
    expect(calls).toHaveLength(10)
    expect(saved).toHaveLength(0)
    expect(m.NOW_MAX).toBe(100)
  })
})

describe('①-2 나라장터 원부로 한 번 더', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })
  // 🩸 2026-12-06: 나라장터 getPrcrmntCorpBasicInfo02 엔 **이메일 칸이 없다**(공식 명세 실측). 응답은 홈페이지(hmpgAdrs)·
  //   전화(telNo)·대표자(ceoNm)뿐. 그래서 나라장터는 이메일을 못 주고 홈페이지/전화만 보강한다. 이메일은 통신판매로만.
  it('통신판매에 없으면 나라장터에서 홈페이지·전화를 보강한다(이메일은 없다) · 같은 번호만 · 출처 govreg', async () => {
    vi.resetModules()
    const saved: Array<{ contact_source?: string; website?: string | null; email?: string | null }> = []
    vi.doMock('@/features/marketing/api/company-save', () => ({ saveCompanyLeadsCounted: async (_: unknown, l: Array<{ contact_source?: string }>) => { saved.push(...l); return { inserted: l.length, upserted: 0 } } }))
    vi.doMock('@/features/marketing/api/ads-schema-guard', () => ({ runDdlOnce: async () => ({ ran: false, gateStuck: false }) }))
    const m = await import('@/features/marketing/api/company-bizno-queue')
    const { DB } = setup()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('UsrInfoService02')) {
        const no = /bizno=(\d+)/.exec(url)![1]
        if (no === '5555555555') return body([{ corpNm: '조달상회', bizno: no, hmpgAdrs: 'https://jodal.co.kr', telNo: '02-111-2222', ceoNm: '김조달' }])
        return body([])
      }
      return body([]) // 통신판매 원부엔 없음
    }))
    const r = await m.lookupBiznoNow({ ADS_DB: DB, DB, PUBLIC_DATA_SERVICE_KEY: 'k' } as never, ['5555555555', '7777777777'])
    const by = Object.fromEntries(r.results.map(x => [x.business_no, x]))
    expect(by['5555555555']).toMatchObject({ source: 'govreg', website: 'https://jodal.co.kr' })
    expect(by['5555555555']!.email).toBeUndefined() // 나라장터는 이메일을 주지 않는다
    expect(by['7777777777']!.email).toBeUndefined()
    const nara = saved.find(x => x.contact_source === 'govreg')!
    expect(nara.website).toBe('https://jodal.co.kr')
    expect(nara.email).toBeNull() // 이메일을 지어내지 않는다
  })
  it('나라장터가 필터를 무시하면 멈춘다', async () => {
    const { naraByBizno } = await import('@/features/marketing/api/company-bizno-queue')
    let calls = 0
    vi.stubGlobal('fetch', vi.fn(async () => { calls++; return body([{ corpNm: '남', bizno: '9999999999', hmpgAdrs: 'https://x.kr' }]) }))
    const r = await naraByBizno('k', Array.from({ length: 50 }, (_, i) => String(3000000000 + i)), { concurrency: 5 })
    expect(r.filter_ignored).toBe(true)
    expect(r.found).toHaveLength(0)
    expect(calls).toBe(5)
  })
})

describe('② 국세청 상태', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('코드 → 계속/휴업/폐업 · 100개씩 · 실패 묶음은 비운다', async () => {
    const { ntsStatus } = await import('@/features/marketing/api/company-bizno-queue')
    let n = 0
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      n++
      const b = JSON.parse(String(init.body)).b_no as string[]
      expect(b.length).toBeLessThanOrEqual(100)
      if (n === 2) return new Response('x', { status: 503 })
      return new Response(JSON.stringify({ data: b.map((x, i) => ({ b_no: x, b_stt_cd: ['01', '02', '03', ''][i % 4] })) }))
    }))
    const nos = Array.from({ length: 150 }, (_, i) => String(2000000000 + i))
    const s = await ntsStatus({ PUBLIC_DATA_SERVICE_KEY: 'k' } as never, nos)
    expect(s['2000000000']).toBe('계속'); expect(s['2000000001']).toBe('휴업'); expect(s['2000000002']).toBe('폐업'); expect(s['2000000003']).toBeUndefined()
    expect(s['2000000120']).toBeUndefined() // 두 번째 묶음 실패 → 비움
  })
})

describe('③ 배선', () => {
  it('ur-ads 경로가 정지·예산 게이트 면제 · 메인 조회가 바로 묻고 못 물은 것만 대기열로', async () => {
    const { pauseExempt } = await import('@/worker-ads/lane-pause')
    expect(pauseExempt('/__ads/bizno-lookup-now')).toBe(true)
    expect(readFileSync('src/worker-ads/public-data.routes.ts', 'utf8')).toMatch(/publicDataRoutes\.post\('\/__ads\/bizno-lookup-now'/)
    const r = readFileSync('src/features/marketing/api/partner-pool-email-lookup.routes.ts', 'utf8')
    expect(r).toMatch(/const live = await callNow\(c\.env, misses, nos\)/)
    expect(r).toMatch(/const queued = await enqueueMissingBizNos\(DB, nos\.filter\(n => !hit\.has\(n\)\)\)/)
  })
})
