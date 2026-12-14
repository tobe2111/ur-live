/**
 * 🤝💰 에이전시 매장 판 — **'인플루언서 소개비'** 줄 (2026-12-14 대표 *"그 안으로 전부 진행해줘"* ④)
 *   판매 내역 시트 맨 아래 숨어 있던 것을 판 위의 자기 줄로 꺼낸다. 오른쪽 값 = 걸린 계약 수 · 적용 중 최대 %.
 *   스위치가 꺼져 있으면(`enabled:false`) 줄을 그리지 않는다. 조회 실패면 값 자리만 비운다(0 으로 위장하지 않는다).
 */
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { agencyRequest } from './agency-api'
import { summarizeDeals, type AgencyDealsSummary } from './AgencyDealsSection'

const AgencyDealsSheet = lazy(() => import('./AgencyDealsSheet'))

export function dealsRowValue(s: AgencyDealsSummary | null): string {
  if (!s) return ''
  if (s.count === 0) return '아직 없음'
  const parts = [`${s.count}건`]
  if (s.maxActivePct > 0) parts.push(`최대 ${s.maxActivePct}%`)
  if (s.pending > 0) parts.push(`승인 대기 ${s.pending}`)
  return parts.join(' · ')
}

export default function AgencyDealsRow({ sellerId, storeName }: { sellerId: number; storeName: string }) {
  const [enabled, setEnabled] = useState(false)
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="agency-deals-row"
        className="mt-2 w-full flex items-center gap-3 px-4 lg:px-5 min-h-[48px] rounded-[10px] text-left active:bg-gray-50 dark:active:bg-white/5"
      >
        <span className="flex-1 min-w-0 text-[15px] font-medium text-gray-900 dark:text-white truncate">인플루언서 소개비</span>
        <span className="shrink-0 text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">{dealsRowValue(summary)}</span>
        <ChevronRight className="w-4 h-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
      </button>
      {open && (
        <Suspense fallback={null}>
          <AgencyDealsSheet sellerId={sellerId} storeName={storeName} onClose={() => setOpen(false)} onChanged={onChanged} />
        </Suspense>
      )}
    </>
  )
}
