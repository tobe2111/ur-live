/**
 * 💬 숙소 취소 환불율 — 서버 취소 처리와 결제 전 안내가 같이 쓰는 순수 계산(2026-12-23 `stay-cancel-amount.ts` 에서 글자 그대로 옮김).
 * 화면이 서버 파일을 불러오면 첫 화면에 큰 묶음이 딸려 온다(+49KB 실측).
 */
import { stayPensionRefundRate } from './stay-cancel-policy'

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
