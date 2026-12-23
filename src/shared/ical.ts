/**
 * 🗓️ 다른 예약 앱과 달력을 주고받는 형식(iCalendar, .ics) 읽기·쓰기 (2026-12-23). DB 도 네트워크도 안 쓴다.
 *
 * 숙소 달력에서 필요한 것은 "어느 밤이 찼나" 하나다. 그래서 일정마다 **밤 날짜 목록**으로 바꾼다.
 * - DTEND 는 체크아웃 날이라 그 밤은 비어 있다(끝 날짜 제외).
 * - 날짜만 있으면 그대로, 시각이 UTC(`Z`)면 한국 날짜로 바꾼다. 시간대 이름이 붙은 시각은 그 현지 날짜를 쓴다.
 * - 같은 날 시작해 같은 날 끝나면 하룻밤으로 본다(비우는 쪽보다 막는 쪽이 안전하다).
 * ⚠️ 반복 일정(RRULE)은 첫 회만 읽는다. 숙소 예약 달력은 반복을 쓰지 않는다. 개수는 `recurring` 으로 돌려준다.
 */
const DAY = 86_400_000
const KST = 9 * 3_600_000

export type IcalParse = { ok: true; nights: string[]; events: number; recurring: number } | { ok: false; error: 'NOT_CALENDAR' }

const ymdOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** `DTSTART;VALUE=DATE` · `20270301T150000Z` 등 → 그 날짜의 UTC 자정(ms). 없는 날짜면 null. */
function dayMs(value: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim())
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const base = Date.UTC(y, mo - 1, d)
  if (ymdOf(base) !== `${m[1]}-${m[2]}-${m[3]}`) return null
  if (!m[7]) return base
  const kst = base + Number(m[4]) * 3_600_000 + Number(m[5]) * 60_000 + KST
  return Math.floor(kst / DAY) * DAY
}

function durationDays(v: string): number | null {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T.*)?$/.exec(v.trim())
  return m ? Number(m[1] || 0) * 7 + Number(m[2] || 0) : null
}

/** 찬 밤 목록(`from` 이상 `to` 미만, 정렬·중복 제거). 끝까지 안 온 파일은 읽지 않는다. */
export function parseIcalNights(text: string, from: string, to: string): IcalParse {
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text) || !/END:VCALENDAR\s*$/i.test(text)) return { ok: false, error: 'NOT_CALENDAR' }
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')
  const nights = new Set<string>()
  const lo = Date.parse(`${from}T00:00:00Z`), hi = Date.parse(`${to}T00:00:00Z`)
  let ev: Record<string, string> | null = null
  let depth = 0
  let events = 0, recurring = 0
  for (const line of lines) {
    const i = line.search(/[:;]/)
    if (i < 0) continue
    const name = line.slice(0, i).trim().toUpperCase()
    const value = line.slice(valueStart(line))
    if (name === 'BEGIN') {
      if (ev) depth++ // 알림(VALARM) 같은 안쪽 묶음의 값은 일정의 값이 아니다
      else if (value.trim().toUpperCase() === 'VEVENT') { ev = {}; depth = 0 }
      continue
    }
    if (!ev) continue
    if (name === 'END') {
      if (depth > 0) { depth--; continue }
      const e = ev
      ev = null
      if (/^CANCELLED$/i.test((e.STATUS || '').trim())) continue
      const start = dayMs(e.DTSTART || '')
      if (start == null) continue
      events++
      if (e.RRULE) recurring++
      const span = e.DURATION ? durationDays(e.DURATION) : null
      const end = dayMs(e.DTEND || '') ?? (span != null ? start + span * DAY : null)
      const stop = Math.min(end != null && end > start ? end : start + DAY, hi)
      for (let t = Math.max(start, lo); t < stop; t += DAY) nights.add(ymdOf(t))
      continue
    }
    if (depth === 0 && !(name in ev)) ev[name] = value
  }
  return { ok: true, nights: [...nights].sort(), events, recurring }
}

/** `NAME;PARAM="a:b":VALUE` 에서 값이 시작하는 자리. 따옴표 안의 쌍점은 건너뛴다. */
function valueStart(line: string): number {
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted
    else if (line[i] === ':' && !quoted) return i + 1
  }
  return line.length
}

/** 막힌 밤 목록 → .ics. 이어진 밤은 일정 하나로 묶는다. 손님 정보는 한 글자도 안 싣는다. */
export function buildIcal(o: { nights: string[]; uid: string; stamp: Date }): string {
  const c = (ymd: string) => ymd.replace(/-/g, '')
  const stamp = o.stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UrDeal//Stay//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  const days = [...new Set(o.nights)].sort()
  for (let i = 0; i < days.length;) {
    let end = Date.parse(`${days[i]}T00:00:00Z`) + DAY
    let j = i + 1
    while (j < days.length && days[j] === ymdOf(end)) { end += DAY; j++ }
    out.push('BEGIN:VEVENT', `UID:${c(days[i])}-${o.uid}@urdeal.kr`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${c(days[i])}`, `DTEND;VALUE=DATE:${c(ymdOf(end))}`, 'SUMMARY:UrDeal', 'TRANSP:OPAQUE', 'END:VEVENT')
    i = j
  }
  out.push('END:VCALENDAR')
  return out.join('\r\n') + '\r\n'
}
