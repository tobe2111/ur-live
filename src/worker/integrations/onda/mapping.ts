/**
 * 🏨 온다 ↔ 유어딜 숙소 변환 — 순수 함수만(DB·네트워크 없음). 2026-12-12 연동 뼈대.
 *
 * 원칙(설계 문서 §3):
 *   - 온다에 연결된 객실은 **온다 재고가 진실**이다. 유어딜 달력(product_stay_calendar)은 그 사본이다.
 *   - 셀러가 직접 막은 날(is_blocked=1)은 동기화가 풀지 않는다 — 막기는 사장님 권한.
 *   - 판매처 예약번호는 유어딜 주문·예약 번호로 결정적으로 만든다 → 재시도해도 같은 번호(중복 예약 방지).
 */
import type { OndaCreateBookingBody, OndaInventory, OndaRefundStep, OndaRoomLink } from './types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** 판매처 예약번호 — 같은 예약은 몇 번을 다시 시도해도 같은 값. */
export function ondaChannelBookingNumber(orderId: number, stayBookingId: number): string {
  if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isInteger(stayBookingId) || stayBookingId <= 0) {
    throw new Error('주문·예약 번호가 올바르지 않습니다')
  }
  return `URDEAL-STAY-${orderId}-${stayBookingId}`
}

