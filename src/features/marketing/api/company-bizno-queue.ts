/**
 * 🔗 사업자번호 단건 조회 대기열 (2026-12-02 대표 *"하루에 약 2000개씩 모은다는데 그거 최대한 이메일을 모두 매일
 *    찾아내서 붙히고싶은데"* → "1,2 모두").
 *
 *   ur-team.com 광고주 번호를 조회했는데 우리 풀에 **그 번호가 아예 없으면**(원부 264만 중 우리가 가진 건 약 22%)
 *   여기 쌓는다. 공공데이터 수집 레인(2시간마다)이 번호로 통신판매 원부를 **한 건씩** 찾아 풀에 저장하고,
 *   다음 조회 때 그 이메일이 나간다.
 *
 *   지키는 것
 *     · 풀에 이미 있는 번호(이메일이 가려져 비었어도)는 안 쌓는다 — 같은 원부를 다시 물어도 같은 답이다
 *     · 한 번 확인한 번호는 다시 쌓이지 않는다(INSERT OR IGNORE) — 외부 쿼터를 지킨다
 *     · 🩸 원부가 번호 필터를 **무시하고** 아무 페이지나 돌려주면(파라미터 미지원) 남의 업체를 저장하게 된다 →
 *       돌아온 항목의 번호가 요청 번호와 **같은 것만** 쓰고, 다르면 `filter_ignored` 로 적고 그 회차를 멈춘다
 *     · 오류(쿼터·네트워크)는 확인 안 한 것으로 남긴다 — 다음 회차가 다시 한다
 */
import type { Env } from '@/worker/types/env'
import { adsLeadsDb } from '../../../shared/ads/leads-db'
import { runDdlOnce } from './ads-schema-guard'
import { COMMERCE_SERVICES, mapCommerceLead, parseCommerceBody, g, type RawCommerce } from './commerce-notify-collect'
import { serviceKeyParam } from './public-data-diag'
import { saveCompanyLeadsCounted } from './company-save'
import type { CompanyLead } from './company-discovery'

