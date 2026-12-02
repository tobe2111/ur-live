/**
 * 📒 **광고주 이메일 시트** (2026-12-02 대표 *"스프레드시트도 만들어서 관리할텐데 거기에 같이 이메일 수집한다."*).
 *
 *   대표가 관리하는 구글 시트의 `광고주` 탭에 사업자등록번호를 넣으면, 매시간 이메일·출처·확인일·상태 칸을 채운다.
 *   사람이 쓰는 칸(A 번호 · B 업체명 · G 메모)은 **읽기만** 하고 절대 쓰지 않는다. 우리가 쓰는 칸은 C~F 뿐이다.
 *
 *   이메일이 어디서 오나: 유어애즈 업체 풀(공공 원부 출처만 — company-email-lookup.ts). 풀에 번호가 없으면
 *   원부 단건 조회 대기열(company-bizno-queue.ts)에 올리고 '찾는 중' 으로 적는다 → 다음 회차에 채워진다.
 *
 *   지키는 것
 *     · 사람이 쓴 칸을 덮지 않는다(쓰기 범위가 행마다 `C{r}:F{r}`)
 *     · 이미 이메일이 있는 행 · 끝난 상태(없음·가려짐·폐업) 행은 다시 묻지 않는다(매시간 같은 일을 안 한다)
 *     · `valueInputOption=RAW` — 시트가 `=…` 을 수식으로 실행하지 않는다
 *     · throw 하지 않는다 — 결과를 `ads_sheets_last_sync_advertiser` 에 남긴다
 *   시트 주소: `platform_settings.ads_sheets_id_advertiser`(시트를 서비스계정 이메일에 편집자로 공유해야 한다).
 */
import type { Env } from '@/worker/types/env'
import { adsLeadsDb } from '../../../shared/ads/leads-db'
import { getToken, sheetsFetch } from './sheets-sync'
import { parseSheetId } from './pool-sheets-sync'
import { normalizeBusinessNos, lookupEmailsByBusinessNo, LOOKUP_MAX } from './company-email-lookup'
import { enqueueMissingBizNos, ensureBiznoQueue } from './company-bizno-queue'

export const ADV_SHEET_KEY = 'ads_sheets_id_advertiser'
export const ADV_STAMP_KEY = 'ads_sheets_last_sync_advertiser'
export const ADV_TAB = '광고주'
export const ADV_HEADER = ['사업자등록번호', '업체명', '이메일', '이메일 출처', '확인일', '상태', '메모'] as const
/** 한 회차가 읽는 최대 행 수 — 하루 2,000곳 × 10일. 넘으면 아래쪽은 다음에 시트를 나눠 관리한다. */
export const ADV_MAX_ROWS = 20_000
export const ADV_MAX_UPDATES = 5_000

export const STATUS = {
  found: '찾음',
  pending: '찾는 중',
  notInRegistry: '공공데이터에 없음',
  masked: '공개 이메일 없음',
  closed: '폐업·보류',
  badNo: '번호 확인 필요',
} as const
/** 이 상태면 다시 묻지 않는다. */
export const TERMINAL: ReadonlySet<string> = new Set([STATUS.notInRegistry, STATUS.masked, STATUS.closed, STATUS.badNo])

const SOURCE_LABEL: Record<string, string> = { commerce: '통신판매업 신고', govreg: '정부 등록부', registry: '공공 등록부' }

export const kstDay = (ms = Date.now()): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10)

type Cell = string | number | boolean | null | undefined
export interface AdvRowPlan { row: number; values: [string, string, string, string] }

/**
 * 읽은 행 → 이번에 물을 번호. (순수 — 시험이 고정한다)
 * @param rows A~F 값(2행부터)
 */
export function pickCandidates(rows: Cell[][]): { ask: Array<{ row: number; no: string }>; bad: number[] } {
  const ask: Array<{ row: number; no: string }> = []
  const bad: number[] = []
  rows.forEach((r, i) => {
    const raw = r?.[0]
    if (raw == null || String(raw).trim() === '') return
    const email = String(r?.[2] ?? '').trim()
    const status = String(r?.[5] ?? '').trim()
    if (email || TERMINAL.has(status)) return
    const no = normalizeBusinessNos([typeof raw === 'number' ? String(Math.round(raw)) : String(raw)])[0]
    if (!no) { if (status !== STATUS.badNo) bad.push(i + 2); return }
    ask.push({ row: i + 2, no })
  })
  return { ask, bad }
}

/** 풀에 있는 그 번호의 행(있으면). */
export interface PoolRow { active: number; merged_into: number | null; email: string | null }

/** 한 번호의 판정 → C~F 값. (순수) */
export function planRow(
  hit: { email: string; source: string | null } | undefined,
  pool: PoolRow | undefined,
  queueOutcome: string | null | undefined,
  today: string,
): [string, string, string, string] {
  if (hit) return [hit.email, SOURCE_LABEL[hit.source || ''] || hit.source || '', today, STATUS.found]
  if (pool) {
    // 풀에 있는데 안 나왔다: 내려간 행(폐업·보류)이거나, 이메일이 없거나 공공 출처가 아니다.
    const down = pool.active !== 1 || pool.merged_into != null
    return ['', '', today, down && pool.email ? STATUS.closed : STATUS.masked]
  }
  if (queueOutcome === 'none') return ['', '', today, STATUS.notInRegistry]
  if (queueOutcome === 'found') return ['', '', today, STATUS.masked]
  return ['', '', '', STATUS.pending] // 대기열에 있고 아직 안 물었다(또는 이번에 올렸다)
}

export const POOL_ROWS_SQL = `SELECT substr(l.company_key, 3) AS no, l.active AS active, l.merged_into AS merged_into, l.email AS email
  FROM json_each(?) j CROSS JOIN ad_company_leads l ON l.company_key = 'b:' || j.value`
