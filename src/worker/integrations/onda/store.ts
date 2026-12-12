/**
 * 🏨 온다 연동 DB 자리 — 2026-12-12 연동 뼈대.
 *
 * 표 두 개(마이그레이션 대신 ensure — 레포 규칙: 핸들러 안 인라인 DDL 금지, ensureXxx + WeakSet 메모):
 *   - onda_room_links    : 유어딜 객실 1개 ↔ 온다 요금제 1개. room_id UNIQUE(객실 하나는 온다 요금제 하나에만).
 *   - onda_booking_links : 유어딜 숙박 예약 1건 ↔ 온다 예약 1건. stay_booking_id UNIQUE · channel_booking_number UNIQUE
 *                          → 같은 예약을 두 번 보내도 행은 하나(멱등 = UNIQUE + INSERT OR IGNORE).
 *
 * 🛑 아직 아무 경로도 이 함수들을 부르지 않는다. 표도 스위치를 켜기 전에는 생기지 않는다.
 * 못 막는 것: 셀러가 연결된 객실의 달력을 손으로 고치면 다음 동기화가 온다 값으로 덮는다(설계 §3 — 연결 객실은
 *             판매자 달력 편집을 막는 화면 처리가 켜기 전 할 일).
 */
import type { D1Database } from '@cloudflare/workers-types'
import type { OndaRoomLink } from './types'
import type { CalendarSyncRow } from './mapping'

const _ensured = new WeakSet<D1Database>()
export async function ensureOndaTables(DB: D1Database): Promise<void> {
  if (_ensured.has(DB)) return
  _ensured.add(DB)
  try {
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS onda_room_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id INTEGER NOT NULL UNIQUE,
        product_id INTEGER NOT NULL,
        onda_property_id TEXT NOT NULL,
        onda_roomtype_id TEXT NOT NULL,
        onda_rateplan_id TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        inactive_reason TEXT,
        last_synced_at TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `).run()
    await DB.prepare('CREATE INDEX IF NOT EXISTS idx_onda_room_links_rateplan ON onda_room_links(onda_rateplan_id)').run().catch(() => {})
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS onda_booking_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stay_booking_id INTEGER NOT NULL UNIQUE,
        order_id INTEGER NOT NULL,
        room_id INTEGER NOT NULL,
        channel_booking_number TEXT NOT NULL UNIQUE,
        onda_booking_number TEXT,
        status TEXT NOT NULL DEFAULT 'requested',
        onda_total_amount INTEGER,
        last_error TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `).run()
  } catch { /* exists */ }
}

export async function loadActiveRoomLinks(DB: D1Database): Promise<OndaRoomLink[]> {
  await ensureOndaTables(DB)
  const { results } = await DB.prepare(
    `SELECT room_id, product_id, onda_property_id, onda_roomtype_id, onda_rateplan_id, is_active
       FROM onda_room_links WHERE is_active = 1`,
  ).all<OndaRoomLink>()
  return results ?? []
}

export async function loadRoomLink(DB: D1Database, roomId: number): Promise<OndaRoomLink | null> {
  await ensureOndaTables(DB)
  return (await DB.prepare(
    `SELECT room_id, product_id, onda_property_id, onda_roomtype_id, onda_rateplan_id, is_active
       FROM onda_room_links WHERE room_id = ? AND is_active = 1`,
  ).bind(roomId).first<OndaRoomLink>()) ?? null
}

/**
 * 달력 반영. 행이 없으면 만들고, 있으면 남은 수·가격만 바꾼다.
 * is_blocked(사장님이 막은 날)는 건드리지 않는다 — 막힌 날은 재고가 있어도 계속 막혀 있다.
 */
export async function upsertCalendarRows(DB: D1Database, rows: CalendarSyncRow[]): Promise<number> {
  if (rows.length === 0) return 0
  const stmts = rows.map((r) =>
    DB.prepare(
      `INSERT INTO product_stay_calendar (room_id, product_id, stay_date, available_count, price_override)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(room_id, stay_date) DO UPDATE SET
         available_count = excluded.available_count,
         price_override = COALESCE(excluded.price_override, product_stay_calendar.price_override)`,
    ).bind(r.room_id, r.product_id, r.stay_date, r.available_count, r.price_override),
  )
  for (let i = 0; i < stmts.length; i += 50) await DB.batch(stmts.slice(i, i + 50))
  return rows.length
}

export async function setRoomLinkActive(DB: D1Database, roomId: number, active: boolean, reason: string): Promise<void> {
  await ensureOndaTables(DB)
  await DB.prepare(
    `UPDATE onda_room_links SET is_active = ?, inactive_reason = ?, updated_at = datetime('now') WHERE room_id = ?`,
  ).bind(active ? 1 : 0, active ? null : reason.slice(0, 80), roomId).run()
}

/** 온다 예약을 보내기 **전에** 자리 잡기. 이미 있으면 false(누가 먼저 보냈다 — 다시 보내지 않는다). */
export async function claimOndaBookingLink(
  DB: D1Database,
  v: { stay_booking_id: number; order_id: number; room_id: number; channel_booking_number: string },
): Promise<boolean> {
  await ensureOndaTables(DB)
  const r = await DB.prepare(
    `INSERT OR IGNORE INTO onda_booking_links (stay_booking_id, order_id, room_id, channel_booking_number)
     VALUES (?, ?, ?, ?)`,
  ).bind(v.stay_booking_id, v.order_id, v.room_id, v.channel_booking_number).run()
  return (r.meta?.changes ?? 0) > 0
}

export async function markOndaBookingLink(
  DB: D1Database,
  stayBookingId: number,
  patch: { status: 'confirmed' | 'failed' | 'canceled'; onda_booking_number?: string | null; onda_total_amount?: number | null; last_error?: string | null },
): Promise<void> {
  await DB.prepare(
    `UPDATE onda_booking_links
        SET status = ?, onda_booking_number = COALESCE(?, onda_booking_number),
            onda_total_amount = COALESCE(?, onda_total_amount), last_error = ?, updated_at = datetime('now')
      WHERE stay_booking_id = ?`,
  ).bind(patch.status, patch.onda_booking_number ?? null, patch.onda_total_amount ?? null,
    patch.last_error ? patch.last_error.slice(0, 200) : null, stayBookingId).run()
}
