/**
 * 🎟️ 산 이용권이 지금 어떤 상태인가 — 주문내역 카드와 주문 상세가 같은 말을 하게 하는 한 곳 (2026-12-26)
 *
 * 종전엔 주문 상태(택배용)만 봐서, 취소한 주문·다 쓴 이용권·숙소 예약에도 "'내 이용권'에서 사용하세요" 가 붙었고
 * 상세를 열면 이용권이 '배송완료'·'상품준비중' 이었다. 장수는 서버(`attachPasses`)가 센다 — 모르면(undefined) 산 그대로 둔다.
 */
export interface OrderPasses { usable: number; used: number; expired: number; refunded: number }
export type PassState = 'cancelled' | 'stay' | 'usable' | 'used' | 'expired'

export const PASS_LABEL: Record<PassState, string> = {
  cancelled: '취소/환불', stay: '구매완료', usable: '구매완료', used: '사용 완료', expired: '기간 만료',
}

export function passStateOf(o: { status?: string | null; stay_booking_id?: number | null; passes?: OrderPasses | null }): PassState {
  if (['cancelled', 'refunded'].includes(String(o.status || '').toLowerCase())) return 'cancelled'
  if (Number(o.stay_booking_id) > 0) return 'stay'
  const p = o.passes
  if (!p || p.usable > 0) return 'usable'
  if (p.used > 0) return 'used'
  if (p.expired > 0) return 'expired'
  return p.refunded > 0 ? 'cancelled' : 'usable'
}
