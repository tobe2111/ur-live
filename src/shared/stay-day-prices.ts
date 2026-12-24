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

export const addYmd = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

/** 밤 `nights` 개가 이어서 비는 첫 체크인. 고른 날에 가까운 순, 같으면 뒤쪽 날. */
export function nearestOpen(days: StayDayPrice[], wanted: string, nights: number): { checkIn: string; total: number } | null {
  const by = new Map(days.map((d) => [d.date, d]))
  let best: { checkIn: string; total: number; gap: number } | null = null
  for (const d of days) {
    let total = 0, ok = true
    for (let i = 0; i < nights && ok; i++) { const x = by.get(addYmd(d.date, i)); if (!x?.available || !x.price) ok = false; else total += x.price }
    if (!ok) continue
    const gap = Math.abs(Date.parse(d.date) - Date.parse(wanted))
    if (!best || gap < best.gap || (gap === best.gap && d.date > best.checkIn)) best = { checkIn: d.date, total, gap }
  }
  return best && { checkIn: best.checkIn, total: best.total }
}

export interface StayNextOpenDate { checkIn: string; total: number; nights: number }

/** 만실 안내 한 줄: 폰 카드와 PC 예약 상자가 같은 문장을 쓴다. */
export function stayNextOpenText(n: StayNextOpenDate): string {
  return `${stayDateText(n.checkIn)}부터 ${n.nights}박 가능 · ${n.total.toLocaleString('ko-KR')}원~`
}
