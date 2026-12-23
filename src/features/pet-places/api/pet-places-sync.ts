/**
 * 🐶 관광공사 반려동물 동반여행 서비스에서 부산 장소와 동반 조건을 받아 둔다 (2026-12-23 대표 "응 만들어줘").
 *
 * 언제: 공개 API(`pet-places.routes.ts`)가 불릴 때 응답 뒤에서 조금씩. 캐시 예열이 그 주소를 계속 부르므로 cron 이 따로 없다.
 *   목록은 7일마다, 장소별 조건은 처음 한 번과 30일마다. 한 번에 조건 `DETAILS_PER_RUN` 곳(하루 1,000번 한도 안).
 * 열쇠: 이미 있는 공공데이터포털 열쇠를 쓴다. 그 계정에서 이 서비스를 **활용신청**해야 응답이 온다(안 했으면 `APPLY_NEEDED`).
 * 지키는 것:
 *   - 목록은 소문자(`contentid`), 조건은 카멜(`acmpyTypeCd`)로 온다. 대소문자를 안 가리고 읽는다.
 *   - 조건 응답에 다른 장소가 섞여 올 수 있어 물어본 번호의 것만 쓴다.
 *   - 지역 조건이 안 먹어 다른 지역이 섞이면 저장하지 않고 멈춘다(이 포털은 모르는 조건을 조용히 무시한다).
 *   - 목록을 끝까지 받았을 때만, 목록에서 사라진 장소를 내린다.
 * 못 보는 것: 관광공사 정보가 지금도 맞는지. 화면이 "가기 전에 확인" 을 말한다.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { describePublicDataFailure, serviceKeyParam } from '../../marketing/api/public-data-diag'
import { PET_KINDS } from '../../../shared/pet-places-page'

const BASE = 'https://apis.data.go.kr/B551011/KorPetTourService2'
const BUSAN_AREA_CODE = '6'
const PAGE = 500
const MAX_PAGES = 4
export const DETAILS_PER_RUN = 20
const PARALLEL = 5
const DAY = 86400_000
export const PET_STATE_KEY = 'pet_places_busan_state'

export const PET_TABLES = [
  { name: 'pet_places', sql: `CREATE TABLE IF NOT EXISTS pet_places (
      content_id TEXT PRIMARY KEY,
      area TEXT NOT NULL,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      gu TEXT,
      addr TEXT,
      lat REAL,
      lng REAL,
      scope TEXT,
      animals TEXT,
      need TEXT,
      etc TEXT,
      img TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      listed_at TEXT NOT NULL,
      checked_at TEXT
    )` },
  { name: 'idx_pet_places_area', sql: `CREATE INDEX IF NOT EXISTS idx_pet_places_area ON pet_places(area, active, gu)` },
]
const ensured = new WeakSet<object>()
export async function ensurePetTables(DB: D1Database): Promise<void> {
  if (ensured.has(DB as unknown as object)) return
  for (const t of PET_TABLES) await DB.prepare(t.sql).run()
  ensured.add(DB as unknown as object)
}

type Raw = Record<string, unknown>
const field = (o: Raw, name: string): string => {
  const k = Object.keys(o).find((x) => x.toLowerCase() === name.toLowerCase())
  return k ? String(o[k] ?? '') : ''
}
/** 태그와 줄바꿈을 걷고 한 줄로. 비었거나 '없음' 뿐이면 null. */
export function cleanText(v: string, max = 120): string | null {
  const s = v.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/(^|\s)[-•*]\s+/g, '$1').replace(/\s+/g, ' ').trim()
  if (!s || /^(해당\s*없음|정보\s*없음|없음|-)$/.test(s)) return null
  return s.length > max ? `${s.slice(0, max - 1).trim()}…` : s
}
export const guOf = (addr: string): string | null => /^부산\S*\s+(\S+[구군])(?:\s|$)/.exec(addr.trim())?.[1] ?? null

