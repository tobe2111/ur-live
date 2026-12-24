/**
 * 📊 에이전시 콘솔 — **우리 이용권 판매 내역** 화면 (2026-10-24 대표 확정 "판매 내역·통계까지")
 *   서버: `GET /api/agency-console/stores/:sellerId/sales?period=` (직원 토큰 — 매장 좌석 없이 본다).
 *
 * 그 매장에서 **우리가 맡은 기간 안에** 팔린 우리 이용권만(사장님 성과표 '누가 팔았나' 와 같은 귀속).
 * 손님 정보·이용권 코드는 없다. 사용처리(QR)는 매장 몫이라 여기엔 상태 보기만 있다.
 */
import { useEffect, useState } from 'react'
import SegmentedTabs from '@/components/ui/segmented-tabs'
import { formatPrice } from '@/utils/format'
import { formatKSTShort } from '@/utils/date'
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import NextStep from '@/pages/owner-kit/NextStep'
import { PlateRow } from '@/pages/user-profile/my-sales/ui'
import AgencySalesFlow, { type AgencySalesSummary as Summary } from './AgencySalesFlow'
import { agencyRequest } from './agency-api'
import { useAgencyPayoutOn } from '@/hooks/useAgencyPayoutOn'
import { agencySalesNote } from '@/shared/agency-share-note'

type Period = 'month' | '30d' | 'all'
interface Share { pct: number | null; amount: number }
interface SaleItem { id: number; productName: string; price: number; status: string; soldAt: string; usedAt: string | null }

const PERIODS: { key: Period; label: string }[] = [
  { key: 'month', label: '이번 달' },
  { key: '30d', label: '최근 30일' },
  { key: 'all', label: '전체' },
]
const STATUS_LABEL: Record<string, string> = { unused: '미사용', used: '사용', refunded: '환불', expired: '기간 지남' }

export default function AgencySalesSheet({ sellerId, storeName, onClose }: { sellerId: number; storeName: string; onClose: () => void }) {
  const [period, setPeriod] = useState<Period>('month')
  const payoutOn = useAgencyPayoutOn()
  const [data, setData] = useState<{ period: Period; summary: Summary; items: SaleItem[]; share?: Share } | null>(null)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let alive = true
    setError('') // 🎬 종전 기간의 그림은 새 답이 올 때까지 남겨 둔다 — 지웠다 다시 그리면 화면이 깜빡이고 무엇이 바뀌었는지 안 보인다.
    void agencyRequest<{ data: { summary: Summary; items: SaleItem[]; share?: Share } }>(`/stores/${sellerId}/sales?period=${period}`).then((r) => {
      if (!alive) return
      if (!r.ok || !r.data.data) { setError(r.data.error || '판매 내역을 불러오지 못했어요'); return }
      setData({ ...r.data.data, period })
    })
    return () => { alive = false }
  }, [sellerId, period, nonce])

  return (
    <FullPage title={`${storeName} 판매 내역`} onClose={onClose}>
      <div className="mx-3 mt-3">
        <SegmentedTabs<Period> ariaLabel="기간" value={period} onChange={setPeriod} items={PERIODS.map((p) => ({ id: p.key, label: p.label }))} />
      </div>

      {error ? (
        <div className="px-4 py-6 text-center">
          <p className="text-[13px] text-tone-bad">{error}</p>
          <button type="button" onClick={() => setNonce((n) => n + 1)} className="mt-2 text-[13px] font-medium text-brand-text underline">다시 시도</button>
        </div>
      ) : !data ? (
        <p className="px-4 py-8 text-center text-[13px] text-gray-500 dark:text-gray-400">불러오는 중…</p>
      ) : (
        <div className={data.period === period ? 'transition-opacity' : 'opacity-60 transition-opacity'} aria-busy={data.period !== period || undefined}>
          <AgencySalesFlow summary={data.summary} period={data.period} />
          <div className="mt-3 px-4">
            <PlateRow label="우리 수수료" desc={agencySalesNote(payoutOn) || undefined}
              value={data.share?.pct == null ? '아직 안 정함' : `${formatPrice(data.share.amount)} (${data.share.pct}%)`} />
          </div>
          {/* 🤝💰 인플루언서 소개비는 2026-12-14 매장 판의 자기 줄(AgencyDealsRow)로 옮겼다 — 여기 묻혀 있어서 못 찾았다. */}
          {data.items.length === 0 ? (
            <NextStep title="이 기간에 팔린 것이 없어요" />
          ) : (
            <ul className="mt-3 divide-y divide-rule px-4">
              {data.items.map((it) => (
                <li key={it.id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-gray-900 dark:text-white">{it.productName}</span>
                    <span className="block text-[12px] text-gray-400 dark:text-gray-500">{formatKSTShort(it.soldAt)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[13px] tabular-nums text-gray-900 dark:text-white">{formatPrice(it.price)}</span>
                    <span className={`block text-[12px] ${it.status === 'refunded' ? 'text-tone-bad' : it.status === 'used' ? 'text-tone-ok' : 'text-gray-500'}`}>
                      {STATUS_LABEL[it.status] ?? it.status}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.items.length >= 100 && <p className="px-4 py-3 text-[13px] text-gray-500 dark:text-gray-400">최근 100건까지 보여요</p>}
        </div>
      )}
    </FullPage>
  )
}
