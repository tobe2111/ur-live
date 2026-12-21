/**
 * 🏡 2026-12-21 숙소 예약을 **어드민·사장님이** 취소·환불하는 공용 뼈대.
 *
 * ## 왜 (대표 *"다 해줘"* — 숙소 한 바퀴 점검의 남은 일 ①·⑤)
 * 손님 취소(`stays-public.routes.ts` PATCH /stays/bookings/:id/cancel)는 2026-11~12 에 여러 번 다듬어졌는데,
 * 어드민 환불은 그 전 모양 그대로였다:
 *   - 이용권을 먼저 잡지 않았다 → 취소 순간 사장님이 QR 을 찍으면 **환불도 되고 사용도 됐다**
 *   - 상태를 CAS 없이 바꿨다 → 두 번 누르면 재고가 두 번 풀렸다
 *   - 100% 환불이면 토스에 금액을 안 실었다 → 다객실 결제는 **방 하나 취소에 전액**이 나갔다
 *   - 주문 장부(`refunded_amount`)·취소 수수료 정산·손님 알림이 없었다
 *   - 체크인 뒤(이미 쓴 이용권) 환불하면 매장 몫 원장이 그대로 남았다 → 돈을 돌려주고도 매장에 또 지급
 * 사장님은 취소할 길이 아예 없었다(체크인·체크아웃·노쇼만).
 * 두 길이 같은 규칙을 타도록 여기 한 곳에 모은다. 2026-12-21 같은 날 손님 취소도 이 뼈대로 옮겼다(대표 *"손님 취소도 같이 해줘"*) —
 * 손님 길에 남는 것은 취소 규정(환불율) 계산과 유효기간 지난 숙박권 거절뿐이다.
 *
 * ## 규칙
 * - 손님: `confirmed`·`pending` 만, 금액은 호출부가 취소 규정으로 계산한 값, 이미 쓴 이용권이면 거절.
 * - 사장님: `confirmed`·`pending` 만, **전액 환불**(매장 사정 취소는 손님 잘못이 아니다), 이미 쓴 이용권이면 거절.
 * - 어드민: 체크인·체크아웃·노쇼 뒤에도 가능(분쟁 해결), 금액 지정 가능. 이미 쓴 이용권이면 매장 몫 원장을 뒤집고
 *   남는 금액(총액 − 환불액)만 다시 적는다.
 * - 회수(소개비·에이전시 몫)는 환불액이 정해진 순간 한다 — 토스가 잠깐 실패해도(재시도 cron 이 나중에 돌려준다).
 *
 * ## 못 막는 것
 * - 토스 환불이 실패하면 예약은 `cancelled`(환불 미완)로 남고 어드민이 손으로 돌려줘야 한다 — 손님 취소와 같다.
 * - 이미 쓴 이용권의 owner-promo 차감(`debitOwnerPromoForOrder`, 게이트 OFF)은 되돌리지 않는다.
 */
import type { D1Database } from '@cloudflare/workers-types'

export type StayRefundActor = 'admin' | 'seller' | 'user'

export interface StayRefundInput {
  bookingId: number
  actor: StayRefundActor
  actorId: number | null
  reason: string
  /** 어드민: 비우면 전액 · 손님: 취소 규정으로 계산한 금액(호출부) · 사장님: 무시하고 언제나 전액. */
  refundAmount?: number | null
  /** 사장님이면 본인 매장 예약인지 본다. */
  sellerId?: number | null
  /** 손님이면 본인 예약인지 본다. */
  userId?: number | null
  /** 토스 취소 사유(없으면 '<누가>: <사유>'). */
  tossReason?: string
  /** 상태 기록 사유(없으면 사유 그대로). */
  logReason?: string
  tossEnv: { TOSS_SECRET_KEY?: string }
  waitUntil?: (p: Promise<unknown>) => void
}

export type StayRefundResult =
  | { ok: true; prevStatus: string; nextStatus: string; refundAmount: number; refundDone: boolean; refundError: string | null; voucherWasUsed: boolean }
  | { ok: false; httpStatus: 400 | 403 | 404 | 409; code: string; error: string }

/** 누가 어떤 상태에서 취소할 수 있나 — 시험이 이 표를 본다. */
export const STAY_REFUND_ALLOWED_FROM: Record<StayRefundActor, readonly string[]> = {
  seller: ['confirmed', 'pending'],
  user: ['confirmed', 'pending'],
  admin: ['confirmed', 'pending', 'checked_in', 'checked_out', 'no_show'],
}

/** 판매 수에 들어갔던 예약(결제 확정 뒤 상태)인가 — 취소하면 판매 수를 하나 뺀다. */
export function stayWasCounted(prevStatus: string): boolean {
  return prevStatus !== 'pending'
}

/** 토스 멱등 키 — 손님 취소는 종전 키 그대로(배포 전후 재시도가 같은 키로 막히게). */
export const STAY_REFUND_IDEMPOTENCY: Record<StayRefundActor, (id: number) => string> = {
  user: (id) => `stay-cancel-${id}`,
  seller: (id) => `seller-stay-cancel-${id}`,
  admin: (id) => `admin-stay-refund-${id}`,
}

