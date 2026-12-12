/**
 * 🏨 온다 예약 만들기·취소하기 흐름 — 2026-12-12 연동 뼈대. **아직 아무 데서도 부르지 않는다.**
 *
 * 붙일 자리(설계 문서 §4 — 머니 경로라 C등급, 결정 문서 뒤에만 배선):
 *   ① 결제 승인 뒤: src/features/group-buy/api/stays-public.routes.ts  POST /stays/bookings/confirm
 *      "달력 차감(available_count > 0 가드) 성공" 바로 다음, 예약 확정 응답 전에 reserveOnOndaAfterPayment().
 *      실패(ok:false) → 이미 있는 "초과 예약" 되돌리기 길(달력 복구 → 토스 자동 환불 → 예약 취소 → 주문 REFUNDED)을
 *      그대로 탄다. 새 환불 코드를 만들지 않는다.
 *   ② 손님·관리자 취소: 같은 파일 취소 경로 + src/features/admin/api/admin-stays.routes.ts 취소
 *      → 환불 금액 계산(src/worker/utils/stay-cancel-amount.ts) 전에 getRefundPolicy 로 온다 정책을 보고,
 *        유어딜 환불이 온다 환불보다 크면 차액을 누가 부담하는지 계약 조건대로(결정 문서 결정 2).
 *   ③ 정산: 판매처 모델에서는 숙소 사장님이 아니라 **온다에 돈을 보낸다** → payouts 에 셀러 정산을 만들지 않는
 *      분기가 필요(결정 문서 결정 2). 이 파일은 돈을 옮기지 않는다.
 *
 * 순서 원칙(레포 규칙 — CAS 선점 후 부작용): 연결 행 선점(claimOndaBookingLink) → 온다 호출 → 결과 기록.
 * 같은 예약을 두 번 부르면 두 번째는 온다를 부르지 않는다. 온다는 같은 판매처 예약번호를 또 받으면 400 을 주고,
 * client.createBooking 이 그때 조회로 기존 예약을 돌려준다(이중 안전).
 */
import type { D1Database } from '@cloudflare/workers-types'
import { OndaApiError, type OndaChannelClient } from './client'
import { allNightsAvailable, buildOndaBookingBody, ondaChannelBookingNumber, stayNights, sumNightlySalePrice, type StayBookingForOnda } from './mapping'
import { claimOndaBookingLink, loadRoomLink, markOndaBookingLink } from './store'

type OndaClient = OndaChannelClient

export type ReserveResult =
  | { ok: true; skipped: 'not_linked' | 'already_requested' }
  | { ok: true; onda_booking_number: string; onda_total_amount: number }
  | { ok: false; reason: 'sold_out' | 'price_unknown' | 'onda_error' | 'bad_input'; detail?: string }

export async function reserveOnOndaAfterPayment(
  DB: D1Database,
  client: OndaClient,
  booking: StayBookingForOnda & { room_id: number },
): Promise<ReserveResult> {
  const link = await loadRoomLink(DB, booking.room_id)
  if (!link) return { ok: true, skipped: 'not_linked' }   // 온다와 연결 안 된 객실 — 기존 흐름 그대로

  const nights = stayNights(booking.check_in_date, booking.check_out_date)
  if (nights.length === 0) return { ok: false, reason: 'bad_input', detail: '날짜 지정 예약이 아님' }

  const channelNo = ondaChannelBookingNumber(booking.order_id, booking.stay_booking_id)
  const claimed = await claimOndaBookingLink(DB, {
    stay_booking_id: booking.stay_booking_id, order_id: booking.order_id, room_id: booking.room_id, channel_booking_number: channelNo,
  })
  if (!claimed) return { ok: true, skipped: 'already_requested' }

  try {
    const avail = await client.checkAvail(link.onda_property_id, link.onda_roomtype_id, link.onda_rateplan_id, booking.check_in_date, booking.check_out_date)
    if (!avail.availability || !allNightsAvailable(avail.dates, nights)) {
      await markOndaBookingLink(DB, booking.stay_booking_id, { status: 'failed', last_error: 'sold_out' })
      return { ok: false, reason: 'sold_out' }
    }
    const inv = await client.getInventories([link.onda_rateplan_id], booking.check_in_date, nights[nights.length - 1])
    const amount = sumNightlySalePrice(inv.filter((i) => String(i.rateplan_id) === String(link.onda_rateplan_id)), nights)
    if (amount === null) {
      await markOndaBookingLink(DB, booking.stay_booking_id, { status: 'failed', last_error: 'price_unknown' })
      return { ok: false, reason: 'price_unknown' }
    }
    const created = await client.createBooking(link.onda_property_id, buildOndaBookingBody(booking, link, amount))
    await markOndaBookingLink(DB, booking.stay_booking_id, {
      status: 'confirmed', onda_booking_number: created.booking_number, onda_total_amount: created.total_amount,
    })
    return { ok: true, onda_booking_number: created.booking_number, onda_total_amount: created.total_amount }
  } catch (e) {
    const msg = e instanceof OndaApiError ? `${e.status} ${e.path}` : (e instanceof Error ? e.message : 'unknown')
    await markOndaBookingLink(DB, booking.stay_booking_id, { status: 'failed', last_error: msg }).catch(() => {})
    return { ok: false, reason: 'onda_error', detail: msg }
  }
}

/**
 * 온다 쪽 취소. 환불 금액은 **온다의 지금 정책**으로 계산해 보낸다(문서: Dynamic Policy 가 실제 기준).
 * 유어딜 손님 환불 금액 계산은 여기서 하지 않는다 — 위 ② 자리에서 이 결과를 보고 정한다.
 */
export async function cancelOnOnda(
  DB: D1Database,
  client: OndaClient,
  v: { stay_booking_id: number; property_id: string; onda_booking_number: string; total_amount: number; refund_amount: number; reason: string },
): Promise<{ ok: boolean; refund_amount?: number; detail?: string }> {
  try {
    const r = await client.cancelBooking(v.property_id, v.onda_booking_number, {
      canceled_by: 'user', reason: v.reason.slice(0, 100), currency: 'KRW', total_amount: v.total_amount, refund_amount: v.refund_amount,
    })
    await markOndaBookingLink(DB, v.stay_booking_id, { status: 'canceled' })
    return { ok: true, refund_amount: r.refund_amount }
  } catch (e) {
    const msg = e instanceof OndaApiError ? `${e.status} ${e.path}` : (e instanceof Error ? e.message : 'unknown')
    return { ok: false, detail: msg }
  }
}
