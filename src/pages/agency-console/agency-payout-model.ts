/** 에이전시 정산의 모양 — 화면은 눌렀을 때만 받으므로 모양만 따로 둔다. */

export interface AgencyShareBalance { pending: number; available: number; requested: number; paid: number }
export interface AgencyPayoutRow {
  id: number; gross_amount: number; withholding_amount: number; net_amount: number
  tax_mode: 'tax_invoice' | 'withholding_3_3'; status: string; created_at: string; paid_at: string | null
}
export interface AgencyPayoutsResponse {
  enabled: boolean; minAmount?: number; payoutDay?: number; balance: AgencyShareBalance | null; payouts: AgencyPayoutRow[]
}
