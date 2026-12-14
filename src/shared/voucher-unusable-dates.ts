/**
 * 🚫📅 이용권 **사용 불가 날짜** (2026-11-29 — 에이전시 신고 *"12월 25일만 사용 불가로 하기로 했는데 이용 조건에
 *   적어두는 것 말고 그날만 사용처리가 안 되게 막는 기능도 있을까요?"* → 대표 *"1~4번까진 얼른 해줘"*).
 *
 * 사장님이 이용권마다 날짜(한국 날짜, 'YYYY-MM-DD')를 고른다. 그날은
 *   ① 사장님 QR 스캔 · 카카오 챗봇 사용 · 손님 확인코드 셀프 사용 · 부분 사용이 **전부 막힌다**(워커 `voucher-unusable-dates.ts`)
 *   ② 손님 상세 '이용 안내' 에 "사용할 수 없는 날: 12월 25일" 이 보인다(사기 전에 안다).
 * 저장은 `product_supply_meta.unusable_dates`(쉼표로 이은 날짜) — products 컬럼 추가 금지(예산제).
 *
 * 이 파일은 순수 함수만 — 화면과 워커가 같은 판정을 쓴다.
 */

export const UNUSABLE_DATES_META_KEY = 'unusable_dates'
/** 한 이용권에 고를 수 있는 날짜 수 — 휴무일 정도의 쓰임이다(요일 반복은 다른 기능). */
export const UNUSABLE_DATES_MAX = 60

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const KST_MS = 9 * 60 * 60 * 1000

function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** 입력(배열 · 쉼표 문자열 · 아무거나) → 진짜 날짜만, 중복 없이, 오름차순, 최대 개수까지. */
export function normalizeUnusableDates(input: unknown): string[] {
  const raw: unknown[] = Array.isArray(input)
    ? input
    : typeof input === 'string' ? input.split(',') : []
  const set = new Set<string>()
  for (const v of raw) {
    const s = String(v ?? '').trim()
    if (isRealDate(s)) set.add(s)
  }
  return [...set].sort().slice(0, UNUSABLE_DATES_MAX)
}

/** 저장 문자열(메타 값). 빈 목록이면 빈 문자열. */
export function serializeUnusableDates(dates: readonly string[]): string {
  return normalizeUnusableDates([...dates]).join(',')
}

/** 지금(ms) 기준 한국 날짜 'YYYY-MM-DD'. */
export function kstDateOf(nowMs: number): string {
  return new Date(nowMs + KST_MS).toISOString().slice(0, 10)
}

/**
 * 🗓️ 2026-12-08 **매주 쉬는 요일** (휴일도 부산점 *"정기휴무: 매주 수·목 / 추가 휴무: 12/21, 12/22, 12/28"* — 대표 전달).
 *   날짜만 있을 땐 매주 휴무를 몇 달 치 하나하나 넣어야 했고, 손님 화면에 날짜가 20개 넘게 늘어섰다.
 *   요일(0=일 … 6=토)은 따로 저장하고, 손님에게는 "매주 수·목" 한 줄 + 그 밖의 날짜만 보인다.
 */
export const UNUSABLE_WEEKDAYS_META_KEY = 'unusable_weekdays'
const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토']

/** 입력(배열 · 쉼표 문자열) → 0~6 정수, 중복 없이, 월요일부터(월…토, 일) 순서. */
export function normalizeUnusableWeekdays(input: unknown): number[] {
  const raw: unknown[] = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : []
  const set = new Set<number>()
  for (const v of raw) {
    const s = String(v ?? '').trim()
    if (!/^[0-6]$/.test(s)) continue
    set.add(Number(s))
  }
  return [...set].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
}

export function serializeUnusableWeekdays(days: readonly number[]): string {
  return normalizeUnusableWeekdays([...days]).join(',')
}

/** [3,4] → '매주 수·목'. 빈 배열이면 빈 문자열. */
export function unusableWeekdaysLabel(days: readonly number[]): string {
  const d = normalizeUnusableWeekdays([...days])
  return d.length ? `매주 ${d.map((n) => WEEKDAY_KO[n]).join('·')}` : ''
}

