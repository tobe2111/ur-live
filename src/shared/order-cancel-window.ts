/**
 * 손님이 스스로 주문을 취소할 수 있는 때인가 — 주문내역 카드와 상세 창이 같이 쓴다 (2026-12-24)
 *
 * 이용권·교환권은 산 지 7일이 지나면 서버가 받지 않는다(`voucherOrderSelfCancelBlock`). 종전엔 버튼이 남아 있어
 * 이유까지 고르고 나서야 실패했다. ⚠️ 최종 판정은 서버다 — 여기는 "안 될 게 뻔한 버튼" 만 감춘다.
 */
import { safeDate } from '@/utils/safe-date'

const OPEN = ['pending', 'paid', 'confirmed', 'done']
const WEEK = 7 * 86400000

export function canCancelOrderNow(
  order: { status?: string | null; created_at?: string | null },
  isProduct: boolean,
  now: number = Date.now(),
): boolean {
  const s = String(order.status || '').toLowerCase()
  if (!OPEN.includes(s)) return false
  if (isProduct || s === 'pending') return true
  const at = safeDate(order.created_at)?.getTime() ?? NaN
  return !Number.isFinite(at) || now - at < WEEK
}
