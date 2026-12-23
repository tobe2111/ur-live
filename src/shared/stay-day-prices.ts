/**
 * 🗓️ 숙소 달력 한 칸의 값 (2026-12-23). 객실이 여럿이면 **팔 수 있는 객실의 최저가**, 모두 찼으면 `available: false`.
 * 종전엔 서버가 처음 막힌 날에서 멈춰 그 뒤 요금이 통째로 없었고, 화면은 막힌 날을 한 번도 받지 못했다.
 */
export interface StayDayPrice { date: string; price?: number; available?: boolean }

export function mergeStayDayPrices(rooms: Array<{ dates?: Array<{ date?: string; price?: number; available?: number | boolean }> }>): StayDayPrice[] {
  const best = new Map<string, StayDayPrice>()
  for (const room of rooms) for (const d of room.dates || []) {
    if (!d?.date) continue
    const open = Number(d.available ?? 1) > 0
    const price = Number(d.price) || undefined
    const cur = best.get(d.date)
    if (!cur || (open && (!cur.available || (price && (!cur.price || price < cur.price))))) best.set(d.date, { date: d.date, price, available: open })
  }
  return [...best.values()]
}

/** `2026-12-23` → `12월 23일(수)`. 모르는 모양은 그대로 둔다. */
export function stayDateText(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '')
  if (!m) return ymd || ''
  return `${Number(m[2])}월 ${Number(m[3])}일(${'일월화수목금토'[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()]})`
}
