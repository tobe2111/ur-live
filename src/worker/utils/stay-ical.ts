/**
 * 🔗 숙소 달력 연결: 에어비앤비·야놀자 등 다른 예약 앱의 달력을 읽고, 우리 달력을 내보낸다 (2026-12-23).
 *
 * ## 규칙
 * - 다른 앱에서 찬 밤은 `product_stay_calendar` 에 섞지 않고 **따로** 둔다(`stay_external_blocks`). 섞으면 사장님이 손으로
 *   막은 날과 구분이 안 되고, 다른 앱 예약이 취소됐을 때 무엇을 풀어야 하는지 모른다.
 * - 팔 수 있는 수 = 우리 달력의 남은 수 - 그 밤을 막은 연결 수(연결 하나 = 방 하나).
 * - 읽기에 실패하면 **전에 읽은 막힘을 그대로 둔다.** 못 읽었다고 비우면 이중 예약이 난다.
 * - 내보낼 때 **다른 앱에서 온 막힘은 싣지 않는다.** 실으면 서로 되비춰 취소된 예약이 영영 안 풀린다.
 *   그래서 다른 앱끼리는 사장님이 직접 연결해야 한다(화면이 안내한다).
 *
 * ## 못 막는 것
 * 다른 앱이 우리 링크를 다시 읽는 간격은 그 앱이 정한다(보통 몇 시간). 그 사이의 이중 예약은 남는다.
 */
import { parseIcalNights } from '../../shared/ical'
import { isPrivateHost } from './validation'

export const STAY_ICAL_MAX_PER_ROOM = 5
/** 이만큼 지난 연결만 다시 읽는다. */
const STALE_MIN = 10
/** 예약·결제 직전에는 이만큼만 지나도 다시 읽는다. */
const STALE_MIN_CHECKOUT = 2
/** 연달아 이만큼 실패하면 사장님에게 한 번 알린다(5분 cron 에서 10분 간격이라 약 3시간). */
export const STAY_ICAL_ALERT_FAILS = 18
const MAX_BYTES = 1_000_000
const HORIZON_DAYS = 550

export const STAY_ICAL_TABLES: Array<{ name: string; sql: string }> = [
  { name: 'stay_ical_feeds', sql: `CREATE TABLE IF NOT EXISTS stay_ical_feeds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      last_checked_at TEXT,
      last_ok_at TEXT,
      last_error TEXT,
      fail_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE (room_id, url)
    )` },
  { name: 'stay_external_blocks', sql: `CREATE TABLE IF NOT EXISTS stay_external_blocks (
      feed_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      stay_date TEXT NOT NULL,
      PRIMARY KEY (feed_id, stay_date)
    )` },
  { name: 'idx_stay_external_blocks_room', sql: `CREATE INDEX IF NOT EXISTS idx_stay_external_blocks_room ON stay_external_blocks(room_id, stay_date)` },
  { name: 'stay_ical_exports', sql: `CREATE TABLE IF NOT EXISTS stay_ical_exports (
      room_id INTEGER PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      created_at TEXT DEFAULT (datetime('now'))
    )` },
]

const ensured = new WeakSet<object>()
export async function ensureStayIcalTables(DB: D1Database): Promise<void> {
  if (ensured.has(DB as unknown as object)) return
  for (const t of STAY_ICAL_TABLES) await DB.prepare(t.sql).run()
  ensured.add(DB as unknown as object)
}

/** 그 방·그 밤을 막은 연결 수(SQL 조각). 앞서 `ensureStayIcalTables` 를 불러야 한다. */
export const externalBlockedSql = (room: string, date: string) =>
  `(SELECT COUNT(*) FROM stay_external_blocks xb WHERE xb.room_id = ${room} AND xb.stay_date = ${date})`

