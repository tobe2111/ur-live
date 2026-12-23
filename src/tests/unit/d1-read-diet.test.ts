/**
 * 📉 유어딜 D1 읽기 다이어트 — 2026-09-02 (9/1 계정 일일 읽기 한도 500만 행 초과 → 소비자 API 전체 500).
 *
 * 정적 감사(`docs/handoff/2026-09-02-d1-read-diet.md` §2-1)가 본진 읽기의 3대 원인으로 지목한
 * 5분 cron 셋(청소 33스캔 · 피드 캐시 20쿼리 · 예열)과 소품 4건의 수리를 고정한다.
 *
 *   ① 청소 티어 — GC 는 하루 1회, 시간 규칙은 매시, 분 단위 규칙만 매 틱. 호출부가 슬롯을 넘긴다
 *   ② 피드 캐시 지문 게이트 — 지문이 같으면 20개 쿼리 대신 computed_at 만 갱신, 다르면 전부 갱신 + 지문 저장
 *   ③ 피드 캐시 OR 분리 — `(status = ? OR ? = 'all')` 가 사라지고 등호/무술어로
 *   ④ 예열 — 동적 워밍 30분·정규화 하루 1회, HOT_PATHS 는 불변
 *   ⑤ 백업 `*​/5` 중복 배선 제거(전용 트리거만)
 *   ⑥ 하트비트 리더 PK 범위(LIKE 전수 스캔 제거) · 알림톡 존재 프로브(COUNT 제거) · 인덱스
 *
 * 못 막는 것: 실제 rows_read(런타임) — 배포 후 `cron_hb` 의 rr 로 판정한다(PR #1299 계량기).
 */
import { VOUCHER_CATEGORIES } from '@/shared/constants/voucher-categories'
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { feedCacheAgeMs } from '@/features/group-buy/api/feed-cache-age'
import { handleGroupBuyFeedCache, computeFeedFingerprint, FEED_FP_KEY, FEED_FORCE_REFRESH_MS, FEED_CHECKED_KEY } from '@/worker/cron/group-buy-feed-cache'
import { INDEX_REPAIRS } from '@/worker/routes/repair-schema/index-repairs'

const SCHEDULED = readFileSync('src/worker/scheduled.ts', 'utf8')
const CLEANUP = readFileSync('src/worker/cron/scheduled-cleanup.ts', 'utf8')
const CLEANUP_DAILY = readFileSync('src/worker/cron/scheduled-cleanup-daily.ts', 'utf8')
const PREWARM = readFileSync('src/worker/cron/cache-prewarm.ts', 'utf8')
const FEED = readFileSync('src/worker/cron/group-buy-feed-cache.ts', 'utf8')
const HB = readFileSync('src/worker/utils/cron-heartbeat.ts', 'utf8')
const ALIMTALK = readFileSync('src/worker/cron/retry-alimtalk.ts', 'utf8')

/** status 4 × category(전체 + VOUCHER_CATEGORIES) — 2026-10-20 생활 추가로 20 → 24. 카테고리 수에서 계산한다. */
const FULL_REFRESH = 4 * (1 + VOUCHER_CATEGORIES.length)

