/**
 * 💬 2026-12-21 — 숙소 취소 확인창에 "지금 취소하면 얼마가 돌아가는지" 를 쓴다.
 * 숫자는 서버(`stay-cancel-amount.ts` `stayCancelQuote`)가 취소 라우트와 **같은 함수**로 계산해 '내 숙소' 목록에 실어 준다.
 * 여기는 문장만 만든다 — 화면에서 다시 계산하지 않는다(규정이 바뀌면 둘이 갈라진다).
 */
import { formatNumber } from '@/utils/format'

export interface CancelQuote { rate: number; amount: number; expired: boolean }

/** 확인창 첫 줄. 서버가 금액을 안 실었으면(옛 응답) null — 종전 문구만 보여 준다. */
export function cancelQuoteLine(q: CancelQuote | null | undefined): string | null {
  if (!q || !Number.isFinite(q.rate) || !Number.isFinite(q.amount)) return null
  if (q.rate <= 0) return '지금 취소하면 환불금이 없어요. 취소 규정에 따라 결제 금액이 돌아가지 않아요.'
  if (q.rate >= 1) return `지금 취소하면 ${formatNumber(q.amount)}원 전액 환불돼요.`
  return `지금 취소하면 결제 금액의 ${Math.round(q.rate * 100)}%인 ${formatNumber(q.amount)}원이 환불돼요.`
}
