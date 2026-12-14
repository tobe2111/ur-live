/**
 * 📦 2026-12-14 반품 · 교환 · 취소 요청 — 종류와 화면 문구의 **순수** SSOT(D1 없음).
 *   서버(`features/returns/api/return-kind.ts`)와 손님·판매자 화면이 같은 판정을 쓴다.
 *
 * - `return`   배송완료 뒤 반품 → 검수 → 환불.
 * - `exchange` 배송완료 뒤 교환 → 검수 → **환불 없이** 판매자가 새 상품을 보낸다(`exchanged_at`).
 * - `cancel`   상품 준비중(아직 안 보냄) 주문의 취소 요청 → 판매자 승인 = 전액 환불.
 *   결제완료 단계는 손님이 바로 취소하고(셀프), 배송이 시작되면 받은 뒤 반품한다.
 */

export type ReturnRequestType = 'return' | 'exchange' | 'cancel'

export const RETURN_REQUEST_TYPES: readonly ReturnRequestType[] = ['return', 'exchange', 'cancel']

export function normalizeRequestType(v: unknown): ReturnRequestType {
  return RETURN_REQUEST_TYPES.includes(v as ReturnRequestType) ? (v as ReturnRequestType) : 'return'
}

/** 취소 요청을 받을 수 있는 주문 상태 — 준비중 하나. */
export function canRequestCancel(orderStatus: string): { ok: true } | { ok: false; error: string } {
  const s = String(orderStatus || '').toUpperCase()
  if (s === 'PREPARING') return { ok: true }
  if (['PAID', 'DONE', 'PENDING', 'AWAITING_PAYMENT'].includes(s)) return { ok: false, error: '아직 준비 전이라 바로 취소할 수 있어요. 주문 목록의 취소 버튼을 눌러 주세요.' }
  if (['SHIPPING', 'DELIVERED'].includes(s)) return { ok: false, error: '이미 발송된 주문이에요. 받으신 뒤 반품을 신청해 주세요.' }
  return { ok: false, error: '취소 요청을 할 수 없는 주문이에요.' }
}

export interface ReturnLike {
  status: string
  request_type?: string | null
  exchanged_at?: string | null
}

/** 끝난 신청인가 — 거절·철회·환불, 그리고 새 상품까지 보낸 교환. */
export function isReturnClosed(r: ReturnLike): boolean {
  return ['rejected', 'cancelled', 'refunded'].includes(r.status) || !!r.exchanged_at
}

export type ReturnTone = 'neutral' | 'info' | 'ok' | 'bad'

const RETURN_LABELS: Record<string, [string, ReturnTone]> = {
  requested: ['요청', 'neutral'],
  approved: ['승인 (회수 송장 등록 필요)', 'info'],
  shipped: ['회수 발송', 'info'],
  received: ['수령 완료', 'info'],
  inspected: ['검수 완료', 'ok'],
  refunded: ['환불 완료', 'ok'],
  rejected: ['반려', 'bad'],
  cancelled: ['철회', 'neutral'],
}

/** 손님 화면의 상태 문구. 판매자 화면은 같은 값을 쓰되 행동 버튼으로 다음 일을 보여 준다. */
export function returnStatusLabel(r: ReturnLike): { label: string; tone: ReturnTone } {
  const type = normalizeRequestType(r.request_type)
  if (type === 'cancel') {
    const m: Record<string, [string, ReturnTone]> = {
      requested: ['취소 요청중', 'neutral'], approved: ['취소 처리중', 'info'],
      refunded: ['취소 완료', 'ok'], rejected: ['취소 거절', 'bad'], cancelled: ['철회', 'neutral'],
    }
    const [label, tone] = m[r.status] || m.requested
    return { label, tone }
  }
  if (type === 'exchange') {
    if (r.exchanged_at) return { label: '교환 상품 발송', tone: 'ok' }
    if (r.status === 'inspected') return { label: '교환 상품 준비중', tone: 'info' }
  }
  const [label, tone] = RETURN_LABELS[r.status] || RETURN_LABELS.requested
  return { label, tone }
}

/** 신청 종류 이름(목록의 작은 표). */
export function requestTypeName(t: unknown): string {
  const type = normalizeRequestType(t)
  return type === 'exchange' ? '교환' : type === 'cancel' ? '취소 요청' : '반품'
}