/** 방 하나의 기간별 막힌 수. 조회가 실패하면 던진다: "안 막혔다" 로 읽지 않는다. */
export async function externalBlockedByDate(DB: D1Database, roomId: number, from: string, to: string): Promise<Map<string, number>> {
  await ensureStayIcalTables(DB)
  const { results } = await DB.prepare(
    `SELECT stay_date, COUNT(*) AS n FROM stay_external_blocks WHERE room_id = ? AND stay_date >= ? AND stay_date < ? GROUP BY stay_date`,
  ).bind(roomId, from, to).all<{ stay_date: string; n: number }>()
  return new Map((results || []).map((r) => [r.stay_date, Number(r.n)]))
}

const OWN_HOST = /(^|\.)(urdeal\.kr|ur-team\.com|pages\.dev|workers\.dev)$/i

/** 읽어도 되는 주소인가. https 의 공개 도메인만(IP 주소·내부 주소·우리 주소 거절). `webcal://` 은 https 로 바꾼다. */
export function checkIcalUrl(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  const s = String(raw ?? '').trim().replace(/^webcal:\/\//i, 'https://')
  if (!s || s.length > 1500) return { ok: false, error: '달력 링크를 붙여 넣어 주세요' }
  let u: URL
  try { u = new URL(s) } catch { return { ok: false, error: '링크 모양이 아니에요. https 로 시작하는 주소를 붙여 넣어 주세요' } }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return { ok: false, error: 'https 로 시작하는 달력 링크만 연결할 수 있어요' }
  const host = u.hostname.toLowerCase().replace(/\.$/, '')
  if (isPrivateHost(host) || !/\.[a-z][a-z0-9-]+$/.test(host) || /\.(local|internal|lan|home|arpa)$/.test(host)) return { ok: false, error: '연결할 수 없는 주소예요' }
  if (OWN_HOST.test(host)) return { ok: false, error: '유어딜 링크예요. 다른 예약 앱에서 복사한 링크를 넣어 주세요' }
  return { ok: true, url: u.toString() }
}

type Fetched = { ok: true; text: string } | { ok: false; error: string }

async function fetchIcal(url: string, timeoutMs: number): Promise<Fetched> {
  const signal = AbortSignal.timeout(timeoutMs)
  let next = url
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(next, { redirect: 'manual', signal, headers: { Accept: 'text/calendar, text/plain, */*', 'User-Agent': 'UrDeal-Calendar/1.0' } })
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location')
        await res.body?.cancel()
        const c = checkIcalUrl(loc ? new URL(loc, next).toString() : '') // 옮겨 간 주소도 같은 검사를 받는다
        if (!c.ok) return { ok: false, error: '링크가 연결할 수 없는 주소로 넘어가요' }
        next = c.url
        continue
      }
      if (!res.ok) { await res.body?.cancel(); return { ok: false, error: `상대 앱이 달력을 주지 않았어요 (${res.status})` } }
      return await readCapped(res)
    }
    return { ok: false, error: '링크가 너무 여러 번 넘어가요' }
  } catch {
    return { ok: false, error: '상대 앱에 연결하지 못했어요' }
  }
}

async function readCapped(res: Response): Promise<Fetched> {
  if (!res.body) return { ok: false, error: '빈 달력이에요' }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) { await reader.cancel(); return { ok: false, error: '달력 파일이 너무 커요' } }
    chunks.push(value)
  }
  const buf = new Uint8Array(size)
  let at = 0
  for (const c of chunks) { buf.set(c, at); at += c.byteLength }
  return { ok: true, text: new TextDecoder().decode(buf) }
}

const kstDay = (plusDays = 0) => new Date(Date.now() + 9 * 3_600_000 + plusDays * 86_400_000).toISOString().slice(0, 10)

/** 링크를 한 번 읽어 찬 밤 목록으로. 저장하지 않는다. */
export async function readIcalUrl(url: string, timeoutMs = 8000): Promise<{ ok: true; nights: string[] } | { ok: false; error: string }> {
  const got = await fetchIcal(url, timeoutMs)
  if (!got.ok) return got
  const p = parseIcalNights(got.text, kstDay(-1), kstDay(HORIZON_DAYS))
  return p.ok ? { ok: true, nights: p.nights } : { ok: false, error: '달력 링크가 아니에요. 예약 앱의 "달력 내보내기" 링크인지 확인해 주세요' }
}

