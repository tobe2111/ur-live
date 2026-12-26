/**
 * 💰 매출과 수익 — 에이전시의 돈 이야기는 이 한 화면이다 (2026-12-26 대표 *"오늘 매출, 판매 알림, 수익 이 3가지 합칠 수 있지 않아?"* ·
 *   *"합칠 수 있는건 최대한 합쳐줘"*). 위에서부터 받을 돈 → 무엇이 팔렸나 → 가끔 보는 것(접힘).
 */
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import AgencyPayoutBlock from './AgencyPayoutBlock'
import AgencySalesBlock, { type SalesStore } from './AgencySalesBlock'
import { AgencyMoneyExplainer } from './AgencyMoneyExplainer'
import type { AgencyPayoutsResponse } from './agency-payout-model'

export default function AgencyMoneyPage({ canManage, payouts, onPayouts, stores, seenAt, onClose }: {
  canManage: boolean
  payouts: AgencyPayoutsResponse | null
  onPayouts: (r: AgencyPayoutsResponse) => void
  stores: SalesStore[]
  seenAt: string | null
  onClose: () => void
}) {
  return (
    <FullPage title="매출과 수익" onClose={onClose}>
      <AgencyPayoutBlock canManage={canManage} initial={payouts} onChanged={onPayouts} footer={<AgencyMoneyExplainer folded />}>
        {stores.length > 0 && <AgencySalesBlock stores={stores} seenAt={seenAt} />}
      </AgencyPayoutBlock>
    </FullPage>
  )
}