export interface ListRow { id: string; kind: string; name: string; gu: string | null; addr: string; lat: number | null; lng: number | null; img: string | null }
/** 쓸 수 있는 사진만: 공공누리 1유형(출처표시, `Type1`). `Type3` 은 변경 금지라 잘라 쓰는 목록 사진에 못 쓴다. 표시가 없으면 안 쓴다. */
export function photoOf(o: Raw): string | null {
  if (field(o, 'cpyrhtDivCd') !== 'Type1') return null
  const u = (field(o, 'firstimage') || field(o, 'firstimage2')).trim().replace(/^http:/, 'https:')
  return /^https:\/\/([a-z0-9-]+\.)*visitkorea\.or\.kr\/[^\s"'<>]+$/i.test(u) ? u : null
}
/** 목록 응답 → 싣는 종류의 부산 장소. `foreign` 은 부산이 아닌 줄 수. */
export function parseList(body: unknown): { total: number; count: number; foreign: number; rows: ListRow[] } | null {
  const b = (body as { response?: { header?: { resultCode?: unknown }; body?: { totalCount?: unknown; items?: { item?: unknown } | string } } })?.response
  if (!b?.body || !/^0+$/.test(String(b.header?.resultCode ?? ''))) return null
  const it = typeof b.body.items === 'object' && b.body.items ? b.body.items.item : []
  const items = (Array.isArray(it) ? it : it ? [it] : []) as Raw[]
  let foreign = 0
  const rows: ListRow[] = []
  for (const o of items) {
    const addr = field(o, 'addr1').trim(), id = field(o, 'contentid'), name = cleanText(field(o, 'title'), 80), kind = PET_KINDS[field(o, 'contenttypeid')]
    if (addr && !addr.startsWith('부산')) { foreign++; continue }
    if (!/^\d+$/.test(id) || !name || !kind || !addr) continue
    const lat = Number(field(o, 'mapy')), lng = Number(field(o, 'mapx'))
    const ok = lat > 33 && lat < 39 && lng > 124 && lng < 132
    rows.push({ id, kind, name, gu: guOf(addr), addr, lat: ok ? lat : null, lng: ok ? lng : null, img: photoOf(o) })
  }
  return { total: Number(b.body.totalCount) || 0, count: items.length, foreign, rows }
}

export interface Detail { scope: string | null; animals: string | null; need: string | null; etc: string | null; banned: boolean }
/** 조건 응답 → 물어본 장소의 조건. 응답이 이상하면 null, 조건이 비었으면 빈 값. */
export function parseDetail(body: unknown, id: string): Detail | null {
  const b = (body as { response?: { header?: { resultCode?: unknown }; body?: { items?: { item?: unknown } | string } } })?.response
  if (!b?.body || !/^0+$/.test(String(b.header?.resultCode ?? ''))) return null
  const it = typeof b.body.items === 'object' && b.body.items ? b.body.items.item : []
  const o = ((Array.isArray(it) ? it : it ? [it] : []) as Raw[]).find((x) => field(x, 'contentid') === id) ?? {}
  const scopeRaw = cleanText(field(o, 'acmpyTypeCd'), 40), animals = cleanText(field(o, 'acmpyPsblCpam'), 80)
  const guideOnly = !!animals && /안내견|보조견|도우미견/.test(animals) && !/반려|견종|소형|중형|대형|강아지/.test(animals)
  return {
    scope: scopeRaw && scopeRaw.replace('전구역', '전 구역').replace('일부구역', '일부 구역만').replace(/동반\s*가능/, '동반 가능'),
    animals, need: cleanText(field(o, 'acmpyNeedMtr')), etc: cleanText(field(o, 'etcAcmpyInfo')),
    banned: guideOnly || /불가|금지/.test(scopeRaw || ''),
  }
}

type State = { next_at: number; listed_at?: number; state: string }
async function getJson(op: string, key: string, q: string, deadline: number): Promise<{ body?: unknown; error?: string }> {
  const left = Math.min(8000, deadline - Date.now())
  if (left < 500) return { error: 'TIME' }
  let res: Response | null = null
  try {
    res = await fetch(`${BASE}/${op}?serviceKey=${key}&MobileOS=ETC&MobileApp=urdeal&_type=json&${q}`, { signal: AbortSignal.timeout(left) })
    const text = await res.text()
    if (res.ok && text.trimStart().startsWith('{')) return { body: JSON.parse(text) }
    return { error: await describePublicDataFailure(new Response(text, { status: res.status })) }
  } catch { return { error: res ? `HTTP ${res.status} 응답을 못 읽음` : 'NETWORK' } }
}
/** 밖에 보여도 되는 짧은 상태 이름. 응답 본문과 열쇠는 싣지 않는다. */
export function stateOf(error: string): string {
  if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED|HTTP 403|PERMISSION_DENIED/.test(error)) return 'APPLY_NEEDED'
  if (/LIMITED_NUMBER/.test(error)) return 'LIMIT'
  if (/DEADLINE_HAS_EXPIRED/.test(error)) return 'EXPIRED'
  if (/NO_OPENAPI_SERVICE/.test(error)) return 'NO_SERVICE'
  return error === 'FOREIGN' ? 'FOREIGN' : 'RETRY'
}