/** 읽은 결과로 바꿔 끼운다. 지우기와 넣기가 한 묶음이라 중간에 비어 보이는 순간이 없다. */
export async function saveFeedNights(DB: D1Database, feed: { id: number; room_id: number }, nights: string[]): Promise<void> {
  await DB.batch([
    DB.prepare('DELETE FROM stay_external_blocks WHERE feed_id = ?').bind(feed.id),
    // 읽는 사이 연결이 지워졌으면 아무것도 안 넣는다(주인 없는 막힘이 남지 않게).
    DB.prepare(`INSERT OR IGNORE INTO stay_external_blocks (feed_id, room_id, stay_date)
                SELECT f.id, f.room_id, j.value FROM stay_ical_feeds f, json_each(?) j WHERE f.id = ?`).bind(JSON.stringify(nights), feed.id),
    DB.prepare(`UPDATE stay_ical_feeds SET last_checked_at = datetime('now'), last_ok_at = datetime('now'), last_error = NULL, fail_count = 0 WHERE id = ?`).bind(feed.id),
  ])
}

export interface FeedRow { id: number; product_id: number; room_id: number; label: string; url: string; fail_count: number }

/** 연결 하나를 다시 읽는다. 실패하면 막힘은 그대로 두고 이유만 적는다. */
export async function syncFeed(DB: D1Database, feed: FeedRow, timeoutMs = 8000): Promise<{ ok: boolean; error?: string; fails: number }> {
  const r = await readIcalUrl(feed.url, timeoutMs)
  if (r.ok) { await saveFeedNights(DB, feed, r.nights); return { ok: true, fails: 0 } }
  await DB.prepare(`UPDATE stay_ical_feeds SET last_checked_at = datetime('now'), last_error = ?, fail_count = fail_count + 1 WHERE id = ?`).bind(r.error, feed.id).run()
  return { ok: false, error: r.error, fails: Number(feed.fail_count) + 1 }
}

/**
 * 예약·결제 직전: 그 방들의 연결이 오래됐으면 지금 다시 읽는다. 상대 앱이 느려도 예약을 막지 않게 짧게 끊고,
 * 못 읽으면 마지막으로 읽은 막힘으로 판단한다.
 */
