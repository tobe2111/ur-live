/** 에이전시 정산의 모양과 '수익' 줄의 짧은 값 — 화면(시트)은 눌렀을 때만 받으므로 값만 따로 둔다. */
import { formatNumber } from '@/utils/format'

export interface AgencyShareBalance { pending: number; available: number; requested: number; paid: number }
export interface AgencyPayoutRow {
  id: number; gross_amount: number; withholding_amount: number; net_amount: number
  tax_mode: 'tax_invoice' | 'withholding_3_3'; status: string; created_at: string; paid_at: string | null
}
export interface AgencyPayoutsResponse {
  enabled: boolean; minAmount?: number; payoutDay?: number; balance: AgencyShareBalance | null; payouts: AgencyPayoutRow[]
}

/** 정산 줄의 짧은 값 — 쓸 수 있는 금액이 있으면 그 금액, 처리 중이면 '처리 중'. */
export function payoutRowHint(r: AgencyPayoutsResponse | null): string | undefined {
  if (!r?.enabled || !r.balance) return undefined
  if (r.balance.available > 0) return `${formatNumber(r.balance.available)}원`
  if (r.balance.requested > 0) return '처리 중'
  return undefined
}
