/**
 * 🗓️ 객실의 밤별 요금·남은 수, 그리고 "가장 가까운 빈 날" (2026-12-25).
 *   밤 계산은 예약 가능 조회(`/stays/:id/availability`)에 있던 것을 그대로 옮겼다. 목록의 빈 날 찾기가 같은 식을 쓴다.
 *   두 벌이면 목록은 빈 날이라 하고 상세는 찼다고 하는 날이 생긴다.
 */
import { externalBlockedByDate } from '../../../worker/utils/stay-ical'
import { stayYmd } from '../../../shared/stays-early'
import { addYmd, nearestOpen } from '../../../shared/stay-day-prices'

export interface NightRoom { id: number; total_inventory: number; base_price_weekday: number; base_price_weekend: number }
export interface Night { date: string; price: number; available: number; weekend: boolean }

export async function roomNights(DB: D1Database, r: NightRoom, checkIn: string, checkOut: string, nights: number): Promise<Night[]> {
  const firstDay = stayYmd(0) // 🌙 오늘 밤은 오후 4시까지(2026-12-23 대표 확정)
  const cal = await DB.prepare(
    `SELECT stay_date, available_count, price_override, is_blocked
       FROM product_stay_calendar
      WHERE room_id = ? AND stay_date >= ? AND stay_date < ?
      ORDER BY stay_date`
  ).bind(r.id, checkIn, checkOut).all<{
    stay_date: string; available_count: number; price_override: number | null; is_blocked: number;
  }>().catch(() => ({ results: [] }))
  const calMap = new Map((cal.results || []).map((x) => [x.stay_date, x]))
  const ext = await externalBlockedByDate(DB, r.id, checkIn, checkOut) // 🔗 다른 예약 앱에서 찬 밤
  const dates: Night[] = []
  for (let i = 0; i < nights; i++) {
    const d = new Date(new Date(checkIn).getTime() + i * 86400000)
    const ds = d.toISOString().slice(0, 10)
    const dow = d.getDay()
    const isWeekend = dow === 5 || dow === 6  // 금/토 (체크인 기준)
    const calRow = calMap.get(ds)
    // 🗓️ 2026-12-23: 막힌 날에서 멈추지 않는다 — 멈추면 달력이 그 뒤 요금과 예약된 날을 통째로 잃는다.
    //   남은 수는 다른 예약 앱이 막은 수(ext)를 뺀 값이다.
    const avail = calRow?.is_blocked || ds < firstDay ? 0 : Math.max(0, (calRow?.available_count ?? r.total_inventory) - (ext.get(ds) ?? 0))
    const price = calRow?.price_override ?? (isWeekend ? r.base_price_weekend : r.base_price_weekday)
    dates.push({ date: ds, price, available: avail, weekend: isWeekend })
  }
  return dates
}

const WINDOW = 92
const MAX_STAYS = 3
type Row = Record<string, unknown>

/**
 * 고른 날에 빈 숙소가 하나도 없을 때 숙소마다 **같은 박수로 비는 가장 가까운 날**. 같은 객실이 이어서 비어야 한다.
 * 한 밤 값(`price_from`)은 그 날의 실제 값(추가 인원 포함)으로 바꿔 넣는다. 목록 카드가 기본 최저가를 말하고 상세가 다른 값을 말하지 않게.
 */
export async function nearestStays(DB: D1Database, rows: Row[], checkIn: string, checkOut: string, guests: number): Promise<Row[]> {
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86400000)
  if (!(nights >= 1 && nights <= 30)) return []
  const from = [stayYmd(0), addYmd(checkIn, -30)].sort()[1]
  const out = await Promise.all(rows.slice(0, MAX_STAYS).map(async (s): Promise<Row | null> => {
    const rooms = (await DB.prepare(
      `SELECT id, base_guests, max_guests, extra_guest_fee, base_price_weekday, base_price_weekend, total_inventory
         FROM product_stay_rooms WHERE product_id = ? AND is_active = 1 AND max_guests >= ?`,
    ).bind(s.id, guests).all<NightRoom & { base_guests: number; extra_guest_fee: number | null }>().catch(() => ({ results: [] }))).results || []
    let best: { checkIn: string; total: number; gap: number } | null = null
    for (const r of rooms) {
      const days = await roomNights(DB, r, from, addYmd(from, WINDOW), WINDOW)
      const hit = nearestOpen(days.map((d) => ({ date: d.date, price: d.price, available: d.available > 0 })), checkIn, nights)
      if (!hit) continue
      const total = hit.total + Math.max(0, guests - r.base_guests) * (r.extra_guest_fee || 0) * nights
      const gap = Math.abs(Date.parse(hit.checkIn) - Date.parse(checkIn))
      if (!best || gap < best.gap || (gap === best.gap && total < best.total)) best = { checkIn: hit.checkIn, total, gap }
    }
    return best && { ...s, next_check_in: best.checkIn, price_from: Math.round(best.total / nights) }
  }))
  return out.filter((x): x is Row => !!x)
}