export const BIZNO_QUEUE_DDL = [
  `CREATE TABLE IF NOT EXISTS ad_bizno_lookup_queue (
    business_no TEXT PRIMARY KEY,
    requested_at TEXT NOT NULL DEFAULT (datetime('now')),
    checked_at TEXT,
    outcome TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_bizno_queue_pending ON ad_bizno_lookup_queue(checked_at, requested_at)',
]

export async function ensureBiznoQueue(DB: D1Database): Promise<void> {
  await runDdlOnce(DB, 'ads_ddl_bizno_queue', BIZNO_QUEUE_DDL)
}

/** 풀에 **번호 행이 아예 없는** 번호만 쌓는다(company_key UNIQUE 인덱스로 존재 확인). */
export const ENQUEUE_SQL = `INSERT OR IGNORE INTO ad_bizno_lookup_queue (business_no)
  SELECT j.value FROM json_each(?) j
  WHERE NOT EXISTS (SELECT 1 FROM ad_company_leads l WHERE l.company_key = 'b:' || j.value)`

export async function enqueueMissingBizNos(DB: D1Database, nos: string[]): Promise<number> {
  if (!nos.length) return 0
  await ensureBiznoQueue(DB)
  const r = await DB.prepare(ENQUEUE_SQL).bind(JSON.stringify(nos)).run().catch(() => null)
  return Number(r?.meta?.changes || 0)
}

export type BiznoOutcome = 'found_email' | 'found' | 'none' | 'filter_ignored' | 'error'

/** 응답 항목 → 이 번호의 판정. 요청 번호와 같은 항목만 믿는다. */
export function judgeBizno(no: string, items: RawCommerce[], msg?: string): { outcome: BiznoOutcome; lead?: CompanyLead } {
  const same = items.filter(it => g(it, 'brno', 'bizrno', 'bzmnRegNo').replace(/\D/g, '') === no)
  if (same.length) {
    const lead = mapCommerceLead(same[0]!)
    return { outcome: lead.email ? 'found_email' : 'found', lead }
  }
  if (items.length) return { outcome: 'filter_ignored' }
  if (msg && !/NODATA|데이터.*없|03/i.test(msg)) return { outcome: 'error' }
  return { outcome: 'none' }
}

export const MARK_SQL = `UPDATE ad_bizno_lookup_queue
  SET checked_at = datetime('now'),
      outcome = (SELECT json_extract(j.value, '$[1]') FROM json_each(?1) j WHERE json_extract(j.value, '$[0]') = ad_bizno_lookup_queue.business_no)
  WHERE business_no IN (SELECT json_extract(value, '$[0]') FROM json_each(?1))`

export interface BiznoRunStats {
  last_run: string; picked: number; checked: number; found_email: number; found: number; none: number
  errors: number; saved: number; filter_ignored: boolean; stopped_by?: 'deadline'; elapsed_ms: number; pending?: number; error?: string
}
const STATS_KEY = 'ads_bizno_lookup_stats'

/** 한 회차: 대기 번호를 최대 `max` 개, `concurrency` 개씩 원부에 묻는다. */
export async function processBiznoQueue(env: Env, opts: { max?: number; concurrency?: number; deadlineMs?: number } = {}): Promise<BiznoRunStats> {
  const max = opts.max ?? 150, conc = opts.concurrency ?? 8, deadline = Date.now() + (opts.deadlineMs ?? 15_000)
  const t0 = Date.now()
  const s: BiznoRunStats = { last_run: new Date().toISOString().slice(0, 19).replace('T', ' '), picked: 0, checked: 0, found_email: 0, found: 0, none: 0, errors: 0, saved: 0, filter_ignored: false, elapsed_ms: 0 }
  const DB = adsLeadsDb(env)
  const persist = async () => {
    s.elapsed_ms = Date.now() - t0
    await DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)').bind(STATS_KEY, JSON.stringify(s)).run().catch(() => null)
    return s
  }
  const key = env.PUBLIC_DATA_SERVICE_KEY || (env as unknown as { NTS_API_KEY?: string }).NTS_API_KEY || ''
  if (!key) { s.error = 'NOT_CONFIGURED'; return persist() }
  await ensureBiznoQueue(DB)
  const rows = (await DB.prepare('SELECT business_no FROM ad_bizno_lookup_queue WHERE checked_at IS NULL ORDER BY requested_at ASC LIMIT ?')
    .bind(max).all<{ business_no: string }>().catch(() => null))?.results || []
  s.picked = rows.length
  const svc = COMMERCE_SERVICES[0]! // 등록현황 = 이메일이 실리는 쪽
  const marks: Array<[string, BiznoOutcome]> = []
  const leads: CompanyLead[] = []
  for (let i = 0; i < rows.length && !s.filter_ignored; i += conc) {
    if (Date.now() > deadline) { s.stopped_by = 'deadline'; break }
    const chunk = rows.slice(i, i + conc).map(r => String(r.business_no))
    const res = await Promise.all(chunk.map(async (no) => {
      const url = `${svc.base}/${svc.op}?serviceKey=${serviceKeyParam(key)}&pageNo=1&numOfRows=10&type=json&_type=json&resultType=json&brno=${no}`
      const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
      if (!r || !r.ok) return { no, ...judgeBizno(no, [], r ? `HTTP ${r.status}` : 'network') }
      const p = parseCommerceBody(await r.text().catch(() => ''))
      return { no, ...judgeBizno(no, p.items, p.msg) }
    }))
    for (const x of res) {
      if (x.outcome === 'filter_ignored') { s.filter_ignored = true; marks.push([x.no, x.outcome]); continue }
      if (x.outcome === 'error') { s.errors++; continue } // 확인 안 한 것으로 남긴다
      s.checked++
      s[x.outcome]++
      if (x.lead) leads.push(x.lead)
      marks.push([x.no, x.outcome])
    }
  }
  if (leads.length) s.saved = (await saveCompanyLeadsCounted(DB, leads).catch(() => ({ inserted: 0 }))).inserted
  if (marks.length) await DB.prepare(MARK_SQL).bind(JSON.stringify(marks)).run().catch(() => null)
  s.pending = (await DB.prepare('SELECT COUNT(*) AS n FROM ad_bizno_lookup_queue WHERE checked_at IS NULL').first<{ n: number }>().catch(() => null))?.n ?? undefined
  return persist()
}