export const STAY_REFUND_CLAWBACK_REASON: Record<StayRefundActor, string> = {
  user: 'stay_cancel', seller: 'stay_seller_cancel', admin: 'stay_admin_refund',
}

export function stayRefundAmountFor(actor: StayRefundActor, total: number, requested: number | null | undefined): number {
  const t = Math.max(0, Math.floor(Number(total) || 0))
  if (actor === 'seller' || requested == null || !Number.isFinite(Number(requested))) return t
  return Math.max(0, Math.min(t, Math.floor(Number(requested))))
}

export function stayRefundUserMessage(actor: StayRefundActor, refundAmount: number, refundDone: boolean): string {
  const who = actor === 'seller' ? '숙소 사정으로 ' : ''
  if (refundDone && refundAmount > 0) return `${who}예약이 취소되고 ₩${refundAmount.toLocaleString('ko-KR')}이 환불됐어요`
  if (refundAmount > 0) return `${who}예약이 취소됐어요 · 환불은 확인 후 처리됩니다`
  if (actor === 'user') return '예약이 취소됐어요 (환불 정책상 환불금은 없습니다)'
  return `${who}예약이 취소됐어요`
}

interface BookingRow {
  id: number; user_id: number | string; seller_id: number | null; status: string; total_amount: number
  room_id: number; check_in_date: string | null; check_out_date: string | null; order_id: number | null
}

