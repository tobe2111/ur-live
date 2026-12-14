/**
 * 📦 2026-12-14 택배 주문의 **배송완료 ≠ 구매확정** — 두 단계를 나눈 판정 SSOT.
 *
 * 종전엔 한 단계였다: 손님이 '구매확정'을 누르면 SHIPPING → DELIVERED 로 넘기며 그것이 곧 확정이었고,
 * 택배 추적이 '배송완료'를 잡아 DELIVERED 로 바꾸면 **확정 버튼이 사라져** 손님은 확정할 길이 없었다.
 * 이제 순서는:
 *   SHIPPING ─(추적 완료 · 7일 추정 · 손님 확정)→ DELIVERED(배송완료) ─(손님 확정 · 7일 자동)→ 구매확정
 * 구매확정은 `orders.settlement_status` 로 표시한다(새 컬럼 없음). 'completed' 는 옛 자동 처리가 남긴 값이다.
 * ⚠️ 이 표시는 돈을 움직이지 않는다 — 택배 매출 송금은 원장 보류 14일이 정한다(order-ledger-credit.ts).
 */

export const PURCHASE_CONFIRMED_VALUES = ['confirmed', 'completed'] as const

/** 배송완료 뒤 손님이 아무것도 안 하면 구매확정으로 넘어가는 날 수(반품 창과 같다). */
export const AUTO_PURCHASE_CONFIRM_DAYS = 7

export function isPurchaseConfirmed(o: { settlement_status?: string | null } | null | undefined): boolean {
  const s = String(o?.settlement_status ?? '').toLowerCase()
  return (PURCHASE_CONFIRMED_VALUES as readonly string[]).includes(s)
}

/** 손님이 지금 구매확정을 누를 수 있는가 — 배송중이거나, 배송완료인데 아직 확정 전. */
export function canConfirmPurchase(o: { status?: string | null; settlement_status?: string | null }): boolean {
  const st = String(o.status ?? '').toUpperCase()
  if (st === 'SHIPPING') return true
  return st === 'DELIVERED' && !isPurchaseConfirmed(o)
}
