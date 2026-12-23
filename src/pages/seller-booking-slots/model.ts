/** 예약 시간 만들기 — "월·화·수 10:00부터 19:00까지 1시간씩" 을 시간 목록으로 편다(순수 계산, 시험이 지킨다). */
export interface SlotDraft { day_of_week: number; start_time: string; end_time: string; capacity: number }
export interface SavedSlot extends SlotDraft { id: number; is_active?: number }

const toMin = (t: string) => { const m = /^(\d{2}):(\d{2})$/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN }
const toTime = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`

/** 하루치 시간. 마지막 칸이 문 닫는 시각을 넘으면 넣지 않는다. */
export function dayTimes(open: string, close: string, minutes: number): Array<[string, string]> {
  const a = toMin(open), b = toMin(close)
  if (!Number.isFinite(a) || !Number.isFinite(b) || !(minutes > 0) || a >= b) return []
  const out: Array<[string, string]> = []
  for (let t = a; t + minutes <= b; t += minutes) out.push([toTime(t), toTime(t + minutes)])
  return out
}

/** 이미 있는 시간(요일·시작·끝이 같은 것)은 뺀다 — 종전엔 두 번 누르면 같은 시간이 두 개 생겨 손님 화면에도 두 번 떴다. */
export function newSlots(days: number[], times: Array<[string, string]>, capacity: number, saved: SavedSlot[]): SlotDraft[] {
  const have = new Set(saved.map((s) => `${s.day_of_week}|${s.start_time}|${s.end_time}`))
  return days.flatMap((d) => times.filter(([s, e]) => !have.has(`${d}|${s}|${e}`)).map(([start_time, end_time]) => ({ day_of_week: d, start_time, end_time, capacity })))
}