export function weekdayName(n: number): string { return WEEKDAY_KO[n] ?? '' }

/** 'YYYY-MM-DD' 의 요일(0=일). */
function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/**
 * 🟢 2026-12-14 **예외로 영업하는 날짜** (에이전시 *"매주 쉬는 요일을 체크하면 그 요일은 전부 막혀서, 이번 달만 23·24일을
 *   열어두는 예외 설정이 안 보여요"* — 대표 전달). 매주 쉬는 요일이라도 이 날짜에는 사용처리가 된다.
 *   규칙은 하나뿐이다: **요일 휴무만 연다.** 같은 날을 '사용 불가 날짜' 로도 골랐다면 막는 쪽이 이긴다
 *   (화면은 한쪽에 넣으면 다른 쪽에서 빼므로 둘이 겹칠 일은 손으로 저장값을 건드렸을 때뿐이다).
 * 저장은 `product_supply_meta.open_dates`(쉼표로 이은 날짜) — 형식·상한은 사용 불가 날짜와 같다.
 */
export const OPEN_DATES_META_KEY = 'open_dates'

/** 오늘(한국 날짜)이 사용 불가 날짜인가 — 고른 날짜이거나, 매주 쉬는 요일인데 예외로 영업하는 날이 아니면. */
export function isUnusableOn(
  dates: readonly string[], nowMs: number, weekdays: readonly number[] = [], openDates: readonly string[] = [],
): boolean {
  const today = kstDateOf(nowMs)
  if (dates.includes(today)) return true
  return weekdays.length > 0 && weekdays.includes(weekdayOf(today)) && !openDates.includes(today)
}

/** 손님에게 보일 날짜 — 앞으로의 날 중 **매주 쉬는 요일과 겹치지 않는 것**만(겹치면 "매주 수·목" 한 줄이 이미 말한다). */
export function extraUnusableDates(dates: readonly string[], weekdays: readonly number[], nowMs: number): string[] {
  return upcomingUnusableDates(dates, nowMs).filter((d) => !weekdays.includes(weekdayOf(d)))
}

/**
 * 손님에게 "이 날은 쓸 수 있어요" 로 알릴 날짜 — 앞으로의 날 중 **매주 쉬는 요일에 떨어지는 것**만
 * (평소 영업일을 예외로 고른 것은 말할 거리가 없다). 사용 불가 날짜로도 고른 날은 뺀다(막는 쪽이 이긴다).
 */
export function upcomingOpenDates(openDates: readonly string[], weekdays: readonly number[], nowMs: number, dates: readonly string[] = []): string[] {
  if (!weekdays.length) return []
  return upcomingUnusableDates(openDates, nowMs).filter((d) => weekdays.includes(weekdayOf(d)) && !dates.includes(d))
}

/** '2026-12-25' → '12월 25일' (해가 다르면 '2027년 1월 1일'). */
export function unusableDateLabel(date: string, nowMs?: number): string {
  if (!isRealDate(date)) return date
  const [y, m, d] = date.split('-').map(Number)
  const thisYear = nowMs != null ? Number(kstDateOf(nowMs).slice(0, 4)) : y
  return y === thisYear ? `${m}월 ${d}일` : `${y}년 ${m}월 ${d}일`
}

/** 지난 날짜는 빼고 — 손님에게는 앞으로의 날만 말한다. */
export function upcomingUnusableDates(dates: readonly string[], nowMs: number): string[] {
  const today = kstDateOf(nowMs)
  return dates.filter((d) => d >= today)
}

/** 사용 시도가 막힐 때 화면에 보이는 문장. */
export function unusableTodayMessage(nowMs: number): string {
  return `오늘(${unusableDateLabel(kstDateOf(nowMs), nowMs)})은 이 이용권을 사용할 수 없는 날이에요. 다른 날에 사용해 주세요.`
}