export async function refreshRoomsBeforeSale(DB: D1Database, roomIds: number[]): Promise<void> {
  const ids = [...new Set(roomIds.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20)
  if (!ids.length) return
  await ensureStayIcalTables(DB)
  const { results } = await DB.prepare(
    `SELECT id, product_id, room_id, label, url, fail_count FROM stay_ical_feeds
      WHERE room_id IN (SELECT value FROM json_each(?)) AND (last_checked_at IS NULL OR last_checked_at < datetime('now', '-${STALE_MIN_CHECKOUT} minutes'))
      ORDER BY last_checked_at LIMIT 10`,
  ).bind(JSON.stringify(ids)).all<FeedRow>()
  await Promise.allSettled((results || []).map((f) => syncFeed(DB, f, 4000)))
}

/** 카드 승인 직전 확인: 이 예약들의 모든 밤이 아직 비어 있는가. 막힌 밤이 있으면 그 날짜를 돌려준다. */
export async function firstClosedNight(DB: D1Database, bookings: Array<{ room_id: number | null; check_in_date: string | null; check_out_date: string | null }>): Promise<string | null> {
  const dated = bookings.filter((b) => b.room_id && b.check_in_date && b.check_out_date)
  await refreshRoomsBeforeSale(DB, dated.map((b) => Number(b.room_id)))
  const need = new Map<string, number>() // 한 주문이 같은 방·같은 밤을 여러 개 살 수 있다
  for (const b of dated) {
    const end = Date.parse(`${b.check_out_date}T00:00:00Z`)
    for (let t = Date.parse(`${b.check_in_date}T00:00:00Z`); t < end; t += 86_400_000) {
      const k = `${b.room_id}|${new Date(t).toISOString().slice(0, 10)}`
      need.set(k, (need.get(k) || 0) + 1)
    }
  }
  for (const [k, n] of need) {
    const [room, ds] = k.split('|')
    const row = await DB.prepare(
      `SELECT COALESCE(cal.available_count, r.total_inventory) - ${externalBlockedSql('r.id', '?1')} AS left_count, COALESCE(cal.is_blocked, 0) AS blocked
         FROM product_stay_rooms r LEFT JOIN product_stay_calendar cal ON cal.room_id = r.id AND cal.stay_date = ?1 WHERE r.id = ?2`,
    ).bind(ds, Number(room)).first<{ left_count: number; blocked: number }>()
    if (!row || row.blocked === 1 || row.left_count < n) return ds
  }
  return null
}

/** 5분마다: 오래된 연결부터 몇 개씩. 한 번에 바깥으로 나가는 요청 수를 묶어 둔다. */
export async function runStayIcalSync(DB: D1Database, limit = 6): Promise<{ checked: number; failed: number }> {
  await ensureStayIcalTables(DB)
  const { results } = await DB.prepare(
    `SELECT f.id, f.product_id, f.room_id, f.label, f.url, f.fail_count, p.name AS stay_name, p.seller_id
       FROM stay_ical_feeds f JOIN products p ON p.id = f.product_id AND p.is_active = 1
      WHERE f.last_checked_at IS NULL OR f.last_checked_at < datetime('now', '-${STALE_MIN} minutes')
      ORDER BY f.last_checked_at LIMIT ?`,
  ).bind(limit).all<FeedRow & { stay_name: string; seller_id: number | null }>()
  let failed = 0
  for (const f of results || []) {
    const r = await syncFeed(DB, f)
    if (r.ok) continue
    failed++
    if (r.fails === STAY_ICAL_ALERT_FAILS && f.seller_id) {
      const { createDashboardNotification } = await import('../../features/notifications/api/dashboard-notifications.routes')
      await createDashboardNotification(DB, 'seller', String(f.seller_id), 'stay_ical_failed', `${f.label} 달력을 읽지 못하고 있어요`,
        `${f.stay_name}: 이중 예약을 막으려면 숙소 관리에서 링크를 다시 연결해 주세요`, `/seller/products/${f.product_id}/edit`)
    }
  }
  return { checked: (results || []).length, failed }
}

/** 방의 내보내기 표(없으면 만든다). 링크를 아는 사람만 볼 수 있게 추측할 수 없는 값이다. */
export async function exportToken(DB: D1Database, roomId: number): Promise<string> {
  await ensureStayIcalTables(DB)
  const fresh = [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, '0')).join('')
  await DB.prepare('INSERT OR IGNORE INTO stay_ical_exports (room_id, token) VALUES (?, ?)').bind(roomId, fresh).run()
  const row = await DB.prepare('SELECT token FROM stay_ical_exports WHERE room_id = ?').bind(roomId).first<{ token: string }>()
  return row?.token ?? fresh
}

/** 내보낼 밤: 우리 쪽에서 막혔거나 다 팔린 날만. 다른 앱에서 온 막힘은 뺀다(머리말). */
export async function exportNights(DB: D1Database, token: string): Promise<{ roomId: number; nights: string[] } | null> {
  if (!/^[0-9a-f]{40}$/.test(token)) return null
  await ensureStayIcalTables(DB)
  const row = await DB.prepare('SELECT room_id FROM stay_ical_exports WHERE token = ?').bind(token).first<{ room_id: number }>()
  if (!row) return null
  const { results } = await DB.prepare(
    `SELECT stay_date FROM product_stay_calendar WHERE room_id = ? AND stay_date >= ? AND (is_blocked = 1 OR available_count <= 0) ORDER BY stay_date LIMIT 1000`,
  ).bind(row.room_id, kstDay()).all<{ stay_date: string }>()
  return { roomId: row.room_id, nights: (results || []).map((r) => r.stay_date) }
}
