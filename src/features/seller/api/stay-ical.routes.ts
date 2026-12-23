/**
 * 🔗 사장님·에이전시: 다른 예약 앱 달력 연결 (2026-12-23). 규칙 `worker/utils/stay-ical.ts`.
 *
 *   GET    /stays/:productId/ical: 방마다 우리 링크와 연결 목록, 다른 앱에서 찬 밤
 *   POST   /stays/:productId/ical: { room_id, label, url } 연결. 바로 한 번 읽어 보고, 못 읽으면 저장하지 않는다
 *   PUT    /stays/:productId/ical: 지금 다시 읽기
 *   DELETE /stays/:productId/ical/:feedId: 연결 끊기(그 연결이 막은 밤도 풀린다)
 *
 * 연결 주소는 그 자체가 열쇠라 저장한 뒤에는 화면에 다시 보여 주지 않는다(도메인만).
 */
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { safeError } from '@/worker/utils/safe-error'
import { checkIcalUrl, ensureStayIcalTables, exportToken, readIcalUrl, saveFeedNights, syncFeed, STAY_ICAL_MAX_PER_ROOM, type FeedRow } from '@/worker/utils/stay-ical'
import { ownedStay } from './stay-permit.routes'

type Bindings = { DB: D1Database; JWT_SECRET: string }
export const sellerStayIcalRoutes = new Hono<{ Bindings: Bindings }>()

const hostOf = (url: string) => { try { return new URL(url).hostname } catch { return '' } }

sellerStayIcalRoutes.get('/stays/:productId/ical', cors(), async (c) => {
  try {
    const o = await ownedStay(c)
    if ('res' in o) return o.res
    const DB = c.env.DB
    await ensureStayIcalTables(DB)
    const rooms = (await DB.prepare('SELECT id, name FROM product_stay_rooms WHERE product_id = ? AND is_active = 1 ORDER BY display_order, id').bind(o.stay.id).all<{ id: number; name: string }>()).results || []
    const feeds = (await DB.prepare('SELECT id, room_id, label, url, last_ok_at, last_error, fail_count FROM stay_ical_feeds WHERE product_id = ? ORDER BY id').bind(o.stay.id)
      .all<{ id: number; room_id: number; label: string; url: string; last_ok_at: string | null; last_error: string | null; fail_count: number }>()).results || []
    const blocks = (await DB.prepare(
      `SELECT b.room_id, b.stay_date, f.label FROM stay_external_blocks b JOIN stay_ical_feeds f ON f.id = b.feed_id
        WHERE f.product_id = ? AND b.stay_date >= date('now', '+9 hours') ORDER BY b.stay_date LIMIT 5000`,
    ).bind(o.stay.id).all<{ room_id: number; stay_date: string; label: string }>()).results || []
    const origin = new URL(c.req.url).origin
    const out = []
    for (const r of rooms) {
      out.push({
        ...r, export_url: `${origin}/api/stay-ical/${await exportToken(DB, r.id)}.ics`,
        feeds: feeds.filter((f) => f.room_id === r.id).map((f) => ({ id: f.id, label: f.label, host: hostOf(f.url), last_ok_at: f.last_ok_at, error: f.fail_count > 0 ? f.last_error : null })),
      })
    }
    return c.json({ success: true, data: { rooms: out, blocks } })
  } catch (err) {
    return safeError(c, err, '달력 연결을 불러오지 못했어요', '[stay-ical]')
  }
})

sellerStayIcalRoutes.post('/stays/:productId/ical', cors(), async (c) => {
  try {
    const o = await ownedStay(c)
    if ('res' in o) return o.res
    const DB = c.env.DB
    const body = await c.req.json<{ room_id?: unknown; label?: unknown; url?: unknown }>().catch(() => ({} as { room_id?: unknown; label?: unknown; url?: unknown }))
    const room = await DB.prepare('SELECT id FROM product_stay_rooms WHERE id = ? AND product_id = ? AND is_active = 1').bind(Number(body.room_id) || 0, o.stay.id).first<{ id: number }>()
    if (!room) return c.json({ success: false, error: '객실을 골라 주세요' }, 400)
    const label = String(body.label ?? '').trim().slice(0, 20) || '다른 예약 앱'
    const u = checkIcalUrl(body.url)
    if (!u.ok) return c.json({ success: false, error: u.error }, 400)
    await ensureStayIcalTables(DB)
    const cnt = await DB.prepare('SELECT COUNT(*) AS n, SUM(url = ?) AS dup FROM stay_ical_feeds WHERE room_id = ?').bind(u.url, room.id).first<{ n: number; dup: number | null }>()
    if (cnt?.dup) return c.json({ success: false, error: '이미 연결한 링크예요' }, 400)
    if ((cnt?.n ?? 0) >= STAY_ICAL_MAX_PER_ROOM) return c.json({ success: false, error: `객실 하나에 ${STAY_ICAL_MAX_PER_ROOM}개까지 연결할 수 있어요` }, 400)
    const read = await readIcalUrl(u.url)
    if (!read.ok) return c.json({ success: false, error: read.error }, 400)
    const ins = await DB.prepare('INSERT OR IGNORE INTO stay_ical_feeds (product_id, room_id, label, url) VALUES (?, ?, ?, ?)').bind(o.stay.id, room.id, label, u.url).run()
    if (!ins.meta?.changes) return c.json({ success: false, error: '이미 연결한 링크예요' }, 400)
    await saveFeedNights(DB, { id: Number(ins.meta.last_row_id), room_id: room.id }, read.nights)
    return c.json({ success: true, data: { nights: read.nights.length } })
  } catch (err) {
    return safeError(c, err, '달력을 연결하지 못했어요', '[stay-ical]')
  }
})

sellerStayIcalRoutes.put('/stays/:productId/ical', cors(), async (c) => {
  try {
    const o = await ownedStay(c)
    if ('res' in o) return o.res
    await ensureStayIcalTables(c.env.DB)
    // 1분에 한 번만 다시 읽는다. 버튼을 연달아 눌러도 상대 앱을 두드리지 않는다.
    const { results } = await c.env.DB.prepare(
      `SELECT id, product_id, room_id, label, url, fail_count FROM stay_ical_feeds WHERE product_id = ? AND (last_checked_at IS NULL OR last_checked_at < datetime('now', '-1 minutes')) ORDER BY last_checked_at LIMIT 10`,
    ).bind(o.stay.id).all<FeedRow>()
    const done = await Promise.all((results || []).map((f) => syncFeed(c.env.DB, f)))
    return c.json({ success: true, data: { checked: done.length, failed: done.filter((d) => !d.ok).length } })
  } catch (err) {
    return safeError(c, err, '다시 읽지 못했어요', '[stay-ical]')
  }
})

sellerStayIcalRoutes.delete('/stays/:productId/ical/:feedId', cors(), async (c) => {
  try {
    const o = await ownedStay(c)
    if ('res' in o) return o.res
    await ensureStayIcalTables(c.env.DB)
    const feedId = Number(c.req.param('feedId')) || 0
    const own = await c.env.DB.prepare('SELECT id FROM stay_ical_feeds WHERE id = ? AND product_id = ?').bind(feedId, o.stay.id).first()
    if (!own) return c.json({ success: false, error: '연결을 찾을 수 없어요' }, 404)
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM stay_ical_feeds WHERE id = ?').bind(feedId),
      c.env.DB.prepare('DELETE FROM stay_external_blocks WHERE feed_id = ?').bind(feedId),
    ])
    return c.json({ success: true })
  } catch (err) {
    return safeError(c, err, '연결을 끊지 못했어요', '[stay-ical]')
  }
})
