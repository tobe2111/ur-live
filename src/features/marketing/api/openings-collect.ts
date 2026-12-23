/**
 * 🎉 **새로 연 가게만** 허가 날짜로 하루씩 받는다 (2026-12-23 대표 "응 모두 해줘").
 *
 * ## 왜 따로 만드나
 * `/new-openings`·`/area-report` 의 재료가 멈춰 있었다. 라이브 실측(2026-12-23): 가장 최근 개업이 서울 10-23 ·
 * 인천 10-26 · 나머지도 12-04, 서울·부산·대구·인천·울산·대전은 카페·미용이 0곳, 전남·광주와 제주만 많았다.
 * 기존 레인(`localdata-collect.ts`)은 **변동일** 조건을 옛 이름(`lastModTsBgn/End`)으로 보내는데, 이관된 포털의
 * 공식 조건은 `cond[필드::연산]` 모양이다(data.go.kr 15154916 영문 명세: `cond[LCPMT_YMD::GTE]`·`cond[LCPMT_YMD::LT]`).
 * 그 레인은 업종당 600건(100건 × 6쪽)에서 끊기므로, 조건이 안 먹으면 늘 목록의 같은 앞부분만 받는다.
 * 여기서는 그 레인을 고치는 대신 화면이 쓰는 것(최근 개업)을 **허가일로 곧장** 묻는다.
 *
 * ## 조건이 먹었는지 매번 확인한다
 * 이 서비스는 모르는 조건을 **조용히 무시**하고 200 을 준다. 그래서 받은 줄의 허가일이 물어본 날과 하나라도 다르면
 * 저장하지 않고 `FILTER_IGNORED` 로 멈춘다. 날짜 표기(YYYYMMDD / YYYY-MM-DD)는 명세에서 못 봐서 라이브가 고른다.
 *
 * ## 무엇을 언제 다시 받나
 * 어제부터 90일 전까지 새 날부터. 허가는 며칠 늦게 올라오므로 7일 안은 매일, 30일 안은 7일마다 다시 받는다.
 * 요청은 회차당 최대 `RUN_REQUESTS`, 끊긴 자리(날·업종·쪽)를 남겨 다음 회차가 잇는다. 저장은 멱등이다.
 */
import type { Env } from '@/worker/types/env'
import { ensureProspectSchema, saveProspects, LICENSE_UPJONG, type StoreProspect } from './store-prospects'
import { fetchLicenseUrl, toProspect } from './localdata-collect'
import { serviceKeyParam } from './public-data-diag'
import { envSubreqCap } from './collect-budget'
import type { FetchBudget } from './influencer-discovery'
import { adsLeadsDb } from '../../../shared/ads/leads-db'

/** 화면이 보여 주는 세 업종(`new-openings-public.routes.ts` OPENING_CATEGORIES 와 같다). */
export const OPENING_ENDPOINTS = ['general_restaurants', 'rest_cafes', 'beauty_salons'] as const
export const OPENING_WINDOW_DAYS = 90
const RUN_REQUESTS = 40
/** 정부 서버가 안 받으면 한 요청이 20초를 다 쓴다. 40초로는 두 번 실패하면 끝이었다(알람은 부모 없이 도는 별도 실행이라 길어도 된다). */
const RUN_MS = 120_000
/** 잠깐 못 받은 것(서버 무응답·5xx)은 같은 쪽을 다시 묻고, 그래도 안 되면 그날만 건너뛴다. 2026-12-23 라이브: 522 한 번에 그 시간 수집이 통째로 끝났다. */
const RETRIES = 2
const RETRY_WAIT_MS = 500
const MAX_BAD_DAYS = 3
export const isTransient = (msg: string): boolean => /HTTP 5\d\d|네트워크 오류/.test(msg)
const PAGE = 100
const MAX_PAGES = 30
const STATE_KEY = 'ads_openings_state'
const STATS_KEY = 'ads_openings_stats'
export type DateStyle = 'plain' | 'dash'

export interface OpeningsState {
  style?: DateStyle
  /** 허가일 → 마지막으로 끝까지 받은 날(한국 날짜, YYYYMMDD). */
  seen: Record<string, string>
  at?: { day: string; ei: number; page: number }
}

