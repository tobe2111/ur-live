/**
 * 🗓️ 숙소 달력 저장 (2026-12-26).
 *
 * 준 칸만 바꾼다. 종전에는 세 값을 늘 통째로 덮어서, 가격만 바꿔도 막아 둔 날이 풀리고 예약된 날의 남은 객실이
 * 다시 채워졌다(같은 방이 두 번 팔릴 수 있었다). 남은 객실은 **전체 − 이미 예약된 방** 을 넘지 못한다.
 */
export interface StayDayInput {
  date?: string; available_count?: number | null; price_override?: number | null; is_blocked?: boolean; blocked_reason?: string | null
}

const DAY = 86400000

/** 그 기간에 우리 쪽에서 팔린 방 수(날짜별). 체크아웃 날은 세지 않는다. */
async function bookedByDate(DB: D1Database, roomId: number, from: string, to: string): Promise<Map<string, number>> {
  const { results } = await DB.prepare(
    `SELECT check_in_date, check_out_date FROM stay_bookings
      WHERE room_id = ? AND status IN ('confirmed', 'checked_in') AND check_in_date <= ? AND check_out_date > ?`,
  ).bind(roomId, to, from).all<{ check_in_date: string; check_out_date: string }>()
  const out = new Map<string, number>()
  for (const b of results || []) {
    const end = Date.parse(b.check_out_date)
    for (let t = Math.max(Date.parse(b.check_in_date), Date.parse(from)); t < end && t <= Date.parse(to); t += DAY) {
      const ds = new Date(t).toISOString().slice(0, 10)
      out.set(ds, (out.get(ds) ?? 0) + 1)
    }
  }
  return out
}

export async function saveStayCalendar(
  DB: D1Database, room: { id: number; product_id: number; total_inventory: number }, days: StayDayInput[],
): Promise<{ updated: number; capped: number }> {
  const total = Math.max(0, Number(room.total_inventory) || 1)
  const valid = days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') && Number.isFinite(Date.parse(d.date as string))) as Array<StayDayInput & { date: string }>
  const counted = valid.filter((d) => d.available_count != null).map((d) => d.date).sort()
  const booked = counted.length ? await bookedByDate(DB, room.id, counted[0], counted[counted.length - 1]) : new Map<string, number>()
  const stmts: D1PreparedStatement[] = []
  let capped = 0
  for (const d of valid) {
    const sets: string[] = []
    let count = total
    let price: number | null = null
    if (d.available_count != null) {
      const want = Math.max(0, Math.floor(Number(d.available_count) || 0))
      const free = Math.max(0, total - (booked.get(d.date) ?? 0))
      count = Math.min(want, free)
      if (count < want) capped++
      sets.push('available_count = excluded.available_count')
    }
    if (d.price_override !== undefined) {
      price = d.price_override == null ? null : Math.floor(Number(d.price_override))
      if (price != null && (!Number.isFinite(price) || price < 0)) continue
      sets.push('price_override = excluded.price_override')
    }
    if (d.is_blocked !== undefined) sets.push('is_blocked = excluded.is_blocked', 'blocked_reason = excluded.blocked_reason')
    if (!sets.length) continue
    stmts.push(DB.prepare(
      `INSERT INTO product_stay_calendar (room_id, product_id, stay_date, available_count, price_override, is_blocked, blocked_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(room_id, stay_date) DO UPDATE SET ${sets.join(', ')}, updated_at = datetime('now')`,
    ).bind(room.id, room.product_id, d.date, count, price, d.is_blocked ? 1 : 0, d.blocked_reason || null))
  }
  if (stmts.length) await DB.batch(stmts)
  return { updated: stmts.length, capped }
}