describe('① 청소 티어', () => {
  it('호출부가 슬롯으로 티어를 넘긴다 — 매시 :10 / 매일 19:20 UTC(04:20 KST)', () => {
    expect(SCHEDULED).toMatch(/handleScheduled\(env, \{ hourly: slotOpen\(\{ minute: 10 \}\), daily: slotOpen\(\{ minute: 20, hour: 19 \}\) \}\)/)
  })
  it('GC 섹션은 daily 모듈로 분리돼 게이트 하나 뒤에 있고, 시간 규칙은 hourly, 분 단위(3·6·14)는 게이트 없음', () => {
    const headersOf = (src: string) => [...src.matchAll(/^  \/\/ ── (\S+)/gm)].map((m) => m[1].replace(/\.$/, ''))
    const main = headersOf(CLEANUP), daily = headersOf(CLEANUP_DAILY)
    // 2026-09-15: +1 — 장바구니 의사 기록 청소(24). 섹션을 늘릴 때 이 수와 아래 목록을 같이 올린다.
    // 2026-10-14: +1 — 숙소 소개 문구 백필(25). 치유 코드가 어드민 POST 하나에만 걸려 **한 번도
    //   안 돌았고**(색인 49건이 대표가 지적한 옛 문장이었다) 매일 도는 자리로 옮겼다.
    //   ⚠️ 이 수를 올리는 것은 "새 섹션이 daily 게이트 뒤에 있다" 는 뜻이다 — 아래 목록도 같이 올린다.
    // 2026-10-31: +1 — 데모 숙소 중복 합치기(26). 같은 숙소로 갈라진 데모 상품을 한 상세로(대표 "방 옵션은 한 상세에서").
    // 2026-11-18: +1 — 기록 표 보관 기간(27, 대표 "1,2 모두 이상적으로"). 근거 `utils/log-retention.ts`.
    // 2026-11-18: +1 — 쿼리 플래너 통계 갱신(28). 라이브 sqlite_stat1 이 products=10행에 멈춰 있었다.
    // 2026-11-18: +1 — 같은 메일의 묵은 실패 행 정리(29).
    // 2026-11-18: +1 — 날짜만 적힌 이용권 기한 보정(30). 마지막 날 오전 9시에 끝나던 것.
    // 2026-12-23: +1 — 예시 숙박권 내리기(26-1). 매일 1회.
    expect(main.length + daily.length).toBe(43)
    // daily 섹션은 전부 분리 모듈에만 있다 — 본진 파일로 돌아오면 게이트 없이 5분마다 돈다.
    for (const t of ['8', '9', '9b', '15', '16', '16b', '17', '18', '19', '22', '22b', '🏁', '23', '24', '25', '26', '27']) {
      expect(daily, t).toContain(t)
      expect(main, t).not.toContain(t)
    }
    // 분리 모듈은 게이트를 모른다(호출부가 유일한 게이트) — 안에서 tiers 를 다시 보면 두 겹이 된다.
    expect(CLEANUP_DAILY).not.toMatch(/^\s+if \(tiers\./m)
    expect(CLEANUP_DAILY).toMatch(/export async function runDailyCleanup\(DB: D1Database, results: Record<string, number>\)/)
    // 본진의 유일한 daily 게이트 — 정확히 한 번, `if (tiers.daily)` 뒤에.
    expect((CLEANUP.match(/runDailyCleanup\(DB, results\)/g) || []).length).toBe(1)
    expect(CLEANUP).toMatch(/^  if \(tiers\.daily\) await runDailyCleanup\(DB, results\)$/m)
    const guardOf = (tok: string) => {
      const at = CLEANUP.indexOf(`  // ── ${tok}`)
      expect(at, tok).toBeGreaterThan(0)
      const before = CLEANUP.slice(Math.max(0, at - 120), at)
      const m = /if \(tiers\.(hourly|daily)\) \{[^\n]*\n$/.exec(before)
      return m ? m[1] : null
    }
    for (const t of ['2.', '4.', '10.', '12.', '13.', '20.', '22c.', '22d.']) expect(guardOf(t), t).toBe('hourly')
    for (const t of ['3.', '6.', '14.']) expect(guardOf(t), t).toBeNull()
    expect((CLEANUP.match(/if \(tiers\.hourly\) \{/g) || []).length).toBe(19)
    expect(CLEANUP).not.toMatch(/if \(tiers\.daily\) \{/)
  })
  it('인자 없이 부르면 전부 돈다(수동 트리거·테스트 하위호환)', () => {
    expect(CLEANUP).toMatch(/export const ALL_TIERS: CleanupTiers = \{ hourly: true, daily: true \}/)
    expect(CLEANUP).toMatch(/handleScheduled\(env: Env, tiers: CleanupTiers = ALL_TIERS\)/)
  })
  it('DISTINCT 가 PK 조회에서 사라졌다', () => {
    expect(CLEANUP).not.toContain('SELECT DISTINCT id FROM users')
  })
})

/** 지문 쿼리·게이트가 실제로 어느 SQL 을 돌리는지 기록하는 가짜 D1. */
function fakeFeedDb(opts: { prevFp?: string | null; prevAt?: string; fpRow?: Record<string, unknown> | null }) {
  const calls: string[] = []
  const stmtFor = (sql: string) => {
    const compact = sql.replace(/\s+/g, ' ').trim()
    const stmt = {
      bind: () => stmt,
      first: async () => {
        calls.push(compact)
        if (compact.includes('sqlite_master')) return { name: 'group_buy_feed_cache' }
        if (compact.startsWith('SELECT COUNT(*) AS n, MAX(id)')) return opts.fpRow === undefined ? { n: 5, mx: 9, u: 'x', act: 3, sold: 1, cur: 2, pr: 10, opr: 20, ln: 99 } : opts.fpRow
        if (compact.includes('FROM platform_settings WHERE key = ?')) return opts.prevFp === undefined ? null : { value: JSON.stringify({ fp: opts.prevFp, at: opts.prevAt ?? new Date().toISOString() }) }
        return null
      },
      all: async () => { calls.push(compact); return { results: [] } },
      run: async () => { calls.push(compact); return { meta: { changes: 20 } } },
    }
    return stmt
  }
  return { db: { prepare: stmtFor } as unknown as never, calls }
}

describe('② 피드 캐시 지문 게이트', () => {
  const FP = '5|9|x|3|1|2|10|20|99'
  it('지문이 같고 60분 안이면 확인 시각 한 줄만 적고 20개 쿼리를 안 돌린다', async () => {
    // 🧮 2026-11-18: 종전엔 24행 computed_at 을 매번 고쳐 썼다(하루 10,800줄) — 이제 platform_settings 한 줄.
    const { db, calls } = fakeFeedDb({ prevFp: FP })
    const out = await handleGroupBuyFeedCache({ DB: db } as never)
    expect(out).toMatchObject({ refreshed: 0, unchanged: true })
    expect(calls.filter((c) => c.startsWith('SELECT p.id')).length).toBe(0)
    expect(calls.some((c) => c.startsWith('UPDATE group_buy_feed_cache'))).toBe(false)
    expect(calls.some((c) => c.startsWith('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, datetime'))).toBe(true)
  })
  it('🧮 소비자는 computed_at 이 10분을 넘었을 때만 확인 시각을 본다', async () => {
    expect(readFileSync('src/features/group-buy/api/group-buy-public.routes.ts', 'utf8')).toMatch(/const ageMs = await feedCacheAgeMs\(DB, cached\.computed_at\)/)
    expect(FEED_CHECKED_KEY).toBe('gb_feed_cache_checked_at')
    const now = Date.parse('2026-11-18T12:00:00Z')
    let asked = 0
    const db = (checked: string | null) => ({ prepare: () => ({ first: async () => { asked++; return checked ? { value: checked } : null } }) }) as unknown as D1Database
    expect(await feedCacheAgeMs(db('2026-11-18 11:59:00'), '2026-11-18 11:58:00', now)).toBe(120_000)
    expect(asked, '신선하면 확인 시각을 안 읽는다').toBe(0)
    expect(await feedCacheAgeMs(db('2026-11-18 11:59:00'), '2026-11-18 11:00:00', now)).toBe(60_000)
    expect(await feedCacheAgeMs(db(null), '2026-11-18 11:00:00', now)).toBe(3_600_000)
  })
  it('지문이 다르면 전부 갱신하고 지문을 저장한다', async () => {
    const { db, calls } = fakeFeedDb({ prevFp: 'old' })
    const out = await handleGroupBuyFeedCache({ DB: db } as never)
    expect(out.refreshed).toBe(FULL_REFRESH)
    expect(calls.filter((c) => c.startsWith('SELECT p.id')).length).toBe(FULL_REFRESH)
    expect(calls.some((c) => c.startsWith('INSERT OR REPLACE INTO platform_settings') )).toBe(true)
  })
  it('지문이 같아도 마지막 전체 갱신이 60분을 넘었으면 전부 갱신한다(안전망)', async () => {
    const { db } = fakeFeedDb({ prevFp: FP, prevAt: new Date(Date.now() - FEED_FORCE_REFRESH_MS - 1000).toISOString() })
    expect((await handleGroupBuyFeedCache({ DB: db } as never)).refreshed).toBe(FULL_REFRESH)
  })
  it('지문 쿼리가 실패하면 종전대로 전부 갱신한다(게이트가 기능을 막지 않는다)', async () => {
    const { db, calls } = fakeFeedDb({ prevFp: FP, fpRow: null })
    expect((await handleGroupBuyFeedCache({ DB: db } as never)).refreshed).toBe(FULL_REFRESH)
    expect(calls.some((c) => c.startsWith('INSERT OR REPLACE INTO platform_settings'))).toBe(false)
    expect(await computeFeedFingerprint({ prepare: () => ({ bind: () => ({ first: async () => { throw new Error('no such column') } }) }) })).toBeNull()
    expect(FEED_FP_KEY).toBe('gb_feed_cache_fp')
  })
  it('③ 상태 OR 가 사라지고 지문 쿼리는 활성 이용권 행만 본다', () => {
    expect(FEED).not.toContain("OR ? = 'all'")
    expect(FEED).toMatch(/\$\{status === 'all' \? '' : 'AND p\.group_buy_status = \?'\}/)
    expect(FEED).toMatch(/FROM products WHERE category IN \(\$\{cats\.map\(\(\) => '\?'\)\.join\(','\)\}\) AND is_active = 1/)
  })
})

describe('④ 예열', () => {
  it('동적 워밍은 :00/:30, 정규화는 19:35 UTC 하루 1회 — HOT_PATHS 는 매 틱 그대로', () => {
    // 🔁 2026-10-12 재조준: 같은 호출에 `regionDigest`(지역 요약, `:15`) 가 **추가**됐다. 이 시험이
    //   지키는 불변식은 *동적 워밍은 `:00`·`:30`* · *정규화는 하루 1회* 두 가지이므로 **옵션이
    //   더 붙는 것은 막지 않는다**(막으면 새 옵션마다 남의 가드가 깨진다). 두 값만 정확히 본다.
    expect(SCHEDULED).toMatch(/handleCachePrewarm\(env, \{[^}]*dynamic: slotOpen\(\{ minute: 0 \}\) \|\| slotOpen\(\{ minute: 30 \}\)/)
    expect(SCHEDULED).toMatch(/handleCachePrewarm\(env, \{[\s\S]{0,200}?normalize: slotOpen\(\{ minute: 35, hour: 19 \}\)/)
    expect(PREWARM).toMatch(/if \(env\.DB && doNormalize\) \{\s*await normalizeSupplyProductData/)
    expect(PREWARM).toMatch(/if \(env\.DB && doDynamic\) \{/)
    // HOT_PATHS 자체호출은 옵션과 무관하다(잠금표)
    expect(PREWARM).toMatch(/HOT_PATHS\.map\(async \(path\) => \{/)
    expect(PREWARM).toMatch(/const doDynamic = opts\.dynamic \?\? true/)
  })
  it('prospects-commission-activate 는 매시 :40 (루프 200쿼리를 5분마다 돌리지 않는다)', () => {
    expect(SCHEDULED).toMatch(/if \(slotOpen\(\{ minute: 40 \}\)\) ctx\.waitUntil\(slotCron\('40 \* \* \* \*'\)\('prospects-commission-activate'/)
  })
})

describe('⑤⑥ 소품', () => {
  it('백업은 전용 트리거 한 곳에서만 배선된다', () => {
    expect((SCHEDULED.match(/\('d1-backup-chunked'/g) || []).length).toBe(1)
  })
  it('하트비트 리더는 LIKE 가 아니라 PK 범위로 읽는다', () => {
    expect(HB).not.toContain("key LIKE 'cron_hb:%'")
    expect(HB).not.toContain("key LIKE 'cron_cpu_death:%'")
    expect(HB).toContain("key >= 'cron_hb:' AND key < 'cron_hb;'")
    // ':' 의 다음 문자가 ';' — 범위가 실제로 접두를 감싼다
    expect(String.fromCharCode(':'.charCodeAt(0) + 1)).toBe(';')
  })
  it('알림톡 재시도는 COUNT 가 아니라 존재 프로브 + 인덱스', () => {
    expect(ALIMTALK).not.toContain('SELECT COUNT(*) as c FROM alimtalk_failures')
    expect(ALIMTALK).toMatch(/SELECT 1 AS c FROM alimtalk_failures[\s\S]*LIMIT 1/)
    expect(INDEX_REPAIRS.some((i) => i.name === 'idx_alimtalk_failures_retry' && /\(resolved, next_retry_at\)/.test(i.sql))).toBe(true)
  })
})