const DAY = 86400_000
export const kstYmd = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, '')
const toMs = (ymd: string): number => Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8))
const shift = (ymd: string, days: number): string => new Date(toMs(ymd) + days * DAY).toISOString().slice(0, 10).replace(/-/g, '')
const styled = (ymd: string, s: DateStyle): string => (s === 'dash' ? `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}` : ymd)

/** 오늘 받아야 할 허가일. 끊긴 날이 먼저, 그다음 새 날부터. */
export function dueDays(state: OpeningsState, today: string): string[] {
  const out: string[] = []
  for (let age = 1; age <= OPENING_WINDOW_DAYS; age++) {
    const day = shift(today, -age)
    const last = state.seen[day]
    const since = last ? Math.round((toMs(today) - toMs(last)) / DAY) : Infinity
    if (since >= (age <= 7 ? 1 : age <= 30 ? 7 : Infinity)) out.push(day)
  }
  const cut = state.at?.day
  return cut && out.includes(cut) ? [cut, ...out.filter((d) => d !== cut)] : out
}

export function openingsUrl(base: string, endpoint: string, keyParam: string, from: string, before: string, style: DateStyle, page: number, size = PAGE): string {
  const cond = (op: string, v: string) => `${encodeURIComponent(`cond[LCPMT_YMD::${op}]`)}=${styled(v, style)}`
  return `${base}/${endpoint}/info?serviceKey=${keyParam}&pageNo=${page}&numOfRows=${size}&returnType=json&type=json&${cond('GTE', from)}&${cond('LT', before)}`
}

const inRange = (r: StoreProspect, from: string, before: string): boolean => !!r.apv_perm_ymd && r.apv_perm_ymd >= from && r.apv_perm_ymd < before

/** 두 표기 중 **물어본 기간의 줄만 돌려주는** 것을 고른다. 둘 다 아니면 null(이유는 `why`). */
export async function pickDateStyle(ask: (style: DateStyle, from: string, before: string) => Promise<{ rows: StoreProspect[]; msg?: string }>, today: string): Promise<{ style: DateStyle | null; why: string }> {
  const from = shift(today, -28), before = shift(today, -21), why: string[] = []
  for (const style of ['plain', 'dash'] as const) {
    const { rows, msg } = await ask(style, from, before)
    if (rows.length && rows.every((r) => inRange(r, from, before))) return { style, why: '' }
    why.push(`${style}: ${msg ? msg.slice(0, 80) : rows.length ? '기간 밖 줄이 섞였다' : '0건'}`)
  }
  return { style: null, why: why.join(' / ') }
}

export interface OpeningsStats {
  last_run: string; found: number; saved: number; days_done: number; days_left: number; requests: number; newest: string | null
  diag: { configured: boolean; error?: string; style?: DateStyle }
}