export async function runStayRefund(DB: D1Database, p: StayRefundInput): Promise<StayRefundResult> {
  const b = await DB.prepare(
    `SELECT id, user_id, seller_id, status, total_amount, room_id, check_in_date, check_out_date, order_id
       FROM stay_bookings WHERE id = ?`,
  ).bind(p.bookingId).first<BookingRow>()
  if (!b) return { ok: false, httpStatus: 404, code: 'NOT_FOUND', error: '예약 없음' }
  if (p.actor === 'seller' && Number(b.seller_id) !== Number(p.sellerId)) return { ok: false, httpStatus: 403, code: 'FORBIDDEN', error: '권한 없음' }
  if (p.actor === 'user' && Number(b.user_id) !== Number(p.userId)) return { ok: false, httpStatus: 403, code: 'FORBIDDEN', error: '권한 없음' }
  if (!STAY_REFUND_ALLOWED_FROM[p.actor].includes(b.status)) {
    return { ok: false, httpStatus: 400, code: 'BAD_STATUS', error: `현재 상태 '${b.status}' 에서는 취소할 수 없어요` }
  }

  // ① 묶인 이용권을 **먼저** 잡는다 — 스캔과 겹치면 CAS 를 먼저 이긴 쪽이 이긴다(손님 취소와 같은 순서).
  const unify = await import('./stay-voucher-unify')
  const hold = await unify.holdStayVoucherForCancel(DB, b.id)
  if (hold === 'used' && p.actor !== 'admin') {
    return { ok: false, httpStatus: 409, code: 'STAY_VOUCHER_USED', error: '이미 체크인 처리된 예약은 취소할 수 없어요' }
  }
  const voucherWasUsed = hold === 'used'

  // ② 예약 원자 선점 — 진 쪽(두 번 누름·손님 취소와 동시)은 409. 재고·회수가 두 번 돌지 않는다.
  const claim = await DB.prepare(
    `UPDATE stay_bookings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status = ?`,
  ).bind(b.id, b.status).run().catch(() => null)
  if (!claim || (claim.meta?.changes ?? 0) === 0) {
    if (hold === 'held') await unify.releaseStayVoucherHold(DB, b.id)
    return { ok: false, httpStatus: 409, code: 'ALREADY', error: '이미 취소 처리된 예약입니다' }
  }

  const total = Math.max(0, Number(b.total_amount) || 0)
  const refundAmount = stayRefundAmountFor(p.actor, total, p.refundAmount)
  const orderId = Number(b.order_id) || 0

  // ③ 토스 환불 — 다객실이면 이 방 값만(금액을 빼면 결제 전체가 취소된다).
  let refundDone = false
  let refundError: string | null = null
  if (refundAmount > 0 && orderId) {
    const orderRow = await DB.prepare('SELECT payment_key FROM orders WHERE id = ?')
      .bind(orderId).first<{ payment_key: string | null }>().catch(() => null)
    if (orderRow?.payment_key) {
      const { tossCancelPayment } = await import('../../../worker/utils/toss-refund')
      const { stayCancelAmountFor } = await import('./stay-cancel-amount')
      const rate = total > 0 ? refundAmount / total : 0
      const who = p.actor === 'seller' ? '숙소 사정 취소' : p.actor === 'user' ? '예약 취소' : '어드민 환불'
      const result = await tossCancelPayment(p.tossEnv, orderRow.payment_key, {
        reason: (p.tossReason || `${who}: ${p.reason}`).slice(0, 200),
        amount: await stayCancelAmountFor(DB, orderId, rate, refundAmount),  // 🔐 단독 예약의 100% 환불만 전체 취소 — 다객실은 이 방 값만
        idempotencyKey: STAY_REFUND_IDEMPOTENCY[p.actor](b.id),
      })
      refundDone = result.ok
      refundError = result.ok ? null : `${result.error_code}: ${result.error_message}`
    } else {
      refundError = 'payment_key 없음 (수동 환불 필요)'
    }
  }
  if (refundDone && orderId) {
    await (await import('../../../worker/utils/order-refund-guards')).bookVoucherRefundOnOrder(DB, orderId, refundAmount).catch(() => false)
  }

  const nextStatus = refundDone ? 'refunded' : 'cancelled'
  await DB.prepare(
    `UPDATE stay_bookings
        SET status = ?, cancelled_at = COALESCE(cancelled_at, datetime('now')), cancellation_reason = ?,
            refund_amount = ?, refunded_at = ${refundDone ? "datetime('now')" : 'NULL'}, updated_at = datetime('now')
      WHERE id = ?`,
  ).bind(nextStatus, p.reason, refundAmount, b.id).run()

  // ④ 소개 적립 되돌리기 + 회수(소개비·에이전시 몫) — 환불액이 정해진 순간.
  if (refundDone && orderId) {
    await DB.prepare(
      "UPDATE affiliate_earnings SET status = 'refunded' WHERE order_id = ? AND COALESCE(status, 'pending') IN ('granted', 'pending', 'holding')",
    ).bind(orderId).run().catch(() => null)
  }
  if (refundAmount > 0 && orderId) {
    await (await import('./stay-referral')).clawbackStayReferral(DB, {
      orderId, bookingId: b.id, refundAmount, reason: STAY_REFUND_CLAWBACK_REASON[p.actor],
    }).catch(() => 0)
  }

  // ⑤ 이미 쓴 이용권(어드민만 여기 온다) — 매장 몫 원장을 뒤집고 이용권도 환불 상태로. 남는 금액은 ⑥ 이 다시 적는다.
  if (voucherWasUsed) {
    try {
      const v = await DB.prepare('SELECT id FROM vouchers WHERE stay_booking_id = ?').bind(b.id).first<{ id: number }>()
      if (v?.id) {
        // 이용권 상태를 먼저 — 원장 뒤집기가 실패해도 돌려준 이용권이 '사용 완료'로 남지 않게(원장은 아래 로그로 수동 확인).
        await DB.prepare("UPDATE vouchers SET status = 'refunded' WHERE id = ? AND status = 'used'").bind(v.id).run()
        await (await import('../../../worker/utils/ledger')).reverseVoucherUsedLedger(DB, v.id, `stay_admin_refund:${b.id}`)
      }
    } catch (e) { console.error('[stay-refund] used voucher reversal failed — 수동 확인', { booking_id: b.id, error: String(e) }) }
  }

  // ⑥ 판매 수 · 남는 금액 정산 · 사장님 벨 — 손님 취소와 같은 함수.
  const periodText = b.check_in_date ? `${b.check_in_date} ~ ${b.check_out_date}` : '숙박권'
  await (await import('./stay-sale-effects')).afterStayCancelled(DB, {
    bookingId: b.id, bookingTotal: total, refundAmount, periodText, wasConfirmed: stayWasCounted(b.status),
  }).catch(() => null)

  // ⑦ 재고 — 아직 묵지 않은(확정) 예약만 날짜를 다시 연다.
  if (b.status === 'confirmed' && b.check_in_date && b.check_out_date) {
    const { releaseStayInventory } = await import('../../../worker/utils/stay-inventory')
    await releaseStayInventory(DB, b.room_id, b.check_in_date, b.check_out_date)
  }

  await DB.prepare(
    `INSERT INTO stay_booking_status_log (booking_id, prev_status, new_status, changed_by_role, changed_by_id, reason)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(b.id, b.status, nextStatus, p.actor, p.actorId, refundError ? `${p.logReason || p.reason} (환불 실패: ${refundError})` : (p.logReason || p.reason))
    .run().catch(() => { /* 로그는 best-effort */ })

  // ⑧ 손님 알림(앱 안) — 종전 어드민 환불은 손님에게 아무 말도 없었다.
  const notify = (async () => {
    try {
      const { notifyUser } = await import('../../../lib/notifications')
      await notifyUser(DB, String(b.user_id), 'stay_booking_cancelled', '🏡 숙소 예약이 취소됐어요',
        stayRefundUserMessage(p.actor, refundAmount, refundDone), '/my-stays')
    } catch { /* fail-soft */ }
  })()
  if (p.waitUntil) p.waitUntil(notify); else await notify

  return { ok: true, prevStatus: b.status, nextStatus, refundAmount, refundDone, refundError, voucherWasUsed }
}
