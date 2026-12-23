/**
 * 🎉 새로 연 가게를 허가일로 하루씩 받는다 (2026-12-23 대표 "응 모두 해줘").
 *   진짜 수집 함수를 메모리 SQLite 와 가짜 정부 서버에 돌린다.
 * 못 보는 것: 진짜 서버가 이 조건을 받아들이는지(이 환경에서 막혀 있다). 그래서 수집기가 받은 날짜를 매번 대조한다.
 */
import { openingsCollectState } from '@/features/marketing/api/area-report-public.routes'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRequire } from 'node:module'
import { dueDays, kstYmd, openingsUrl, pickDateStyle, runOpeningsCollect, type OpeningsState, type OpeningsStats } from '@/features/marketing/api/openings-collect'
import { lookupAlarmLane } from '@/worker-ads/lane-alarm-runners'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const NOW = Date.UTC(2026, 11, 23, 3)
afterEach(() => vi.unstubAllGlobals())

type Mode = 'plain' | 'dash' | 'ignore' | 'down'
/** 하루에 식당 `perDay` 곳(시·도 둘) · 카페 1 · 미용 1. 모르는 표기는 진짜처럼 글자 비교로 거른다. */
function server(mode: Mode, perDay = 3) {
  const calls: URL[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = new URL(u); calls.push(url)
    if (mode === 'down') return new Response('x', { status: 500 })
    const ep = url.pathname.split('/')[2], q = (k: string) => url.searchParams.get(k) || ''
    const rows: Record<string, string>[] = []
    for (let d = 1; d < 120; d++) {
      const day = kstYmd(NOW - d * 86400_000), field = mode === 'dash' ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}` : day
      if (mode !== 'ignore' && !(field >= q('cond[LCPMT_YMD::GTE]') && field < q('cond[LCPMT_YMD::LT]'))) continue
      for (let i = 0; i < (ep === 'general_restaurants' ? perDay : 1); i++)
        rows.push({ MNG_NO: `${ep}-${day}-${i}`, BPLC_NM: `가게${i}`, OPN_ATMY_GRP_CD: String(3000000 + i), ROAD_NM_ADDR: i % 2 ? '부산광역시 남구 1' : '서울특별시 강남구 1', SALS_STTS_CD: '01', LCPMT_YMD: field })
    }
    const size = Number(q('numOfRows')), p = Number(q('pageNo'))
    return Response.json({ response: { body: { items: { item: rows.slice((p - 1) * size, p * size) } } } })
  }))
  return calls
}
function env() {
  const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT)')
  const prep = (sql: string) => { const st = (p: never[]): Record<string, unknown> => ({ bind: (...x: never[]) => st(x), all: async () => ({ results: db.prepare(sql).all(...p) }), first: async () => db.prepare(sql).get(...p) ?? null, run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...p).changes) } }) }); return st([]) }
  const DB = { prepare: prep, batch: async (l: Array<{ run: () => Promise<unknown> }>) => { const o = []; for (const s of l) o.push(await s.run()); return o } }
  return { db, e: { DB, ADS_LEADS_DB: DB, PUBLIC_DATA_SERVICE_KEY: 'k' } as never }
}
const run = async (e: never, at = NOW) => (await runOpeningsCollect(e, at)) as OpeningsStats

describe('허가일로 묻기', () => {
  it('공식 조건 이름으로 하루를 묻는다', () => {
    const u = new URL(openingsUrl('https://x/1741000', 'rest_cafes', 'k', '20261201', '20261202', 'plain', 2))
    expect(u.pathname).toBe('/1741000/rest_cafes/info')
    expect([u.searchParams.get('cond[LCPMT_YMD::GTE]'), u.searchParams.get('cond[LCPMT_YMD::LT]'), u.searchParams.get('pageNo')]).toEqual(['20261201', '20261202', '2'])
  })
  it.each(['plain', 'dash'] as const)('날짜 표기(%s)를 스스로 고르고 세 업종을 전부 받는다', async (mode) => {
    server(mode); const { db, e } = env(); const s = await run(e)
    expect(s.diag).toMatchObject({ style: mode, error: undefined }); expect(s.days_done).toBeGreaterThan(5)
    expect(db.prepare("SELECT category, COUNT(*) n FROM store_prospects WHERE apv_perm_ymd = '20261222' GROUP BY 1 ORDER BY 1").all().map((r) => ({ ...r }))).toEqual([{ category: '미용업', n: 1 }, { category: '일반음식점', n: 3 }, { category: '휴게음식점', n: 1 }])
  })
  it('🔴 조건을 무시하는 서버면 아무것도 저장하지 않고 이유를 말한다', async () => {
    server('ignore'); const { db, e } = env(); const s = await run(e)
    expect(s.diag.error).toMatch(/^FILTER_IGNORED/); expect((db.prepare('SELECT COUNT(*) n FROM store_prospects').get() as { n: number }).n).toBe(0)
  })
  it('🔴 어제까지 되던 조건이 갑자기 무시돼도 저장하지 않고, 표기를 다시 고르게 한다', async () => {
    server('plain'); const { db, e } = env(); await run(e)
    const n = () => (db.prepare('SELECT COUNT(*) n FROM store_prospects').get() as { n: number }).n, before = n()
    server('ignore'); const s = await run(e)
    expect(s.diag).toMatchObject({ style: undefined }); expect(s.diag.error).toMatch(/^FILTER_IGNORED/); expect(n()).toBe(before)
  })
  it('표기 고르기: 기간 밖 줄이 하나라도 섞이면 그 표기를 안 쓴다', async () => {
    const row = (d: string) => ({ apv_perm_ymd: d }) as never
    expect(await pickDateStyle(async (_s, from) => ({ rows: [row(from), row('20200101')] }), '20261223')).toMatchObject({ style: null })
    expect(await pickDateStyle(async (s, from) => ({ rows: s === 'dash' ? [row(from)] : [] }), '20261223')).toMatchObject({ style: 'dash' })
  })
  it('서버가 죽으면 그날을 받은 것으로 치지 않는다', async () => {
    server('plain'); const { db, e } = env(); await run(e)
    const before = JSON.parse((db.prepare("SELECT value FROM platform_settings WHERE key = 'ads_openings_state'").get() as { value: string }).value) as OpeningsState
    server('down'); const s = await run(e)
    expect(s.diag.error).toMatch(/^API/)
    const after = JSON.parse((db.prepare("SELECT value FROM platform_settings WHERE key = 'ads_openings_state'").get() as { value: string }).value) as OpeningsState
    expect(Object.keys(after.seen)).toEqual(Object.keys(before.seen))
  }, 15_000)
  it('🔴 잠깐 못 받으면 다시 묻고, 한 날이 계속 막혀도 나머지 날은 받는다', async () => {
    server('plain'); const { e, db } = env(); const real = globalThis.fetch as (u: string) => Promise<Response>
    const bad = kstYmd(NOW - 86400_000); let first = true
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      if (decodeURIComponent(u).includes(`cond[LCPMT_YMD::GTE]=${bad}`)) return new Response('x', { status: 522 })
      if (first && !u.includes('numOfRows=20')) { first = false; return new Response('x', { status: 503 }) }
      return real(u)
    }))
    const s = await run(e)
    expect(first).toBe(false); expect(s.days_done).toBeGreaterThanOrEqual(5); expect(s.diag.error).toBeUndefined()
    const seen = (JSON.parse((db.prepare("SELECT value FROM platform_settings WHERE key = 'ads_openings_state'").get() as { value: string }).value) as OpeningsState).seen
    expect(seen[bad]).toBeUndefined(); expect(seen[kstYmd(NOW - 2 * 86400_000)]).toBeTruthy()
  }, 15_000)
  it('하루가 100곳을 넘어도 끝까지 받고, 끊긴 자리에서 잇는다', async () => {
    server('plain', 101); const { db, e } = env()
    for (let i = 0; i < 14; i++) await run(e)
    const n = db.prepare("SELECT apv_perm_ymd d, COUNT(*) n FROM store_prospects WHERE category = '일반음식점' GROUP BY 1").all() as Array<{ d: string; n: number }>
    expect(n).toHaveLength(90); expect(new Set(n.map((x) => x.n))).toEqual(new Set([101]))
    expect(await runOpeningsCollect(e, NOW)).toEqual({ skipped: 'nothing_due' })
  })
  it('최근 7일은 날마다, 30일 안은 7일마다 다시 받는다', () => {
    const seen = Object.fromEntries(dueDays({ seen: {} }, '20261223').map((d) => [d, '20261223']))
    expect(Object.keys(seen)).toHaveLength(90); expect(dueDays({ seen }, '20261223')).toEqual([])
    expect(dueDays({ seen }, '20261224')).toHaveLength(7); expect(dueDays({ seen }, '20261230')).toHaveLength(30)
  })
  it('다 받았는데 최신 개업이 묵었으면 조용히 넘기지 않는다', async () => {
    server('plain'); const { e } = env(); for (let i = 0; i < 10; i++) await run(e)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ response: { body: { items: { item: [] } } } })))
    let last: OpeningsStats | undefined
    for (let i = 0; i < 5; i++) { const s = await runOpeningsCollect(e, NOW + 20 * 86400_000); if (!('skipped' in s)) last = s }
    expect(last!.diag.error).toMatch(/^STALE: 가장 최근 개업이 20261222/)
  })
  it('매시간 도는 등록부에 있다', () => { expect(lookupAlarmLane('collect-openings')).toMatchObject({ runsPerHour: 3 }) })
})

describe('밖에서 보이는 수집 상태', () => {
  const st = (error?: string) => openingsCollectState(JSON.stringify({ last_run: '2026-12-23 04:00:21', diag: { error } })).state
  it('정해진 낱말만 나가고 원문은 안 나간다', () => {
    expect(openingsCollectState(null)).toEqual({ state: 'not_run', at: null })
    expect(openingsCollectState('깨진 글')).toEqual({ state: 'error', at: null })
    expect([st(), st('NOT_CONFIGURED: 열쇠 없음'), st('STALE: 가장 최근 개업이 20261023'), st('뜻밖의 비밀 글')]).toEqual(['ok', 'not_configured', 'stale', 'error'])
    expect(st('API: HTTP 503 <secret>')).toBe('api_503')
    expect(st('FILTER_IGNORED: 허가일 조건이 안 먹는다 (plain: 0건 / dash: HTTP 401)')).toBe('filter_ignored_empty_401')
  })
})