export async function runOpeningsCollect(env: Env, nowMs = Date.now()): Promise<OpeningsStats | { skipped: string }> {
  const e = env as unknown as { ADS_LOCALDATA_SERVICE_KEY?: string; ADS_LOCALDATA_ENDPOINT?: string; NTS_API_KEY?: string }
  const DB = adsLeadsDb(env)
  const ddl = await ensureProspectSchema(DB)
  const today = kstYmd(nowMs)
  const key = e.ADS_LOCALDATA_SERVICE_KEY || env.PUBLIC_DATA_SERVICE_KEY || e.NTS_API_KEY || ''
  const base = e.ADS_LOCALDATA_ENDPOINT || 'https://apis.data.go.kr/1741000'
  const budget: FetchBudget = { left: Math.max(0, Math.min(RUN_REQUESTS, envSubreqCap(env) - 10) - ddl), /* 10 = 상태·저장 쓰기 몫 */ limitHit: false, deadline: Date.now() + RUN_MS }
  const allowance = budget.left
  let state: OpeningsState = { seen: {} }
  try {
    const row = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(STATE_KEY).first<{ value: string }>()
    const v = row?.value ? (JSON.parse(row.value) as OpeningsState) : null
    if (v && typeof v.seen === 'object' && v.seen) state = v
  } catch { /* 상태가 없거나 깨졌으면 처음부터(저장이 멱등이라 안전하다) */ }

  if (key && state.style && !dueDays(state, today).length) return { skipped: 'nothing_due' } // 매시간 깨지만 받을 날이 없으면 여기서 끝
  let found = 0, saved = 0, done = 0, badDays = 0, lastBad = '', error: string | undefined
  const kp = serviceKeyParam(key)
  const ask = async (endpoint: string, style: DateStyle, from: string, before: string, page: number, size = PAGE) => {
    const r = await fetchLicenseUrl(openingsUrl(base, endpoint, kp, from, before, style, page, size), budget)
    return { count: r.count, msg: r.msg, rows: r.items.map((it) => toProspect(it, endpoint, LICENSE_UPJONG[endpoint])) }
  }
  const out = () => budget.left <= 0 || !!budget.limitHit || Date.now() >= (budget.deadline || 0)

  if (!key) error = 'NOT_CONFIGURED: 공공데이터 열쇠 없음'
  if (!error && !state.style) {
    const p = await pickDateStyle((style, from, before) => ask(OPENING_ENDPOINTS[0], style, from, before, 1, 20), today)
    if (p.style) state.style = p.style
    else error = `FILTER_IGNORED: 허가일 조건이 안 먹는다 (${p.why})`
  }
  const due = error ? [] : dueDays(state, today)
  for (const day of due) {
    if (error || out()) break
    const before = shift(day, 1)
    const from = state.at?.day === day ? state.at : { day, ei: 0, page: 1 }
    let finished = true
    for (let ei = from.ei; ei < OPENING_ENDPOINTS.length && finished; ei++) {
      for (let page = ei === from.ei ? from.page : 1; page <= MAX_PAGES; page++) {
        state.at = { day, ei, page }
        if (out()) { finished = false; break }
        let r = await ask(OPENING_ENDPOINTS[ei], state.style!, day, before, page)
        for (let n = 0; n < RETRIES && !r.count && r.msg && isTransient(r.msg) && !out(); n++) {
          await new Promise((ok) => setTimeout(ok, RETRY_WAIT_MS))
          r = await ask(OPENING_ENDPOINTS[ei], state.style!, day, before, page)
        }
        if (r.msg && !r.count && isTransient(r.msg)) { // 이 날은 못 받았다. 받은 것으로 치지 않고 다음 날로 간다(한 날이 막혀 나머지가 굶지 않게).
          lastBad = `API: ${r.msg.slice(0, 160)}`; badDays++; state.at = undefined; finished = false; break
        }
        if (r.msg && !r.count) { if (/정상|INFO-000|NORMAL/i.test(r.msg)) break; error = `API: ${r.msg.slice(0, 160)}`; finished = false; break }
        if (r.rows.some((x) => !inRange(x, day, before))) { error = `FILTER_IGNORED: ${day} 을 물었는데 다른 날이 왔다`; state.style = undefined; finished = false; break }
        const rows = r.rows.filter((x) => x.opn_sf_team_code && x.mgt_no && x.biz_name)
        found += rows.length
        saved += await saveProspects(DB, rows, today).catch(() => 0)
        if (r.count < PAGE) break
      }
    }
    if (finished) { state.seen[day] = today; state.at = undefined; done++ }
    if (badDays >= MAX_BAD_DAYS) break // 서버가 통째로 쉬는 중이다. 다음 회차에 다시 묻는다.
  }
  if (!error && lastBad && !done) error = lastBad // 하루라도 끝까지 받았으면 정상으로 본다
  const floor = shift(today, -OPENING_WINDOW_DAYS)
  state.seen = Object.fromEntries(Object.entries(state.seen).filter(([d]) => d >= floor))
  const newest = (await DB.prepare("SELECT MAX(apv_perm_ymd) AS d FROM store_prospects WHERE active = 1 AND category = '일반음식점' AND apv_perm_ymd <= ?")
    .bind(today).first<{ d: string | null }>().catch(() => null))?.d ?? null
  // 다 받았는데도 최신 개업이 열흘 넘게 묵었으면 조용히 넘기지 않는다(이번 사고가 두 달 동안 안 보인 이유).
  if (!error && newest && newest < shift(today, -10) && due.length === done) error = `STALE: 가장 최근 개업이 ${newest}`
  const stats: OpeningsStats = {
    last_run: new Date(nowMs).toISOString().slice(0, 19).replace('T', ' '), found, saved, days_done: done, days_left: Math.max(0, due.length - done),
    requests: allowance - budget.left, newest, diag: { configured: !!key, error, style: state.style },
  }
  const put = DB.prepare('INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)')
  await DB.batch([put.bind(STATE_KEY, JSON.stringify(state)), put.bind(STATS_KEY, JSON.stringify(stats))]).catch(() => null)
  return stats
}
