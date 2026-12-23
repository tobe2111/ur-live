import { useMemo, useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import SegmentedTabs from '@/components/ui/segmented-tabs'
import { ListLoadError } from '@/components/ui/list-load-error'
import { formatNumber, formatPrice, safeNum } from '@/utils/format'
import { kstToday, type SalesMonth } from '@/shared/sales-month'
import { useAgencyPayoutOn } from '@/hooks/useAgencyPayoutOn'
import SalesCalendar, { MonthStepper, RunningTotal } from './SalesCalendar'
import { Guests, QuietHours, WhatSold, WhoSold, useWhoSold } from './SalesParts'
import StoresSales, { type StoreRow } from './StoresSales'
import { copyText } from '@/lib/copy-text'

/**
 * 📅 매출 — 매출을 보는 화면은 **여기 하나**다 (2026-12-23 대표 *"매출 분석이랑 운영 요약도 합쳐줘. 더 개선해줘"*).
 *   매장이 하나면 이 매장만, 둘 이상이거나 맡은 매장이 있으면 위에 [이 매장 | 모든 매장] 이 선다. 달은 둘이 함께 쓴다.
 *   모르는 값은 `—`, 조회 실패는 실패라고 말한다(0 으로 위장하지 않는다).
 */
const won = (n: number) => formatPrice(Math.abs(n))

/** 견줌 한 문장 — 지난달 기록이 없으면 말하지 않는다. */
export function compareLine(revenue: number, prev: SalesMonth['prev']): string {
  if (prev.orders <= 0) return ''
  const diff = revenue - prev.revenue
  const than = prev.partial ? '지난달 이맘때' : '그 전달'
  if (diff === 0) return `${than}와 같아요`
  return `${than}보다 ${won(diff)} ${diff > 0 ? '많아요' : '적어요'}`
}

export default function SalesReport({ onNew, onStores }: { onNew: () => void; onStores: () => void }) {
  const today = kstToday()
  const thisMonth = today.slice(0, 7)
  const [nav, setNav] = useState<{ month: string; dir: -1 | 0 | 1 }>({ month: thisMonth, dir: 0 })
  const [scope, setScope] = useState<'store' | 'all'>('store')
  const { month } = nav
  const q = useQuery<SalesMonth>({
    queryKey: ['seller', 'analytics', 'month', month], staleTime: 60_000, placeholderData: keepPreviousData,
    queryFn: async () => { const r = await api.get('/api/seller/analytics/month', { params: { month } }); if (!r.data?.success) throw new Error(r.data?.error); return r.data.data as SalesMonth },
  })
  const storesQ = useQuery<StoreRow[]>({
    queryKey: ['seller', 'operating-summary', month], staleTime: 60_000, placeholderData: keepPreviousData, retry: false,
    queryFn: async () => { const r = await api.get('/api/seller/operating-summary', { params: { month } }); if (!r.data?.success) throw new Error(r.data?.error); return (r.data.data || []) as StoreRow[] },
  })
  const whoQ = useWhoSold(month)
  const payoutOn = useAgencyPayoutOn()
  const stores = useMemo(() => storesQ.data ?? [], [storesQ.data])
  const storeDays = useMemo(() => stores.map((s) => ({ date: String(s.seller_id), revenue: safeNum(s.revenue_month), orders: 0 })), [stores]) // 매장 막대가 자라는 만큼 합이 올라간다
  const many = stores.length > 1 || stores.some((s) => s.source === 'grant')
  const all = many && scope === 'all'
  const go = (ym: string) => setNav({ month: ym, dir: ym > month ? 1 : -1 })

  if (q.isError && !q.data) return <ListLoadError className="px-5 py-20" onRetry={() => { void q.refetch() }} />
  const d = q.data
  // 위에 서는 탭(매장 둘 이상)과 가운데 끼는 '누가 팔았나' 를 알기 전에는 그리지 않는다 — 늦게 끼면 읽던 줄이 밀린다.
  if (!d || storesQ.isPending || (whoQ.isPending && !whoQ.isError)) return <SalesLoading />
  const fresh = d.customers.total === 0
  const sum = (k: 'revenue_month' | 'orders_month') => stores.reduce((s, r) => s + safeNum(r[k]), 0)
  const firstMonth = all ? stores.map((s) => s.first_month).filter((x): x is string => !!x).sort()[0] ?? null : d.first_month
  const revenue = d.days.reduce((s, x) => s + x.revenue, 0)
  const orders = d.days.reduce((s, x) => s + x.orders, 0)
  const line = [orders > 0 ? `${formatNumber(orders)}건 팔렸어요` : '', compareLine(revenue, d.prev)].filter(Boolean).join('. ')

  return (
    <div className="px-5 pb-16 pt-4" data-testid="sales-report">
      {many && (
        <SegmentedTabs<'store' | 'all'> className="mb-5" ariaLabel="볼 매장" value={scope} onChange={setScope}
          items={[{ id: 'store', label: '이 매장' }, { id: 'all', label: '모든 매장' }]} />
      )}
      {all ? (
        <>
          <MonthStepper month={month} thisMonth={thisMonth} firstMonth={firstMonth} onMonth={go} />
          <p className="text-[34px] font-bold leading-tight tracking-[-0.03em] tabular-nums text-ink"><RunningTotal key={month} days={storeDays} /></p>
          <p className="mt-1 text-[15px] text-ink-soft">매장 {formatNumber(stores.length)}곳에서 {formatNumber(sum('orders_month'))}건 팔렸어요</p>
          <StoresSales rows={stores} onStores={onStores} />
        </>
      ) : fresh ? (
        <FirstSale today={today} hasVoucher={d.active_products > 0} onNew={onNew} />
      ) : (
        <>
          <MonthStepper month={month} thisMonth={thisMonth} firstMonth={firstMonth} onMonth={go} />
          <p className="text-[34px] font-bold leading-tight tracking-[-0.03em] tabular-nums text-ink" data-testid="sales-total"><RunningTotal key={d.month} days={d.days} /></p>
          <p className="mb-5 mt-1 min-h-[24px] text-[15px] text-ink-soft">{line}</p>
          <SalesCalendar month={d.month} days={d.days} today={today} dir={nav.dir} />
          <WhatSold rows={d.products} />
          <WhoSold data={whoQ.data} isError={whoQ.isError} payoutOn={payoutOn} />
          <Guests c={d.customers} />
          <QuietHours onNew={onNew} />
        </>
      )}
    </div>
  )
}

/** 첫 판매 전 — 숫자 0 을 늘어놓지 않는다. 무엇이 채워질지 빈 달력으로 보여 주고 할 일 하나를 준다. */
function FirstSale({ today, hasVoucher, onNew }: { today: string; hasVoucher: boolean; onNew: () => void }) {
  const month = today.slice(0, 7)
  async function copy() {
    const id = localStorage.getItem('seller_id')
    try { await copyText(`${window.location.origin}/s/${id}`); toast.success('가게 링크를 복사했어요') } catch { toast.error('복사하지 못했어요') }
  }
  return (
    <div data-testid="my-analytics-empty">
      <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">첫 판매를 기다리고 있어요</h2>
      <p className="mt-2 text-[15px] leading-[1.55] text-ink-soft">{hasVoucher ? '이용권은 올라가 있어요. 가게 링크를 단골손님에게 먼저 보내 보세요.' : '이용권을 올리면 손님이 살 수 있어요.'}</p>
      <button type="button" onClick={hasVoucher ? () => { void copy() } : onNew} className="mt-5 ur-btn ur-btn-md ur-btn-primary">{hasVoucher ? '가게 링크 복사' : '이용권 등록하기'}</button>
      <p className="mb-3 mt-12 flex items-center gap-2 text-[13px] text-ink-soft"><span className="h-3 w-3 rounded-full bg-brand" aria-hidden="true" />팔린 날은 파랗게 차고, 그 아래 금액이 적혀요</p>
      <SalesCalendar month={month} days={[]} today={today} />
    </div>
  )
}

function SalesLoading() {
  return (
    <div className="px-5 pt-4" aria-hidden="true" data-testid="sales-loading">
      <div className="h-11 w-16 animate-pulse rounded-lg bg-wash" />
      <div className="mt-2 h-10 w-40 animate-pulse rounded-lg bg-wash" />
      <div className="mt-12 h-[300px] animate-pulse rounded-2xl bg-wash" />
    </div>
  )
}
