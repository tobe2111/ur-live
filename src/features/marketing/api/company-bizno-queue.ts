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
export function judgeBizno(no: string, items: RawCommerce[], msg?: string): { outcome: BiznoOutcome; lead?: CompanyLead; masked?: boolean } {
  const same = items.filter(it => g(it, 'brno', 'bizrno', 'bzmnRegNo').replace(/\D/g, '') === no)
  if (same.length) {
    const lead = mapCommerceLead(same[0]!)
    // 원부가 이메일을 가려서 준 경우(`ab**@naver.com`) — 주소는 버리지만(mapCommerceLead) 가려졌다는 사실은 알린다
    const raw = g(same[0]!, 'rprsvEmladr', 'email', 'coEml', 'eml', 'emlAddr', 'coEmlAddr', 'rprsvEml', 'elctrnMailAdres')
    return { outcome: lead.email ? 'found_email' : 'found', lead, masked: !lead.email && raw.includes('*') }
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

export interface NowResult { business_no: string; outcome: BiznoOutcome; email?: string; masked?: boolean; source?: 'commerce' | 'govreg'; website?: string }
export const NOW_MAX = 100
export const NTS_STATUS_LABEL: Record<string, string> = { '01': '계속', '02': '휴업', '03': '폐업' }

/**
 * ⚡ **요청 때 바로** 원부에 묻는다 (2026-12-05 — 대기열이 2시간마다 돌아 ur-team.com 하루 수천 곳을 못 따라갔다:
 *   실측 23개 물음 → matched 0 · queued 23, 처리 0). 최대 `NOW_MAX` 개 · 10개씩 동시 · 마감 20초.
 *   결과는 대기열과 같은 규칙으로 풀에 저장하고 확인 표시를 남긴다(다음 조회는 풀에서 바로 나간다).
 *   필터 무시(남의 업체가 옴)가 보이면 거기서 멈춘다 — 대기열과 같은 안전장치.
 */
export async function lookupBiznoNow(env: Env, nos: string[], opts: { concurrency?: number; deadlineMs?: number } = {}): Promise<{ results: NowResult[]; filter_ignored: boolean; error?: string }> {
  const key = env.PUBLIC_DATA_SERVICE_KEY || (env as unknown as { NTS_API_KEY?: string }).NTS_API_KEY || ''
  if (!key) return { results: [], filter_ignored: false, error: 'NOT_CONFIGURED' }
  const DB = adsLeadsDb(env)
  await ensureBiznoQueue(DB)
  const list = [...new Set(nos)].slice(0, NOW_MAX)
  const conc = opts.concurrency ?? 10, deadline = Date.now() + (opts.deadlineMs ?? 20_000)
  const svc = COMMERCE_SERVICES[0]!
  const results: NowResult[] = []
  const marks: Array<[string, BiznoOutcome]> = []
  const leads: CompanyLead[] = []
  let filterIgnored = false
  for (let i = 0; i < list.length && !filterIgnored && Date.now() < deadline; i += conc) {
    const res = await Promise.all(list.slice(i, i + conc).map(async (no) => {
      const url = `${svc.base}/${svc.op}?serviceKey=${serviceKeyParam(key)}&pageNo=1&numOfRows=10&type=json&_type=json&resultType=json&brno=${no}`
      const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
      if (!r || !r.ok) return { no, ...judgeBizno(no, [], r ? `HTTP ${r.status}` : 'network') }
      const p = parseCommerceBody(await r.text().catch(() => ''))
      return { no, ...judgeBizno(no, p.items, p.msg) }
    }))
    for (const x of res) {
      if (x.outcome === 'filter_ignored') { filterIgnored = true; continue }
      if (x.outcome === 'error') { results.push({ business_no: x.no, outcome: 'error' }); continue }
      results.push({ business_no: x.no, outcome: x.outcome, ...(x.lead?.email ? { email: x.lead.email, source: 'commerce' as const } : {}), ...(x.masked ? { masked: true } : {}) })
      if (x.lead) leads.push(x.lead)
      marks.push([x.no, x.outcome])
    }
  }
  // 🏛️ 통신판매 원부에 이메일이 없는 번호는 **나라장터 조달업체 원부**에서 홈페이지·전화·대표자명을 보강한다(2026-12-06 정정).
  //   나라장터엔 이메일 칸이 없다(공식 명세 실측) — 이메일은 통신판매로만 나온다. 나라장터는 유어애즈 업체 풀에 홈페이지/전화를
  //   채우고(④ 정보 최대 수집), 그 홈페이지는 뒤에 하단 이메일 읽기(계약/동의 모드)로 이어질 수 있다. 이메일을 지어내지 않는다.
  const second = results.filter(r => !r.email && !r.masked && (r.outcome === 'none' || r.outcome === 'found')).map(r => r.business_no)
  if (second.length && Date.now() < deadline) {
    let diag: unknown = null
    const nara = await naraByBizno(key, second, { concurrency: conc, deadline, onDiag: (d) => { diag = { at: new Date().toISOString(), ...d } } })
    for (const n of nara.found) {
      const r = results.find(x => x.business_no === n.business_no)
      if (r) { r.source = 'govreg'; if (n.website) r.website = n.website } // 이메일은 설정하지 않는다(없다)
      leads.push(n.lead)
    }
    if (diag) try { await DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)').bind('ad_nara_diag', JSON.stringify(diag)).run() } catch { /* 진단 기록은 실패해도 조회를 막지 않는다 */ }
  }
  if (leads.length) await saveCompanyLeadsCounted(DB, leads).catch(() => null)
  if (marks.length) {
    await DB.prepare(ENQUEUE_SQL).bind(JSON.stringify(marks.map(m => m[0]))).run().catch(() => null)
    await DB.prepare(MARK_SQL).bind(JSON.stringify(marks)).run().catch(() => null)
  }
  return { results, filter_ignored: filterIgnored }
}

/** 국세청 사업자 상태(계속·휴업·폐업) — 100개씩. 실패한 묶음은 비운 채 둔다(fail-soft). */
export async function ntsStatus(env: Env, nos: string[]): Promise<Record<string, string>> {
  const key = env.PUBLIC_DATA_SERVICE_KEY || (env as unknown as { NTS_API_KEY?: string }).NTS_API_KEY || ''
  const out: Record<string, string> = {}
  if (!key) return out
  const list = [...new Set(nos)].slice(0, 500)
  for (let i = 0; i < list.length; i += 100) {
    const r = await fetch(`https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=${serviceKeyParam(key)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ b_no: list.slice(i, i + 100) }), signal: AbortSignal.timeout(10_000),
    }).catch(() => null)
    if (!r || !r.ok) continue
    const j = await r.json().catch(() => null) as { data?: Array<{ b_no?: string; b_stt_cd?: string }> } | null
    for (const d of j?.data || []) {
      const no = String(d.b_no || '').replace(/\D/g, ''), code = String(d.b_stt_cd || '').trim()
      if (no && NTS_STATUS_LABEL[code]) out[no] = NTS_STATUS_LABEL[code]!
    }
  }
  return out
}

/**
 * 나라장터 조달업체 기본정보(UsrInfoService02/getPrcrmntCorpBasicInfo02)를 사업자번호로 찾는다.
 *
 * 🩸 **2026-12-06 정정 — 이 원부엔 이메일 칸이 없다.** 공식 명세(조달청 OpenAPI 참고자료 1.1, swagger 실측)로
 *   확인: 응답 필드는 `bizno · corpNm · engCorpNm · opbizDt · adrs · telNo · faxNo · hmpgAdrs · ceoNm …` 뿐이고
 *   **이메일 항목이 아예 없다.** 그래서 전에 찾던 `emailAdrs` 는 **존재하지 않는 칸**이었고, "파라미터가 틀려
 *   0건"이 아니라 **원래 이메일을 못 주는 API** 였다(파라미터 `inqryDiv=3&bizno=숫자` 는 명세 예시와 같아 맞다).
 *   ⇒ 이메일은 통신판매 원부로만 나온다. 나라장터는 대신 **홈페이지(hmpgAdrs)·전화·대표자명**을 유어애즈 업체 풀에
 *   보강한다(유어애즈 ④ 정보 최대 수집). 이 환경은 data.go.kr 차단이라 라이브 확인용 진단을 `onDiag` 로 흘린다.
 *
 * ⚠️ 돌아온 항목의 번호가 요청과 **같은 것만** 쓰고, 다르면(필터 무시) 그 회차를 멈춘다(통신판매와 같은 안전장치).
 */
export const NARA_BASE = 'https://apis.data.go.kr/1230000/ao/UsrInfoService02/getPrcrmntCorpBasicInfo02'
export interface NaraEnrich { business_no: string; website: string | null; phone: string | null; lead: CompanyLead }
export async function naraByBizno(key: string, nos: string[], opts: { concurrency?: number; deadline?: number; onDiag?: (d: { business_no: string; items: number; fields: string[]; sample: string }) => void } = {}): Promise<{ found: NaraEnrich[]; filter_ignored: boolean }> {
  const conc = opts.concurrency ?? 10, deadline = opts.deadline ?? Date.now() + 15_000
  const found: NaraEnrich[] = []
  let ignored = false, diagged = false
  const clean = (v: string) => { const s = (v || '').trim(); return s && !s.includes('*') ? s : '' }
  for (let i = 0; i < nos.length && !ignored && Date.now() < deadline; i += conc) {
    const res = await Promise.all(nos.slice(i, i + conc).map(async (no) => {
      const r = await fetch(`${NARA_BASE}?serviceKey=${serviceKeyParam(key)}&pageNo=1&numOfRows=10&type=json&inqryDiv=3&bizno=${no}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
      if (!r || !r.ok) return { no, items: [] as RawCommerce[], body: '' }
      const body = await r.text().catch(() => '')
      return { no, items: parseCommerceBody(body).items, body }
    }))
    for (const { no, items, body } of res) {
      // 라이브 확인용: 첫 응답의 항목 수·필드 이름·본문 일부를 한 번만 흘린다(data.go.kr 차단 환경의 유일한 ground truth).
      if (!diagged && opts.onDiag) { diagged = true; const it0 = items[0] || {}; opts.onDiag({ business_no: no, items: items.length, fields: Object.keys(it0 as object).slice(0, 30), sample: body.slice(0, 500) }) }
      const same = items.filter(it => g(it, 'bizno', 'brno', 'bizRegNo', 'bzmnRegNo').replace(/\D/g, '') === no)
      if (!same.length) { if (items.length) ignored = true; continue }
      const it = same[0]!
      const website = clean(g(it, 'hmpgAdrs', 'homepage', 'hmpg')) || null
      const phone = clean(g(it, 'telNo', 'telno', 'phone')) || null
      const ceo = clean(g(it, 'ceoNm', 'rprsntvNm'))
      if (!website && !phone) continue // 보강할 게 없으면 건너뛴다(이메일은 어차피 없다)
      found.push({ business_no: no, website, phone, lead: {
        company_name: g(it, 'corpNm', 'prcrmntCorpNm', 'entrpsNm', 'cmpnyNm') || no, category: '조달등록', subcategory: null, tier: 4,
        region: g(it, 'rgnNm') || null, address: g(it, 'adrs', 'addr', 'corpAdrs') || null, phone, email: null, website,
        business_no: no, description: `나라장터 조달등록업체${ceo ? ` · 대표 ${ceo}` : ''}`, contact_source: 'govreg', source: 'nara', source_keyword: 'bizno-lookup',
      } as CompanyLead })
    }
  }
  return { found, filter_ignored: ignored }
}

