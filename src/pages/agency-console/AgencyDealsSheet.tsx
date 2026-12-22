/**
 * 🤝💰 에이전시 — **인플루언서 소개비** 시트 (2026-12-14 대표 *"그 안으로 전부 진행해줘"*)
 *   두 군데서 연다: 에이전시 매장 판의 '인플루언서 소개비' 줄 · 이용권 화면 마진 계산기의 [+ 소개비 걸기].
 *   예전엔 '판매 내역 · 통계' 시트 맨 아래에만 있어서, 에이전시가 이 기능이 없다고 읽었다.
 */
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import AgencyDealsSection, { type AgencyDealsSummary } from './AgencyDealsSection'

export default function AgencyDealsSheet({ sellerId, storeName, onClose, onChanged }: {
  sellerId: number; storeName?: string; onClose: () => void; onChanged?: (s: AgencyDealsSummary) => void
}) {
  return (
    <FullPage title={storeName ? `${storeName} 인플루언서 소개비` : '인플루언서 소개비'} onClose={onClose}>
      <div className="pb-6">
        <AgencyDealsSection sellerId={sellerId} onChanged={onChanged} />
      </div>
    </FullPage>
  )
}
