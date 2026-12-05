/**
 * 🎯 광고주 이메일 집중 (2026-12-02 대표 *"기존 b2b 모집하는 건 보류하고 여기에 집중한다. 유료요금제지만 5달러 치의
 *    이상으로 넘어서면 안돼. 스프레드시트도 만들어서 관리할텐데 거기에 같이 이메일 수집한다."*).
 *
 * 지키는 것
 *   A. B2B(company) 도메인 정지 — 설정 파싱 · 그 도메인 레인만 멈춤 · 인플루언서는 안 멈춤 ·
 *      `collect-commerce`(광고주 단건 조회가 붙은 레인)·관측 레인은 면제 · 침묵 감시가 정지 레인을 경보로 안 셈 ·
 *      알람·cron 두 경로 모두 배선 · 정지 중 통신판매 레인은 수집을 건너뛰고 단건 조회만
 *   B. 광고주 시트 — 사람 칸(A·B·G)을 안 쓴다 · 이미 이메일이 있거나 끝난 상태면 다시 안 묻는다 ·
 *      판정(찾음/폐업·보류/공개 이메일 없음/공공데이터에 없음/찾는 중/번호 확인 필요) · RAW 쓰기 · 시험 시트로 한 바퀴
 * ⚠️ 못 보는 것: 구글 시트 API 실응답, 원부 API 의 brno 필터 지원 여부(배포 후 라이브).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRequire } from 'module'
import { readFileSync } from 'node:fs'
import { parsePausedDomains, laneDomainPaused, DOMAIN_PAUSE_KEY } from '@/worker-ads/lane-domain-pause'
import { adsPausedDomainsFrom, isPausedAdsBeat, ADS_PAUSE_BEAT_NAME } from '@/worker/utils/cron-heartbeat'
import { pickCandidates, planRow, STATUS, ADV_HEADER, kstDay } from '@/features/marketing/api/advertiser-email-sheet'
import { pausedWakeAt } from '@/worker-ads/lane-alarm-policy'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

describe('A. B2B 도메인 정지', () => {
  it('설정 파싱 — 아는 도메인만', () => {
    expect([...parsePausedDomains(' company, Influencer ,nope,')]).toEqual(['company', 'influencer'])
    expect(parsePausedDomains(null).size).toBe(0)
    expect(DOMAIN_PAUSE_KEY).toBe('ads_paused_domains')
  })
  it('company 정지: B2B 레인만 멈추고 인플루언서·면제 레인은 돈다', () => {
    const p = parsePausedDomains('company')
    for (const l of ['collect-company', '/__ads/enrich-company', 'ads:match-registry', 'collect-storeinfo?x=1']) expect(laneDomainPaused(l, p), l).toBe(true)
    for (const l of ['collect', 'enrich-influencer-driver', 'collect-hira', 'collect-commerce', 'silence-digest']) expect(laneDomainPaused(l, p), l).toBe(false)
    expect(laneDomainPaused('collect-company', new Set())).toBe(false)
  })
  it('침묵 감시: 표식의 paused_domains 로 그 레인 침묵을 경보에서 뺀다(신선할 때만)', () => {
    const beats = (age: number, result: string) => [{ name: ADS_PAUSE_BEAT_NAME, age_minutes: age, result }]
    const d = adsPausedDomainsFrom(beats(10, 'paused=false paused_domains=company'))
    expect([...d]).toEqual(['company'])
    expect(adsPausedDomainsFrom(beats(10_000, 'paused=false paused_domains=company')).size).toBe(0)
    expect(isPausedAdsBeat('ads:collect-company', false, d)).toBe(true)
    expect(isPausedAdsBeat('ads:collect', false, d)).toBe(false)
    expect(isPausedAdsBeat('ads:collect-commerce', false, d)).toBe(false)
    expect(isPausedAdsBeat('ads:collect-company', false)).toBe(false)
    expect(isPausedAdsBeat('ads:collect', true)).toBe(true) // 전체 정지는 그대로
    expect(isPausedAdsBeat(ADS_PAUSE_BEAT_NAME, true, d)).toBe(false)
  })
  it('배선: 알람 · cron kick · 정지 표식 · 감시 두 곳 · 통신판매 레인', () => {
    expect(readFileSync('src/worker-ads/lane-alarm.ts', 'utf8')).toMatch(/if \(laneDomainPaused\(this\.lane, await readPausedDomains\(this\.env\)\)\) \{/)
    const idx = readFileSync('src/worker-ads/index.ts', 'utf8')
    expect(idx).toMatch(/if \(laneDomainPaused\(beat, pausedDomains\)\) return/)
    expect(idx).toMatch(/paused_domains: \[\.\.\.pausedDomains\]\.join\(','\)/)
    expect(readFileSync('src/worker/cron/cron-stale-watch.ts', 'utf8')).toMatch(/!isPausedAdsBeat\(b\.name, adsPaused, adsPausedDomains\)/)
    expect(readFileSync('src/worker/utils/cron-heartbeat.ts', 'utf8')).toMatch(/isPausedAdsBeat\(b\.name, adsPaused, adsPausedDomains\)\) retired\.push/)
    const run = readFileSync('src/worker-ads/lane-alarm-runners.ts', 'utf8')
    expect(run).toMatch(/\(await readPausedDomains\(env\)\)\.has\('company'\) \? \{ skipped_collect: 'company_paused' \} : await runCommerceCollect\(env\)/)
    expect(run).toMatch(/out\.advertiser = await syncAdvertiserSheet\(env\)/)
  })
})

describe('B. 광고주 시트', () => {
  it('물을 번호 고르기 — 이메일 있음·끝난 상태·빈 칸은 건너뛰고, 이상한 번호는 한 번만 표시', () => {
    const rows = [
      ['123-45-67890', '가'],                                  // 2행: 묻는다
      [1234567891],                                            // 3행: 숫자로 붙여넣음
      ['1234567892', '', 'a@b.kr', '', '', STATUS.found],      // 4행: 이미 있음
      ['1234567893', '', '', '', '', STATUS.notInRegistry],    // 5행: 끝남
      ['', '빈 번호'],                                          // 6행: 건너뜀
      ['12-34'],                                               // 7행: 이상한 번호
      ['12-34', '', '', '', '', STATUS.badNo],                 // 8행: 이미 표시됨
      ['1234567894', '', '', '', '', STATUS.pending],          // 9행: 찾는 중은 다시 묻는다
    ]
    const r = pickCandidates(rows)
    expect(r.ask).toEqual([{ row: 2, no: '1234567890' }, { row: 3, no: '1234567891' }, { row: 9, no: '1234567894' }])
    expect(r.bad).toEqual([7])
  })
  it('판정', () => {
    const t = '2026-12-03'
    expect(planRow({ email: 'a@b.kr', source: 'commerce' }, undefined, undefined, t)).toEqual(['a@b.kr', '통신판매업 신고', t, STATUS.found])
    expect(planRow(undefined, { active: 0, merged_into: null, email: 'x@y.kr' }, undefined, t)[3]).toBe(STATUS.closed)
    expect(planRow(undefined, { active: 1, merged_into: null, email: null }, undefined, t)[3]).toBe(STATUS.masked)
    expect(planRow(undefined, { active: 1, merged_into: null, email: 'web@site.kr' }, undefined, t)[3]).toBe(STATUS.masked) // 홈페이지 출처는 안 나간다
    expect(planRow(undefined, undefined, 'none', t)[3]).toBe(STATUS.notInRegistry)
    expect(planRow(undefined, undefined, 'found', t)[3]).toBe(STATUS.masked)
    expect(planRow(undefined, undefined, null, t)).toEqual(['', '', '', STATUS.pending])
    expect(planRow(undefined, undefined, undefined, t)[3]).toBe(STATUS.pending)
    expect(kstDay(Date.UTC(2026, 11, 2, 16, 0))).toBe('2026-12-03')
  })
  it('머리줄: 사람 칸 A·B·G 와 우리 칸 C~F', () => {
    expect(ADV_HEADER).toEqual(['사업자등록번호', '업체명', '이메일', '이메일 출처', '확인일', '상태', '메모'])
  })

  describe('한 바퀴(진짜 SQLite + 가짜 시트)', () => {
    afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })
    it('찾음/풀에 있는데 없음/대기열 올림/이상한 번호 — 쓰기는 C~F 행 단위·RAW', async () => {
      vi.resetModules()
      vi.doMock('@/features/marketing/api/sheets-sync', () => ({
        getToken: async () => 'tok',
        sheetsFetch: (_t: string, _s: string, path: string, init?: RequestInit) => fetch(`https://sheets.test${path}`, init),
      }))
      vi.doMock('@/features/marketing/api/ads-schema-guard', () => ({ runDdlOnce: async () => ({ ran: false, gateStuck: false }) }))
      const db = new DatabaseSync(':memory:')
      db.exec(`CREATE TABLE ad_company_leads (id INTEGER PRIMARY KEY, company_key TEXT UNIQUE, company_name TEXT, email TEXT, contact_source TEXT, active INTEGER, merged_into INTEGER);
        CREATE TABLE ad_bizno_lookup_queue (business_no TEXT PRIMARY KEY, requested_at TEXT DEFAULT (datetime('now')), checked_at TEXT, outcome TEXT);
        CREATE TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT);
        INSERT INTO platform_settings VALUES ('ads_sheets_id_advertiser', 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit');
        INSERT INTO ad_company_leads VALUES (1, 'b:1111111111', '가', 'ga@shop.kr', 'commerce', 1, NULL);
        INSERT INTO ad_company_leads VALUES (2, 'b:2222222222', '나', NULL, 'commerce', 1, NULL);`)
      const wrap = (sql: string) => { const st = db.prepare(sql); const b = (...a: unknown[]) => ({ run: async () => ({ meta: { changes: Number(st.run(...(a as never[])).changes) } }), all: async () => ({ results: st.all(...(a as never[])) }), first: async () => st.get(...(a as never[])) ?? null }); return { bind: b, ...b() } }
      const DB = { prepare: wrap }
      const sheet = [ADV_HEADER as unknown as string[], ['1111111111', '가'], ['222-22-22222', '나'], ['3333333333', '다'], ['abc']]
      let written: { valueInputOption: string; data: Array<{ range: string; values: string[][] }> } | null = null
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('fields=sheets.properties')) return new Response(JSON.stringify({ sheets: [{ properties: { title: '광고주' } }] }))
        if (url.includes('/values:batchUpdate')) { written = JSON.parse(String(init!.body)); return new Response('{}') }
        if (url.includes('/values/')) return new Response(JSON.stringify({ values: sheet }))
        return new Response('{}')
      }))
      const { syncAdvertiserSheet } = await import('@/features/marketing/api/advertiser-email-sheet')
      const r = await syncAdvertiserSheet({ ADS_DB: DB, DB } as never)
      expect(r).toMatchObject({ ok: true, rows: 4, asked: 3, filled: 1, pending: 1, queued: 1, written: 4 })
      const byRange = Object.fromEntries(written!.data.map(d => [d.range, d.values[0]]))
      expect(written!.valueInputOption).toBe('RAW')
      expect(Object.keys(byRange).every(k => /^광고주!C\d+:F\d+$/.test(k))).toBe(true)
      expect(byRange['광고주!C2:F2']!.slice(0, 2)).toEqual(['ga@shop.kr', '통신판매업 신고'])
      expect(byRange['광고주!C3:F3']![3]).toBe(STATUS.masked)
      expect(byRange['광고주!C4:F4']).toEqual(['', '', '', STATUS.pending])
      expect(byRange['광고주!C5:F5']![3]).toBe(STATUS.badNo)
      expect(db.prepare('SELECT business_no FROM ad_bizno_lookup_queue').all()).toEqual([{ business_no: '3333333333' }])
    })
  })
})

describe('C. 멈춘 레인은 다음 정시까지 잔다 (2026-12-05 — DO 요청 하루 7.3만 실측)', () => {
  it('다음 UTC 정시 + 20초 · 정시 직전/직후 모두 앞으로만', () => {
    const h = Date.UTC(2026, 11, 5, 13, 0, 0)
    expect(pausedWakeAt(h)).toBe(h + 3_600_000 + 20_000)
    expect(pausedWakeAt(h + 59 * 60_000)).toBe(h + 3_600_000 + 20_000)
    expect(pausedWakeAt(h - 1)).toBe(h + 20_000)
    expect(pausedWakeAt(h + 1) - (h + 1)).toBeGreaterThan(59 * 60_000)
  })
  it('세 정지 갈래(전체·예산·도메인) 모두 분 단위로 다시 깨지 않는다', () => {
    const src = readFileSync('src/worker-ads/lane-alarm.ts', 'utf8')
    const alarm = src.slice(src.indexOf('async alarm()'), src.indexOf('const lane = lookupAlarmLane'))
    expect(alarm.match(/setAlarm\(pausedWakeAt\(t0\)\)/g)?.length).toBe(3)
    expect(alarm).not.toMatch(/setAlarm\(t0 \+ resolveInterval/)
  })
})
