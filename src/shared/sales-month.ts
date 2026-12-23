/**
 * 📅 매출을 **한국 달력의 한 달**로 센다 (2026-12-23 대표 *"매출 분석이랑 운영 요약도 합쳐줘"*)
 *
 * 화면(달력)과 서버(집계)가 같은 달·같은 하루를 말하게 하는 한 곳.
 *   🩸 종전 매출 차트는 `date(created_at)`(UTC)로 묶어 오전 9시 전 판매가 **전날**로 갔고, 결제하지 않은 주문도 매출에 들어갔다.
 */

/** 결제가 끝난 주문만 매출이다(결제 대기·실패·취소·환불은 뺀다). 환불 가능 상태(`order-refund.ts` CANCELLABLE)와 같은 다섯. */
export const PAID_ORDER_SQL = "('PAID','DONE','PREPARING','SHIPPING','DELIVERED')"

const KST = 9 * 3600_000
const pad = (n: number) => String(n).padStart(2, '0')
const sqlTs = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ')

export const kstToday = (now = Date.now()): string => new Date(now + KST).toISOString().slice(0, 10)

/** 'YYYY-MM' 만 받는다. 없는 달·미래 달은 null. */
export function parseMonth(raw: unknown, now = Date.now()): string | null {
  if (typeof raw !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(raw)) return null
  return raw <= kstToday(now).slice(0, 7) ? raw : null
}

export function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

/** 그 달의 [시작, 끝) — D1 `datetime('now')` 와 같은 모양의 UTC 문자열. */
export function monthRange(ym: string): { from: string; to: string } {
  const start = (x: string) => { const [y, m] = x.split('-').map(Number); return Date.UTC(y, m - 1, 1) - KST }
  return { from: sqlTs(start(ym)), to: sqlTs(start(shiftMonth(ym, 1))) }
}

/** 견줄 지난달 구간. 이번 달이면 **지난달 이맘때까지**, 지난 달이면 그 전달 전부. */
export function previousRange(ym: string, now = Date.now()): { from: string; to: string; partial: boolean } {
  const prev = monthRange(shiftMonth(ym, -1))
  if (ym !== kstToday(now).slice(0, 7)) return { ...prev, partial: false }
  const passed = now - Date.parse(`${monthRange(ym).from.replace(' ', 'T')}Z`)
  const to = sqlTs(Date.parse(`${prev.from.replace(' ', 'T')}Z`) + passed)
  return { from: prev.from, to: to < prev.to ? to : prev.to, partial: true }
}

/** 달력 칸 — 앞의 빈 칸은 null, 나머지는 'YYYY-MM-DD'. 일요일부터. */
export function monthCells(ym: string): Array<string | null> {
  const [y, m] = ym.split('-').map(Number)
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [...Array<null>(lead).fill(null), ...Array.from({ length: last }, (_, i) => `${ym}-${pad(i + 1)}`)]
}

export interface SalesDay { date: string; revenue: number; orders: number }
export interface SalesMonth {
  month: string
  days: SalesDay[]
  prev: { revenue: number; orders: number; partial: boolean }
  products: Array<{ id: number; name: string; sold: number }>
  /** 지금까지 전부(그 달만이 아니다) */
  customers: { total: number; repeat: number; top: Array<{ name: string | null; orders: number; spent: number }> }
  first_month: string | null
  active_products: number
}
