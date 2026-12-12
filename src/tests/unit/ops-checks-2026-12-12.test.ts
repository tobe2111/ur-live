/**
 * 🧮 운영 숫자 점검(AI 사용 0) 의 계약 — 2026-12-12 대표 *"토큰 안들고도 할 수 있는 것들은 토큰 안쓰고도 되게끔"*.
 *
 * 숫자만 보던 AI 예약 작업 5개를 `scripts/ops-checks/*` + `.github/workflows/ops-checks.yml` 이 대신한다.
 * 여기서 고정하는 것:
 *  1. **읽기 전용** — D1 로 나가는 문장은 SELECT 만(쓰기 문장은 보내기 전에 막힌다).
 *  2. **공개 로그에 숫자를 안 찍는다** — 점검 스크립트는 console 에 요약 한 줄만 쓰고 내용은 파일로.
 *  3. 판정 규칙(무해한 경고·배포·KT·속도·문서 대조)이 옛 AI 루틴의 기준과 같다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { isSelectOnly, Report, toKst, kstDate } from '../../../scripts/ops-checks/lib.mjs'
import {
  isNoiseError, latestDeployVerdicts, judgeKt, judgeAiTeam, parseVitals, judgeVitals, STRUCTURAL, staleStructural,
} from '../../../scripts/ops-checks/judge.mjs'

const DIR = resolve(process.cwd(), 'scripts/ops-checks')

describe('읽기 전용 — SELECT 만 나간다', () => {
  it.each([
    'SELECT 1',
    "  select key, value from platform_settings where key = 'x'",
    'WITH a AS (SELECT 1 AS n) SELECT n FROM a',
    "SELECT COUNT(*) FROM orders WHERE note = 'please delete; update me'", // 문자열 안의 단어·세미콜론은 상관없다
    'SELECT 1;',
  ])('통과: %s', (sql) => expect(isSelectOnly(sql)).toBe(true))

  it.each([
    "UPDATE orders SET status='PAID'",
    'DELETE FROM payouts',
    'SELECT 1; DROP TABLE users',
    'INSERT INTO platform_settings (key, value) VALUES (1,2)',
    'WITH x AS (SELECT 1) DELETE FROM users',
    'PRAGMA table_info(users)',
    '/* SELECT */ UPDATE users SET name = 1',
    '',
    null,
  ])('차단: %s', (sql) => expect(isSelectOnly(sql)).toBe(false))

  it('🔒 점검 스크립트의 D1 접근은 전부 d1Select/d1One 을 거친다 (직접 fetch 로 D1 을 부르지 않는다)', () => {
    for (const f of readdirSync(DIR).filter((x) => x.endsWith('.mjs') && x !== 'lib.mjs')) {
      expect(readFileSync(resolve(DIR, f), 'utf8'), f).not.toMatch(/\/d1\/database\//)
    }
  })

  it('🔒 lib.d1Select 는 네트워크 전에 isSelectOnly 로 막는다', () => {
    const src = readFileSync(resolve(DIR, 'lib.mjs'), 'utf8')
    const body = src.slice(src.indexOf('export async function d1Select'))
    expect(body.indexOf('isSelectOnly(sql)')).toBeGreaterThan(-1)
    expect(body.indexOf('isSelectOnly(sql)')).toBeLessThan(body.indexOf('fetch('))
  })
})