export async function runPetPlacesSync(env: { DB: D1Database; PUBLIC_DATA_SERVICE_KEY?: string; NTS_API_KEY?: string }, now = Date.now(), budgetMs = 20_000): Promise<string> {
  const DB = env.DB
  await ensurePetTables(DB)
  const old = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(PET_STATE_KEY).first<{ value: string }>()
  let st: State = { next_at: 0, state: 'NEW' }
  try { if (old?.value) st = JSON.parse(old.value) as State } catch { /* 깨졌으면 처음부터. 저장이 멱등이다 */ }
  if (now < Number(st.next_at || 0)) return 'WAIT'
  // 여러 요청이 동시에 와도 하나만 돈다(선점).
  const claim = JSON.stringify({ ...st, next_at: now + 10 * 60_000 })
  const got = old
    ? await DB.prepare('UPDATE platform_settings SET value = ? WHERE key = ? AND value = ?').bind(claim, PET_STATE_KEY, old.value).run()
    : await DB.prepare('INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)').bind(PET_STATE_KEY, claim).run()
  if (!got.meta?.changes) return 'WAIT'
  const done = async (state: string, waitMs: number) => {
    await DB.prepare('UPDATE platform_settings SET value = ? WHERE key = ?').bind(JSON.stringify({ ...st, state, next_at: now + waitMs }), PET_STATE_KEY).run()
    return state
  }
  const fail = (error: string) => { const s = stateOf(error); return done(s, s === 'RETRY' ? 10 * 60_000 : 60 * 60_000) }

  const key = serviceKeyParam(env.PUBLIC_DATA_SERVICE_KEY || env.NTS_API_KEY)
  if (!key) return done('NO_KEY', 60 * 60_000)
  const deadline = Date.now() + budgetMs, stamp = new Date(now).toISOString()

  if (now - Number(st.listed_at || 0) > 7 * DAY) {
    const rows: ListRow[] = []
    let seen = 0, whole = false
    for (let page = 1; page <= MAX_PAGES && !whole; page++) {
      const r = await getJson('areaBasedList2', key, `areaCode=${BUSAN_AREA_CODE}&arrange=C&numOfRows=${PAGE}&pageNo=${page}`, deadline)
      const p = r.body ? parseList(r.body) : null
      if (!p) return fail(r.error || JSON.stringify(r.body ?? '').slice(0, 300))
      if (p.foreign > p.count * 0.1) return fail('FOREIGN')
      rows.push(...p.rows); seen += p.count
      whole = !p.count || seen >= p.total
    }
    const put = DB.prepare(`INSERT INTO pet_places (content_id, area, kind, name, gu, addr, lat, lng, img, listed_at) VALUES (?, 'busan', ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(content_id) DO UPDATE SET kind = excluded.kind, name = excluded.name, gu = excluded.gu, addr = excluded.addr, lat = excluded.lat, lng = excluded.lng, img = excluded.img, listed_at = excluded.listed_at`)
    for (let i = 0; i < rows.length; i += 50) await DB.batch(rows.slice(i, i + 50).map((r) => put.bind(r.id, r.kind, r.name, r.gu, r.addr, r.lat, r.lng, r.img, stamp)))
    if (whole && rows.length) await DB.prepare(`DELETE FROM pet_places WHERE area = 'busan' AND listed_at != ?`).bind(stamp).run()
    st = { ...st, listed_at: rows.length ? now : 0 }
    if (!rows.length) return done('EMPTY', 60 * 60_000)
  }

  const due = (await DB.prepare(`SELECT content_id FROM pet_places WHERE area = 'busan' AND (checked_at IS NULL OR checked_at < ?) ORDER BY checked_at IS NOT NULL, checked_at LIMIT ?`)
    .bind(new Date(now - 30 * DAY).toISOString(), DETAILS_PER_RUN).all<{ content_id: string }>()).results || []
  let bad = ''
  const save = DB.prepare('UPDATE pet_places SET scope = ?, animals = ?, need = ?, etc = ?, active = ?, checked_at = ? WHERE content_id = ?')
  for (let i = 0; i < due.length && !bad; i += PARALLEL) {
    const part = await Promise.all(due.slice(i, i + PARALLEL).map(async ({ content_id }) => {
      const r = await getJson('detailPetTour2', key, `contentId=${content_id}`, deadline)
      const d = r.body ? parseDetail(r.body, content_id) : null
      if (!d) bad = r.error || JSON.stringify(r.body ?? '').slice(0, 300)
      return d && save.bind(d.scope, d.animals, d.need, d.etc, d.banned ? 0 : 1, stamp, content_id)
    }))
    const ok = part.filter((x) => x !== null)
    if (ok.length) await DB.batch(ok)
  }
  if (bad) return fail(bad)
  return done('OK', due.length < DETAILS_PER_RUN ? 6 * 60 * 60_000 : 60_000)
}
