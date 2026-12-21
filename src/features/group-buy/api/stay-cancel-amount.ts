/**
 * 🏨🔐 2026-11-18 (대표 승인) — 숙소 예약 취소 때 토스에 보낼 취소 금액.
 *
 * 금액을 **안 실으면** 토스는 그 결제를 통째로 취소한다. 그래서 "100% 환불 = 금액 생략" 은 그 결제에 예약이
 * **하나뿐일 때만** 맞다. 다객실(한 결제 · 방 여러 개)에서 그렇게 하면 방 하나를 취소했는데 전액이 돌아가고
 * 나머지 방은 예약된 채 남는다.
 *
 * ## 못 막는 것
 * - 예약 수를 못 셌을 때(조회 실패)는 **단독이 아니라고 본다** — 이 방 값만 돌려준다. 덜 돌려준 것은 고객센터가
 *   채울 수 있지만, 더 돌려준 것은 되돌릴 수 없다.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { stayPensionRefundRate } from '../../../shared/stay-cancel-policy'

export function stayIsSoleBooking(siblingCount: number | null | undefined): boolean {
  return Number(siblingCount) === 1
}

/** 토스 `cancelAmount` — undefined 면 전체 취소. */
export function stayCancelAmount(refundRate: number, refundAmount: number, soleBooking: boolean): number | undefined {
  return refundRate >= 1.0 && soleBooking ? undefined : refundAmount
}

/** 그 결제(order)에 묶인 예약 수를 세어 취소 금액을 정한다. */
export async function stayCancelAmountFor(
  DB: D1Database, orderId: number, refundRate: number, refundAmount: number,
): Promise<number | undefined> {
  const row = await DB.prepare('SELECT COUNT(*) AS n FROM stay_bookings WHERE order_id = ?')
    .bind(orderId).first<{ n: number }>().catch(() => null)
  return stayCancelAmount(refundRate, refundAmount, stayIsSoleBooking(row?.n))
}

export const STAY_VOUCHER_EXPIRED_CANCEL = '유효기간이 지난 숙박권은 취소·환불할 수 없어요. 이용한 것으로 처리돼요.'

interface CancelBooking { sale_mode?: string | null; voucher_used_at?: string | null; voucher_expires_at?: string | null }

/** DB 시각(`Z` 없는 UTC 문자열)을 ms 로. 그대로 `new Date` 하면 런타임 시간대에 따라 9시간 어긋난다. */
function dbUtcMs(v: string): number {
  return Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v.replace(' ', 'T')}Z`)
}

/**
 * 먼저 산 숙박권이 **안 쓴 채 유효기간이 지났나.** 그 숙박권은 환불 없이 이용한 것으로 닫힌다(`cron/stay-no-show.ts`,
 * 2026-11-25 대표 "숙소는 시간 지나면 … 사용 완료"). 새벽 마감 전(최대 하루)에 손님이 취소를 눌러도 결과는 같아야 하므로
 * 취소를 받지 않는다 — 받으면 예약이 '취소됨' 으로 닫혀 사장님 정산에서 빠진다.
 */
export function stayVoucherExpiredUnused(b: CancelBooking, now: number = Date.now()): boolean {
  if (b.sale_mode !== 'voucher' || b.voucher_used_at || !b.voucher_expires_at) return false
  const t = dbUtcMs(b.voucher_expires_at)
  return Number.isFinite(t) && t <= now
}

/**
 * 취소 환불율(0~1). 2026-11-25 에 `stays-public.routes.ts` 취소 분기에서 **계산 그대로** 옮겼다(그 파일이 크기 동결값에 붙어 있다).
 *   숙박권(날짜 없음): 미사용 · 미만료면 100%, 아니면 0 — 날짜가 없어 임박 취소 손실 개념이 없고 달력도 안 쓴다.
 *   날짜 예약: flexible 24시간 전 100% · standard 48시간 전 100% / 24시간 전 50% · strict 72시간 전 50% · non_refundable 0.
 *   pension(2026-12-20): **한국 날짜로** 이용일 며칠 전인지 — 21일 100% · 16일 80% · 11일 60% · 6일 40% · 그 안은 0.
 *     `check_in_date` 는 UTC 자정으로 읽히므로(호출부 `new Date(YYYY-MM-DD)`) 시각 차로 날짜를 세면 KST 새벽에 하루 어긋난다.
 */
export function stayCancelRefundRate(b: CancelBooking, policy: string, hoursUntilCheckIn: number, now: number = Date.now()): number {
  if (b.sale_mode === 'voucher') {
    const notExpired = !b.voucher_expires_at || dbUtcMs(b.voucher_expires_at) > now
    return !b.voucher_used_at && notExpired ? 1.0 : 0
  }
  if (policy === 'flexible') return hoursUntilCheckIn >= 24 ? 1.0 : 0
  if (policy === 'standard') return hoursUntilCheckIn >= 48 ? 1.0 : (hoursUntilCheckIn >= 24 ? 0.5 : 0)
  if (policy === 'strict') return hoursUntilCheckIn >= 72 ? 0.5 : 0
  if (policy === 'pension') {
    const checkInDay = Math.round((now + hoursUntilCheckIn * 3600000) / 86400000)
    const todayKst = Math.floor((now + 9 * 3600000) / 86400000)
    return stayPensionRefundRate(checkInDay - todayKst)
  }
  return 0
}

/**
 * 💬 2026-12-21 — 지금 취소하면 얼마가 돌아가나. 손님 취소 라우트와 '내 숙소' 목록(취소 버튼 확인창)이 **같은 계산**을 쓴다.
 *   전엔 손님이 금액을 모른 채 취소를 눌렀다 — 환불 0원 구간(체크인 임박)에서도 확인창은 사유만 물었고, 취소는 되돌릴 수 없다.
 *   `expired` 면 취소 자체를 받지 않는다(위 `stayVoucherExpiredUnused`).
 */
export interface StayCancelQuote { policy: string; hoursUntil: number; rate: number; amount: number; expired: boolean }
export function stayCancelQuote(
  b: CancelBooking & { total_amount: number; check_in_date: string | null },
  policyRaw: string | null | undefined, now: number = Date.now(),
): StayCancelQuote {
  const policy = policyRaw || 'standard'
  const hoursUntil = (new Date(b.check_in_date as string).getTime() - now) / 3600000
  const rate = stayCancelRefundRate(b, policy, hoursUntil, now)
  return { policy, hoursUntil, rate, amount: Math.floor(Number(b.total_amount) * rate), expired: stayVoucherExpiredUnused(b, now) }
}
