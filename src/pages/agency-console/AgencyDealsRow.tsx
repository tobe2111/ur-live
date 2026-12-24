/**
 * 🤝💰 에이전시 매장 판 — **'인플루언서 소개비'** 줄 (2026-12-14 대표 *"그 안으로 전부 진행해줘"* ④)
 *   판매 내역 시트 맨 아래 숨어 있던 것을 판 위의 자기 줄로 꺼낸다. 오른쪽 값 = 걸린 계약 수 · 사장님 승인을 기다리는 수(% 까지 적으면 폰에서 줄 이름이 잘린다, 2026-12-24).
 *   스위치가 꺼져 있으면(`enabled:false`) 줄을 그리지 않는다. 조회 실패면 값 자리만 비운다(0 으로 위장하지 않는다).
 */
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { ListRow } from '@/pages/user-profile/list-grammar'
import { ProposeIcon } from '@/components/icons/urdeal-icons'
import { agencyRequest } from './agency-api'
import { summarizeDeals, type AgencyDealsSummary } from './AgencyDealsSection'

const AgencyDealsSheet = lazy(() => import('./AgencyDealsSheet'))

export function dealsRowValue(s: AgencyDealsSummary | null): string {
  if (!s) return ''
  if (s.count === 0) return '아직 없음'
  const parts = [`${s.count}건`]
  if (s.pending > 0) parts.push(`승인 대기 ${s.pending}`)
  return parts.join(' · ')
}

export default function AgencyDealsRow({ sellerId, storeName }: { sellerId: number; storeName: string }) {
  // 📐 답이 오기 전에도 줄은 서 있다 — 늦게 끼어들면 아래 줄이 밀린다(매장을 바꿀 때마다 그랬다). 꺼져 있다고 답하면 그때 걷는다.
  const [enabled, setEnabled] = useState(true)
  const [summary, setSummary] = useState<AgencyDealsSummary | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let alive = true
    void agencyRequest<{ enabled?: boolean; deals?: Parameters<typeof summarizeDeals>[0] }>(`/stores/${sellerId}/influencer-deals`).then((r) => {
      if (!alive || !r.ok) return
      setEnabled(!!r.data.enabled)
      setSummary(summarizeDeals(r.data.deals || []))
    })
    return () => { alive = false }
  }, [sellerId])
  const onChanged = useCallback((s: AgencyDealsSummary) => setSummary(s), [])

  if (!enabled) return null
  return (
    <>
      <ListRow
        icon={<ProposeIcon className="w-[18px] h-[18px]" aria-hidden="true" />}
        label="인플루언서 소개비"
        hint={dealsRowValue(summary)}
        accent={!!summary && summary.pending > 0}
        onClick={() => setOpen(true)}
        testId="agency-deals-row"
      />
      {open && (
        <Suspense fallback={null}>
          <AgencyDealsSheet sellerId={sellerId} storeName={storeName} onClose={() => setOpen(false)} onChanged={onChanged} />
        </Suspense>
      )}
    </>
  )
}
