/**
 * 딜 내역 한 줄을 손님에게 어떻게 읽어 줄지 (2026-12-26).
 *
 * 원장(`point_transactions`)에는 규약이 두 개 섞여 있다: 딜 수량이 `points_amount` 에 **부호 없이** 적힌 행과,
 *   `amount` 에 **부호까지** 적힌 행(`ledger-integrity-checks.ts` 의 표). 화면은 `amount > 0` 이면 받은 딜로 읽어서
 *   **산 돈이 초록 '+7,500딜'** 로 보였다. 잔액은 늘 맞았고 표시만 틀렸다. 서버 필터와 화면이 이 파일 하나를 쓴다.
 */

/** 잔액을 깎는데 크기만(양수로) 적는 종류. `ledger-integrity-checks.ts` 의 `LEGACY_SPEND_TYPES` 와 같은 목록이다(시험이 대조). */
export const DEAL_SPEND_TYPES = ['donate', 'cash_withdraw', 'use', 'spend', 'deduct'] as const

export type DealHistoryFilter = '' | 'in' | 'out'

interface DealRow { type: string; amount: number; points_amount?: number | null; description?: string | null }

/** 이 줄로 딜이 얼마나 늘었나(+) 줄었나(−). */
export function dealDelta(tx: DealRow): number {
  const raw = Number(tx.points_amount) || Number(tx.amount) || 0
  return (DEAL_SPEND_TYPES as readonly string[]).includes(tx.type) ? -Math.abs(raw) : raw
}

/** 운영자용 표식(주문 번호·묶음 번호·머리표)을 뺀 이름. */
export function dealTitle(tx: DealRow): string {
  if (tx.type === 'legacy_reconcile' || tx.type === 'orphan_merge') return '잔액 보정'
  const s = String(tx.description ?? '').replace(/^\[[^\]]*\]\s*/, '').replace(/\s*\((?:#\d+|(?:order|group|ref)[: ][^)]*)\)\s*$/, '').trim()
  const named = s.replace(/\s+—\s+/g, ', ').replace(/^바우처 /, '이용권 ')
  const cancelled = named.match(/^공동구매 자동 환불 \(주문 실패\): (.+)$/)
  if (cancelled) return `${cancelled[1]} 구매 취소`
  return named.replace(/^공동구매: /, '') || (dealDelta(tx) < 0 ? '딜 사용' : '딜 적립')
}

const SPEND_IN = DEAL_SPEND_TYPES.map((t) => `'${t}'`).join(',')

/**
 * 손님에게 보일 줄만. 결제창만 열고 닫은 충전(`payment_key` 없음)은 받은 딜이 아니고,
 *   버킷 재분류는 딜이 움직이지 않은 장부 정리다. 광고 보상은 `charge` 인데 `amount = 0` 이라 남는다.
 */
export const DEAL_HISTORY_VISIBLE_SQL = `NOT (type = 'charge' AND payment_key IS NULL AND COALESCE(amount, 0) > 0) AND type != 'bucket_reclass'`
export const DEAL_HISTORY_FILTER_SQL: Record<Exclude<DealHistoryFilter, ''>, string> = {
  out: `(type IN (${SPEND_IN}) OR COALESCE(NULLIF(points_amount, 0), amount) < 0)`,
  in: `NOT (type IN (${SPEND_IN}) OR COALESCE(NULLIF(points_amount, 0), amount) < 0)`,
}