export const QUEUE_ROWS_SQL = `SELECT q.business_no AS no, q.outcome AS outcome
  FROM json_each(?) j CROSS JOIN ad_bizno_lookup_queue q ON q.business_no = j.value`

async function stamp(env: Env, v: Record<string, unknown>): Promise<void> {
  await adsLeadsDb(env).prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)')
    .bind(ADV_STAMP_KEY, JSON.stringify({ ...v, at: new Date().toISOString() })).run().catch(() => null)
}

export interface AdvSyncResult { ok: boolean; skipped?: string; rows?: number; asked?: number; filled?: number; pending?: number; queued?: number; written?: number; error?: string }

export async function syncAdvertiserSheet(env: Env): Promise<AdvSyncResult> {
  const DB = adsLeadsDb(env)
  const idRow = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(ADV_SHEET_KEY).first<{ value: string }>().catch(() => null)
  const sheetId = parseSheetId(idRow?.value)
  if (!sheetId) return { ok: true, skipped: 'no_sheet' }
  const done = async (r: AdvSyncResult) => { await stamp(env, r as unknown as Record<string, unknown>); return r }
  try {
    const token = await getToken(env)
    if (!token) return done({ ok: false, error: 'NOT_CONFIGURED: GSHEETS_SA_EMAIL / GSHEETS_SA_KEY' })
    // 탭 보장 — 없으면 만들고 머리줄을 쓴다(머리줄이 비어 있을 때만).
    const meta = await sheetsFetch(token, sheetId, '?fields=sheets.properties(title)').catch(() => null)
    if (!meta?.ok) return done({ ok: false, error: `시트를 못 엽니다(HTTP ${meta?.status ?? '—'}) — 서비스계정에 편집자로 공유됐는지 확인` })
    const titles = ((await meta.json().catch(() => ({}))) as { sheets?: Array<{ properties?: { title?: string } }> }).sheets?.map(s => s.properties?.title || '') || []
    if (!titles.includes(ADV_TAB)) {
      await sheetsFetch(token, sheetId, ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [{ addSheet: { properties: { title: ADV_TAB, index: 0, gridProperties: { rowCount: ADV_MAX_ROWS + 1, columnCount: ADV_HEADER.length, frozenRowCount: 1 } } } }] }) }).catch(() => null)
    }
    const got = await sheetsFetch(token, sheetId, `/values/${encodeURIComponent(`${ADV_TAB}!A1:F${ADV_MAX_ROWS + 1}`)}?valueRenderOption=UNFORMATTED_VALUE`).catch(() => null)
    if (!got?.ok) return done({ ok: false, error: `읽기 실패(HTTP ${got?.status ?? '—'})` })
    const values = ((await got.json().catch(() => ({}))) as { values?: Cell[][] }).values || []
    if (!String(values[0]?.[0] ?? '').trim()) {
      await sheetsFetch(token, sheetId, `/values/${encodeURIComponent(`${ADV_TAB}!A1:G1`)}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [[...ADV_HEADER]] }) }).catch(() => null)
    }
    const { ask, bad } = pickCandidates(values.slice(1))
    const today = kstDay()
    const plans: AdvRowPlan[] = bad.map(row => ({ row, values: ['', '', today, STATUS.badNo] }))
    let filled = 0, pending = 0, queued = 0
    await ensureBiznoQueue(DB)
    for (let i = 0; i < ask.length && plans.length < ADV_MAX_UPDATES; i += LOOKUP_MAX) {
      const chunk = ask.slice(i, i + LOOKUP_MAX)
      const nos = [...new Set(chunk.map(c => c.no))]
      const hits = new Map((await lookupEmailsByBusinessNo(DB, nos, false)).map(h => [h.business_no, h]))
      const rest = nos.filter(n => !hits.has(n))
      const pool = new Map(((await DB.prepare(POOL_ROWS_SQL).bind(JSON.stringify(rest)).all<PoolRow & { no: string }>().catch(() => null))?.results || []).map(r => [r.no, r]))
      queued += await enqueueMissingBizNos(DB, rest.filter(n => !pool.has(n))).catch(() => 0)
      const qo = new Map(((await DB.prepare(QUEUE_ROWS_SQL).bind(JSON.stringify(rest)).all<{ no: string; outcome: string | null }>().catch(() => null))?.results || []).map(r => [r.no, r.outcome]))
      for (const c of chunk) {
        const v = planRow(hits.get(c.no), pool.get(c.no), qo.get(c.no), today)
        if (v[3] === STATUS.found) filled++
        if (v[3] === STATUS.pending) { pending++; if (String(values[c.row - 1]?.[5] ?? '') === STATUS.pending) continue } // 그대로면 안 쓴다
        plans.push({ row: c.row, values: v })
      }
    }
    let written = 0
    const todo = plans.slice(0, ADV_MAX_UPDATES)
    if (todo.length) {
      const w = await sheetsFetch(token, sheetId, '/values:batchUpdate', {
        method: 'POST',
        body: JSON.stringify({ valueInputOption: 'RAW', data: todo.map(p => ({ range: `${ADV_TAB}!C${p.row}:F${p.row}`, values: [p.values] })) }),
      }).catch(() => null)
      if (!w?.ok) return done({ ok: false, rows: values.length - 1, asked: ask.length, error: `쓰기 실패(HTTP ${w?.status ?? '—'})` })
      written = todo.length
    }
    return done({ ok: true, rows: Math.max(0, values.length - 1), asked: ask.length, filled, pending, queued, written })
  } catch (err) {
    return done({ ok: false, error: String((err as Error)?.message || err).slice(0, 160) })
  }
}
