/**
 * 📊 에이전시가 **판 것** — '매출과 수익' 화면의 가운데 (2026-12-26 대표 *"오늘 매출, 판매 알림, 수익 이 3가지 합칠 수 있지 않아?"*)
 *   서버: `GET /api/agency-console/sales` · `/stores/:sellerId/sales` (직원 토큰 — 매장 좌석 없이 본다).
 *
 * 종전엔 같은 판매가 매장별 판매 내역과 판매 알림에 두 번 있었고, 매장이 둘이면 매장을 바꿔 가며 봐야 했다.
 * 이제 모든 매장이 한 목록이고(매장을 고르면 그 매장만), 아직 못 본 판매에는 점이 붙는다. 여는 것이 읽은 것이다.
 * 우리가 맡은 기간 안에 팔린 우리 이용권만 센다. 손님 정보·이용권 코드는 없다.
 */
import { useEffect, useRef, useState } from 'react'
import NotifDays from '@/components/notifications/NotifDays'
import { formatPrice } from '@/utils/format'
import NextStep from '@/pages/owner-kit/NextStep'
import { PlateRow } from '@/pages/user-profile/my-sales/ui'
import AgencySalesFlow, { type AgencySalesSummary as Summary } from './AgencySalesFlow'
import { agencyRequest } from './agency-api'
import { useAgencyPayoutOn } from '@/hooks/useAgencyPayoutOn'
import { agencySalesNote } from '@/shared/agency-share-note'

type Period = 'month' | 'all'
interface Share { pct: number | null; amount: number }
interface SaleItem { id: number; sellerId: number; productName: string; qty: number; price: number; status: string; soldAt: string }
export interface SalesStore { sellerId: number; name: string }

const STATUS_LABEL: Record<string, string> = { unused: '사용 전', used: '사용 완료', refunded: '환불', expired: '기간 지남' }
/** 처음엔 최근 것만 — 아래에 있는 지급 내역까지 한참 내려가지 않게. */
const FIRST_ROWS = 10

export default function AgencySalesBlock({ stores, seenAt }: {
  stores: SalesStore[]
  /** 지난번에 어디까지 봤나(UTC). 이보다 늦은 판매에 점이 붙는다. null = 모른다 → 점을 안 붙인다. */
  seenAt: string | null
}) {
  const [store, setStore] = useState<number | null>(null)
  const [period, setPeriod] = useState<Period>('month')
  const payoutOn = useAgencyPayoutOn()
  const [data, setData] = useState<{ key: string; period: Period; store: number | null; summary: Summary; items: SaleItem[]; share?: Share } | null>(null)
  const [error, setError] = useState('')
  const [nonce, setNonce] = useState(0)
  const [all, setAll] = useState(false)
  const key = `${store ?? 'all'}:${period}`
  const firstSeen = useRef(seenAt)

  useEffect(() => {
    let alive = true
    setError('') // 🎬 종전 그림은 새 답이 올 때까지 남겨 둔다 — 지웠다 다시 그리면 화면이 깜빡이고 무엇이 바뀌었는지 안 보인다.
    void agencyRequest<{ data: { summary: Summary; items: SaleItem[]; share?: Share } }>(`${store == null ? '' : `/stores/${store}`}/sales?period=${period}`).then((r) => {
      if (!alive) return
      if (!r.ok || !r.data.data) { setError(r.data.error || '판매 내역을 불러오지 못했어요'); return }
      setData({ ...r.data.data, period, store, key })
      setAll(false)
    })
    return () => { alive = false }
  }, [store, period, nonce, key])

  const nameOf = new Map(stores.map((s) => [s.sellerId, s.name]))
  const showStore = stores.length > 1 && data?.store == null
  const rows = data ? (all ? data.items : data.items.slice(0, FIRST_ROWS)) : []
  return (
    <section aria-label="판매" data-testid="agency-sales">
      {stores.length > 1 && (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 scrollbar-none" role="group" aria-label="매장">
          {[{ sellerId: null as number | null, name: '모든 매장' }, ...stores].map((s) => (
            <button key={s.sellerId ?? 'all'} type="button" aria-pressed={store === s.sellerId} onClick={() => setStore(s.sellerId)}
              className={`h-9 shrink-0 rounded-full px-3 text-[13px] font-medium ${store === s.sellerId ? 'bg-brand text-white' : 'bg-wash text-gray-700 dark:text-gray-200'}`}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      {error ? (
        <div className="py-6 text-center">
          <p className="text-[13px] text-tone-bad">{error}</p>
          <button type="button" onClick={() => setNonce((n) => n + 1)} className="mt-2 text-[13px] font-medium text-brand-text underline">다시 시도</button>
        </div>
      ) : !data ? (
        <p className="py-8 text-center text-[13px] text-gray-500 dark:text-gray-400">불러오는 중…</p>
      ) : (
        <div className={data.key === key ? 'transition-opacity' : 'opacity-60 transition-opacity'} aria-busy={data.key !== key || undefined}>
          <AgencySalesFlow summary={data.summary} resetKey={data.key} label={data.period === 'month' ? '이번 달 매출' : '지금까지 매출'}
            action={(
              <button type="button" onClick={() => setPeriod(period === 'month' ? 'all' : 'month')} className="-mr-2 h-9 shrink-0 px-2 text-[13px] font-medium text-brand-text">
                {period === 'month' ? '전체 보기' : '이번 달만'}
              </button>
            )} />
          <div className="mt-3">
            <PlateRow label="우리 수수료" desc={agencySalesNote(payoutOn) || undefined}
              value={data.store != null && data.share?.pct == null ? '아직 안 정함' : `${formatPrice(data.share?.amount ?? 0)}${data.share?.pct == null ? '' : ` (${data.share.pct}%)`}`} />
          </div>
          {data.items.length === 0 ? (
            <NextStep title="이 기간에 팔린 것이 없어요" />
          ) : (
            <div className="mt-5">
              <NotifDays rows={rows.map((it) => ({
                id: it.id, at: it.soldAt, title: it.productName, amount: formatPrice(it.price),
                fresh: !!firstSeen.current && it.status !== 'refunded' && it.soldAt > firstSeen.current,
                void: it.status === 'refunded',
                sub: `${showStore && nameOf.has(it.sellerId) ? `${nameOf.get(it.sellerId)} · ` : ''}${it.qty}장 ${STATUS_LABEL[it.status] ?? it.status}`,
              }))} />
              {!all && data.items.length > FIRST_ROWS && (
                <button type="button" onClick={() => setAll(true)} className="mt-3 h-11 w-full text-[15px] font-medium text-brand-text">
                  {data.items.length - FIRST_ROWS}건 더 보기
                </button>
              )}
              {all && data.items.length >= 100 && <p className="py-3 text-[13px] text-gray-500 dark:text-gray-400">최근 100건까지 보여요</p>}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