/** 체크인~체크아웃 전날까지 투숙일 목록(UTC 날짜 산술 — 시간대 영향 없음). */
export function stayNights(checkIn: string, checkOut: string): string[] {
  if (!DATE_RE.test(checkIn) || !DATE_RE.test(checkOut)) return []
  const start = Date.parse(`${checkIn}T00:00:00Z`)
  const end = Date.parse(`${checkOut}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return []
  const n = Math.round((end - start) / 86_400_000)
  if (n > 365) return []
  return Array.from({ length: n }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10))
}

export interface CalendarSyncRow {
  room_id: number
  product_id: number
  stay_date: string
  available_count: number
  price_override: number | null
}

/**
 * 온다 재고 → 유어딜 달력 행. 연결된 요금제의 것만, 날짜 형식이 맞는 것만.
 * 가격은 온다 판매가(sale_price)를 그대로 넣는다 — ⚠️ 유어딜이 그 가격에 파는지(정가 판매 vs 할인)는
 * 계약 조건이 정한다(설계 문서 §5 결정 2). 그 전엔 `usePrice=false` 로 재고만 받는다.
 */
export function inventoriesToCalendarRows(
  link: Pick<OndaRoomLink, 'room_id' | 'product_id' | 'onda_rateplan_id'>,
  inventories: Array<Pick<OndaInventory, 'date' | 'vacancy' | 'sale_price'> & { rateplan_id: string | number }>,
  opts: { usePrice: boolean },
): CalendarSyncRow[] {
  const rows: CalendarSyncRow[] = []
  for (const inv of inventories) {
    if (String(inv.rateplan_id) !== String(link.onda_rateplan_id)) continue
    if (!DATE_RE.test(String(inv.date))) continue
    const vacancy = Number(inv.vacancy)
    const price = Number(inv.sale_price)
    rows.push({
      room_id: link.room_id,
      product_id: link.product_id,
      stay_date: inv.date,
      available_count: Number.isFinite(vacancy) && vacancy > 0 ? Math.floor(vacancy) : 0,
      price_override: opts.usePrice && Number.isFinite(price) && price > 0 ? Math.round(price) : null,
    })
  }
  return rows
}

/** 투숙일마다 재고가 1 이상인지 — 결제 직전 재확인(checkavail)의 판정. */
export function allNightsAvailable(dates: Array<{ date: string; vacancy: number }>, nights: string[]): boolean {
  if (nights.length === 0) return false
  const byDate = new Map(dates.map((d) => [d.date, Number(d.vacancy)]))
  return nights.every((n) => (byDate.get(n) ?? 0) >= 1)
}

/** 온다 요금 합계(투숙일 판매가 합) — 날짜 하나라도 빠지면 null(계산 불가 = 팔지 않는다). */
export function sumNightlySalePrice(
  inventories: Array<Pick<OndaInventory, 'date' | 'sale_price'>>,
  nights: string[],
): number | null {
  const byDate = new Map(inventories.map((i) => [i.date, Number(i.sale_price)]))
  let sum = 0
  for (const n of nights) {
    const p = byDate.get(n)
    if (p === undefined || !Number.isFinite(p) || p <= 0) return null
    sum += p
  }
  return Math.round(sum)
}

/**
 * 지금 취소하면 온다 정책상 돌려받는 금액. 정책 구간을 시각순으로 보고, `until` 이 아직 안 지난 첫 구간.
 * 모든 구간이 지났으면 0(취소 수수료 100%). 정책이 비어 있으면 null(모름 — 자동 환불하지 않는다).
 */
export function ondaRefundAt(policy: OndaRefundStep[] | null | undefined, now: Date): { refund: number; charge: number; percent: number } | null {
  if (!Array.isArray(policy) || policy.length === 0) return null
  const steps = policy
    .map((s) => ({ ...s, t: Date.parse(s.until) }))
    .filter((s) => Number.isFinite(s.t))
    .sort((a, b) => a.t - b.t)
  if (steps.length === 0) return null
  const hit = steps.find((s) => s.t >= now.getTime())
  if (!hit) {
    const last = steps[steps.length - 1]
    return { refund: 0, charge: Math.max(0, Number(last.refund_amount) + Number(last.charge_amount)), percent: 0 }
  }
  return { refund: Math.max(0, Math.round(hit.refund_amount)), charge: Math.max(0, Math.round(hit.charge_amount)), percent: hit.percent }
}

export interface StayBookingForOnda {
  order_id: number
  stay_booking_id: number
  check_in_date: string
  check_out_date: string
  guest_count: number
  guest_name: string
  guest_phone: string
  guest_email: string | null
  nationality?: string | null   // 해외 손님 대비 — 없으면 KR
}

/**
 * 예약 생성 본문. `ondaAmount` 는 **온다 요금 기준 금액**(유어딜 결제 금액이 아님 — 둘의 차이가 유어딜 몫이 되는지는
 * 계약이 정한다). 예약자 이메일은 온다 필수값이라, 손님 이메일이 없으면 만들지 않고 에러를 낸다(가짜 주소 금지).
 */
export function buildOndaBookingBody(
  b: StayBookingForOnda,
  link: Pick<OndaRoomLink, 'onda_rateplan_id'>,
  ondaAmount: number,
): OndaCreateBookingBody {
  if (!stayNights(b.check_in_date, b.check_out_date).length) throw new Error('날짜 지정 예약만 온다로 보낼 수 있습니다')
  if (!Number.isFinite(ondaAmount) || ondaAmount <= 0) throw new Error('온다 요금 합계를 알 수 없습니다')
  const email = String(b.guest_email || '').trim()
  if (!email) throw new Error('온다 예약에는 예약자 이메일이 필요합니다')
  const nationality = /^[A-Z]{2}$/.test(String(b.nationality || '')) ? String(b.nationality) : 'KR'
  const guest = { name: b.guest_name, email, phone: b.guest_phone, nationality }
  return {
    currency: 'KRW',
    channel_booking_number: ondaChannelBookingNumber(b.order_id, b.stay_booking_id),
    checkin: b.check_in_date,
    checkout: b.check_out_date,
    rateplans: [{
      rateplan_id: String(link.onda_rateplan_id),
      amount: Math.round(ondaAmount),
      number_of_guest: { adult: Math.max(1, Math.floor(Number(b.guest_count) || 1)) },
      guests: [guest],
    }],
    booker: { ...guest, timezone: 'Asia/Seoul' },
  }
}

/**
 * 온다 연결이 가능한 판매 방식인가. 온다 예약은 **날짜가 정해져야** 만들 수 있다.
 * 먼저 판매(voucher — 날짜 없이 팔고 나중에 사장님과 날짜 협의)는 온다로 보낼 날짜가 없다 → 연결 불가.
 * 'both' 는 날짜 예약 쪽만 온다를 쓰는 안이 가능하지만, 지금 뼈대는 'date' 만 허용한다(설계 문서 §5 결정 3).
 */
export function saleModeSupportsOnda(saleMode: string | null | undefined): boolean {
  return saleMode === 'date'
}