describe('공개 로그에 내용을 찍지 않는다', () => {
  it('🔒 점검 스크립트에 console.log 가 없다 — 출력은 saveReport 의 요약 한 줄뿐', () => {
    for (const f of readdirSync(DIR).filter((x) => x.endsWith('.mjs') && x !== 'lib.mjs')) {
      expect(readFileSync(resolve(DIR, f), 'utf8'), f).not.toMatch(/console\.(log|info|table|dir)\(/)
    }
  })
  it('🔒 메일 보내기는 비밀값을 출력하지 않는다', () => {
    const py = readFileSync(resolve(DIR, 'send-report.py'), 'utf8')
    expect(py).not.toMatch(/print\([^)]*\{\s*(pw|user|to)\s*\}/)
    expect(py).not.toMatch(/print\((pw|user|to)\)/)
  })
  it('🔒 워크플로는 고객에게 보내는 단계가 없다(메일 단계는 send-report.py 하나)', () => {
    const yml = readFileSync(resolve(process.cwd(), '.github/workflows/ops-checks.yml'), 'utf8')
    expect(yml).not.toMatch(/alimtalk|kakao|wrangler d1 execute|--command/i)
    expect((yml.match(/send-report\.py/g) || []).length).toBe(5)
  })
})

describe('Report — 문제가 있을 때만 보낸다', () => {
  it('문제 없으면 send=false, 있으면 true · 단계가 터져도 나머지는 계속', async () => {
    const r = new Report('시험')
    expect(r.toJSON().send).toBe(false)
    await r.step('터지는 단계', async () => { throw new Error('boom') })
    await r.step('멀쩡한 단계', async () => { r.section('ok', ['1']) })
    const j = r.toJSON()
    expect(j.send).toBe(true)
    expect(j.problemCount).toBe(1)
    expect(j.text).toContain('점검을 못 했어요')
    expect(r.sections).toHaveLength(1)
  })
  it('alwaysSend 이면 이상 없어도 보낸다(영업 숫자)', () => {
    expect(new Report('x').toJSON({ alwaysSend: true }).send).toBe(true)
  })
  it('html 은 escape 한다', () => {
    const r = new Report('x'); r.problem('<script>')
    expect(r.toJSON().html).not.toContain('<script>')
  })
})

describe('판정 규칙', () => {
  it('무해한 브라우저 경고는 세지 않는다', () => {
    expect(isNoiseError('ResizeObserver loop completed with undelivered notifications.')).toBe(true)
    expect(isNoiseError('Script error.')).toBe(true)
    expect(isNoiseError("Cannot read properties of undefined (reading 'id')")).toBe(false)
  })

  it('배포: cancelled 는 건너뛰고 마지막으로 끝난 실행을 본다', () => {
    const runs = [
      { name: 'Deploy to Cloudflare Pages', status: 'completed', conclusion: 'cancelled', created_at: '3' },
      { name: 'Deploy to Cloudflare Pages', status: 'completed', conclusion: 'success', created_at: '2' },
      { name: 'Deploy Worker (cron sync)', status: 'completed', conclusion: 'failure', created_at: '2' },
      { name: 'Deploy Worker (cron sync)', status: 'in_progress', conclusion: null, created_at: '3' },
    ]
    const v = latestDeployVerdicts(runs, ['Deploy to Cloudflare Pages', 'Deploy Worker (cron sync)', 'Deploy ur-ads Worker'])
    expect(v.map((x) => x.ok)).toEqual([true, false, true])
    expect(v[2].missing).toBe(true)
  })

  it('KT: 30시간 넘게 갱신 없거나 잔액이 기준 미만이면 문제', () => {
    const now = Date.parse('2026-12-12T00:00:00Z')
    expect(judgeKt({ lastSyncAt: '2026-12-11 12:00:00', balance: '500000', threshold: null, now })).toEqual([])
    expect(judgeKt({ lastSyncAt: '2026-12-10 12:00:00', balance: '500000', threshold: null, now })[0].kind).toBe('sync')
    expect(judgeKt({ lastSyncAt: '2026-12-11 12:00:00', balance: '99999', threshold: null, now })[0].kind).toBe('balance')
    expect(judgeKt({ lastSyncAt: '2026-12-11 12:00:00', balance: '150000', threshold: '200000', now })[0].kind).toBe('balance')
    expect(judgeKt({ lastSyncAt: null, balance: null, threshold: null, now })).toHaveLength(1)
  })

  it('AI 팀 근무: failed 이거나 90분 넘게 끝 기록이 없으면', () => {
    const now = Date.parse('2026-12-12T03:00:00Z')
    const bad = judgeAiTeam([
      { team: 'qa', routine: 'a', state: 'started', created_at: '2026-12-12 00:00:00' },
      { team: 'qa', routine: 'a', state: 'done', created_at: '2026-12-12 00:10:00' },
      { team: 'sales', routine: 'b', state: 'started', created_at: '2026-12-12 00:00:00' },
      { team: 'design', routine: 'c', state: 'failed', created_at: '2026-12-12 01:00:00' },
      { team: 'dev', routine: 'd', state: 'started', created_at: '2026-12-12 02:30:00' },
    ], now)
    expect(bad.map((b) => b.team).sort()).toEqual(['design', 'sales'])
  })

  it('속도: 측정기 출력을 읽어 가장 빠른 회차로 판정한다', () => {
    const out = [
      '', 'https://urdeal.kr/  (폰 390px · 4G · CPU 4배 · 3회)',
      '  1회  FCP  2400ms  LCP  3100ms  CLS 0.0010  TBT  120ms',
      '  2회  FCP   600ms  LCP  1900ms  CLS 0.0020  TBT   80ms',
      '        밀림 300ms · 0.002 · div',
      '', 'https://urdeal.kr/browse  (폰 390px · 4G · CPU 4배 · 3회)',
      '  1회  FCP  1500ms  LCP  2600ms  CLS 0.1500  TBT   10ms',
      '  2회  ❌ 측정 실패 — timeout',
    ].join('\n')
    const pages = parseVitals(out)
    expect(pages).toHaveLength(2)
    expect(pages[1].failed).toBe(1)
    const v = judgeVitals(pages)
    expect(v[0]).toMatchObject({ ok: true, fcp: 600, lcp: 1900 })
    expect(v[1].ok).toBe(false)
    expect(judgeVitals([{ url: 'x', runs: [], failed: 3 }])[0].ok).toBe(false)
  })

  it('🔒 문서 대조의 구조 파일 목록이 check-platform-model-sync.mjs 와 같다', () => {
    const src = readFileSync(resolve(process.cwd(), 'scripts/check-platform-model-sync.mjs'), 'utf8')
    const block = src.slice(src.indexOf('const STRUCTURAL = ['), src.indexOf(']\n', src.indexOf('const STRUCTURAL = [')))
    const theirs = [...block.matchAll(/^\s*(\/\^.*\/),/gm)].map((m) => m[1])
    expect(theirs.length).toBeGreaterThan(0)
    expect(STRUCTURAL.map((r) => r.toString())).toEqual(theirs)
  })

  it('문서 대조: 구조 파일이 바뀌고 문서가 그대로면 신고, 문서도 바뀌었으면 조용', () => {
    expect(staleStructural(['src/worker/utils/fee-resolver.ts', 'README.md'])).toEqual(['src/worker/utils/fee-resolver.ts'])
    expect(staleStructural(['src/worker/utils/fee-resolver.ts', 'docs/design/urdeal-platform-model.md'])).toEqual([])
    expect(staleStructural(['src/pages/HomePage.tsx'])).toEqual([])
  })

  it('시각: DB 의 Z 없는 UTC 를 한국시간으로', () => {
    expect(toKst('2026-12-11 15:30:00')).toBe('12-12 00:30')
    expect(kstDate(-1, Date.parse('2026-12-11T16:00:00Z'))).toBe('2026-12-11')
  })
})
