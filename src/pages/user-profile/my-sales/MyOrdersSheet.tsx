import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import api from '@/lib/api'
import FullPage from '../seller-section/FullPage'
import SegmentedTabs from '@/components/ui/segmented-tabs'
import { formatNumber, formatPrice } from '@/utils/format'
import { orderStageOf, type OrderStage } from '@/shared/order-stage'
import { orderKindOf } from '@/shared/order-kind'
import { kstParts, todayKey, yesterdayKey } from '@/pages/seller-orders/MobileOrderList'
import { useOrderActions } from '@/pages/seller-orders/useOrderActions'
import type { Order } from '@/pages/seller-orders/types'
import { Card, PlateLoading } from './ui'
import NextStep from '@/pages/owner-kit/NextStep'

import { enterStoreSeat } from '@/utils/enter-store'
import { leaveAfterClose } from '../seller-section/sheet-history'
import { toast } from '@/hooks/useToast'
import type { OtherStoreSales } from '../seller-section/useNewSales'

const OrderDetailModal = lazy(() => import('@/pages/seller-orders/OrderDetailModal'))

/**
 * 🧾 마이 — **주문** (시안 M3). 2026-11-03 대표 확정 *"좋다 다 해줘"*.
 *
 * 종전엔 셀러 주문 화면(`SellerOrdersPage`)을 시트에 그대로 띄웠다 — 흰 바탕 위 테두리 카드라 "붕 떠 보였다".
 * 같은 것을 쓴다: 목록은 **같은 요청·같은 캐시 키**(`['seller','orders']`, limit 200), 단계는 SSOT `orderStageOf`,
 *   한 건에 하는 일(주문 확인·취소·환불·운송장)은 `useOrderActions`(셀러 화면과 한 벌), 상세는 같은 `OrderDetailModal`.
 * ⇒ 이 파일이 새로 하는 것은 **모양**뿐이다(탭 · 날짜별 흰 판).
 * 🔵 2026-12-26 — '판매 알림' 이 여기로 들어왔다: 아직 안 본 판매에 점이 붙고, 여는 것이 본 것이다. 다른 매장에 새 주문이 있으면 맨 위 한 줄이 그 매장으로 데려간다.
 * 🧹 2026-12-25 — 위 숫자 두 칸을 뺐다. '사용 대기' 는 바로 아래 탭 숫자와, '이번 달 주문' 은 매출 화면과 같은 값이었다.
 */
type Tab = 'waiting' | 'preparing' | 'unused' | 'done' | 'refunded' | 'all'
const DOW = ['일', '월', '화', '수', '목', '금', '토']

export default function MyOrdersSheet({ onClose, onVouchers, under, sales }: { sales: { mine: number; others: OtherStoreSales[]; seen: () => void }; onClose: () => void; /** 주문이 하나도 없을 때 갈 곳 */ onVouchers: () => void; under?: number }) {
  const q = useQuery<Order[]>({
    queryKey: ['seller', 'orders'],
    queryFn: async () => {
      const r = await api.get('/api/seller/orders', { params: { limit: 200 } })
      return r.data?.success ? ((r.data.data || r.data.orders || []) as Order[]) : []
    },
    staleTime: 2 * 60 * 1000,
    refetchOnMount: 'always',
  })
  const orders = useMemo(() => q.data ?? [], [q.data])
  const [selected, setSelected] = useState<Order | null>(null)
  const act = useOrderActions((n) => { if (selected?.order_number === n) setSelected(null) })
  const [picked, setPicked] = useState<Tab | null>(null)

  const stageOf = useMemo(() => new Map(orders.map((o) => [o.order_number, orderStageOf(o)] as const)), [orders])
  const st = (o: Order): OrderStage => stageOf.get(o.order_number) ?? 'other'
  const n = (x: OrderStage) => orders.filter((o) => st(o) === x).length
  const counts = { waiting: n('waiting'), preparing: n('preparing'), unused: n('unused'), done: n('done'), refunded: n('refunded') }
  const kinds = new Set(orders.map((o) => orderKindOf(o.order_kind)))
  const hasShipping = kinds.has('shipping')
  const hasVoucher = kinds.has('voucher') || orders.length === 0
  // 이번에 열면서 본 새 주문 수. 새 주문이 있으면 전체부터 보여 준다 — 단계로 가르면 이미 쓴 새 주문이 다른 탭에 숨는다.
  const [newCount, setNewCount] = useState(sales.mine)
  if (sales.mine > newCount) setNewCount(sales.mine)
  const auto: Tab = counts.waiting > 0 ? 'waiting' : newCount > 0 ? 'all' : hasVoucher && counts.unused > 0 ? 'unused' : 'all'
  const tab: Tab = picked ?? auto

  const groups = useMemo(() => {
    const rows = orders.filter((o) => tab === 'all' || st(o) === tab)
      .map((o) => ({ o, k: kstParts(o.created_at) }))
      .sort((a, b) => (b.k?.ms ?? 0) - (a.k?.ms ?? 0))
    const today = todayKey(), yesterday = yesterdayKey()
    const map = new Map<string, { label: string; rows: typeof rows }>()
    for (const r of rows) {
      const key = r.k?.key ?? '0000'
      const label = key === today ? '오늘' : key === yesterday ? '어제' : r.k ? `${r.k.month}월 ${r.k.day}일 (${DOW[r.k.dow]})` : '-'
      if (!map.has(key)) map.set(key, { label, rows: [] })
      map.get(key)!.rows.push(r)
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, tab, stageOf])

  // 🔵 새 주문 = 가장 늦게 들어온 N건(판매 알림은 주문마다 하나씩 온다). 본 뒤에도 이 화면을 닫을 때까지 점은 남는다.
  const fresh = useMemo(() => new Set(newCount === 0 ? [] : orders.filter((o) => o.status !== 'PENDING')
    .sort((a, b) => (kstParts(b.created_at)?.ms ?? 0) - (kstParts(a.created_at)?.ms ?? 0)).slice(0, newCount).map((o) => o.order_number)), [orders, newCount])
  const { seen } = sales
  const loaded = q.isSuccess
  useEffect(() => { if (loaded) seen() }, [loaded, seen])
  async function openOther(o: OtherStoreSales) {
    if (await enterStoreSeat(o.sellerId)) leaveAfterClose('/seller/orders')
    else toast.error(`${o.name}(으)로 옮기지 못했어요. 잠시 뒤 다시 눌러 주세요`)
  }

  const TABS: Array<{ id: Tab; label: string; n?: number; show: boolean }> = [
    { id: 'waiting', label: '처리 대기', n: counts.waiting, show: hasShipping || counts.waiting > 0 },
    { id: 'preparing', label: '준비 중', n: counts.preparing, show: hasShipping || counts.preparing > 0 },
    { id: 'unused', label: '사용 전', n: counts.unused, show: hasVoucher || counts.unused > 0 },
    { id: 'done', label: '완료', n: counts.done, show: true },
    { id: 'refunded', label: '취소·환불', n: counts.refunded, show: counts.refunded > 0 || tab === 'refunded' },
    { id: 'all', label: '전체', show: true },
  ]

  return (
    <FullPage title="주문" onClose={onClose} under={under}>
      <div className="pb-8" data-testid="my-orders-sheet">
        {sales.others.length > 0 && (
          <ul className="mx-5 divide-y divide-rule border-b border-rule">
            {sales.others.map((o) => (
              <li key={o.sellerId}>
                <button type="button" onClick={() => { void openOther(o) }} className="flex h-12 w-full items-center gap-2 text-left active:opacity-70">
                  <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-gray-900 dark:text-white">{o.name}</span>
                  <span className="shrink-0 text-[13px] font-medium tabular-nums text-brand-text">새 주문 {o.n}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {orders.length > 0 && <div className="mx-3 mt-3">
          <SegmentedTabs<Tab> value={tab} onChange={setPicked} ariaLabel="주문 상태"
            items={TABS.filter((x) => x.show).map((x) => ({ id: x.id, label: x.label, count: x.n != null && x.n > 0 ? x.n : undefined }))} />
        </div>}
        {act.error && <p className="mx-5 mt-3 text-[13px] text-tone-bad">{act.error}</p>}
        {q.isLoading ? <PlateLoading /> : groups.length === 0 ? (
          orders.length === 0
            ? <NextStep title="아직 주문이 없어요" desc="이용권이 팔리면 여기에 바로 보여요" action={{ label: '내 이용권 보기', onClick: onVouchers }} />
            : <NextStep title="여기에는 주문이 없어요" action={{ label: '전체 주문 보기', onClick: () => setPicked('all') }} />
        ) : groups.map(([key, g]) => (
          <section key={key}>
            <h3 className="px-5 pt-5 flex items-baseline justify-between text-[13px] font-medium text-gray-500 dark:text-gray-400">
              <span>{g.label}</span><span className="tabular-nums">{formatNumber(g.rows.length)}건</span>
            </h3>
            <Card className="mt-2 px-5 py-1">
              {g.rows.map(({ o, k }) => {
                const stage = st(o)
                const isVoucher = orderKindOf(o.order_kind) === 'voucher'
                const title = o.items && o.items.length > 0
                  ? o.items.map((it) => `${it.product_name}${it.quantity > 1 ? ` ×${it.quantity}` : ''}`).join(', ')
                  : (o.shipping_name || o.user_name || '-')
                const badge = stage === 'waiting' ? '처리 대기' : stage === 'preparing' ? '준비 중' : stage === 'unused' ? '사용 전'
                  : stage === 'refunded' ? '취소·환불' : stage === 'done' ? (isVoucher ? '사용 완료' : '완료') : ''
                const hot = stage === 'waiting' || stage === 'unused'
                return (
                  <div key={o.order_number} className="py-3 border-b border-rule last:border-b-0">
                    <button type="button" onClick={() => { setSelected(o); act.setTrackingForm({ courier: o.courier ?? '', tracking_number: o.tracking_number ?? '' }) }}
                      className="w-full flex items-center gap-3 text-left active:opacity-70">
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2">
                          <span className={`min-w-0 truncate text-[15px] font-medium ${stage === 'done' || stage === 'refunded' ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-white'}`}>{title}</span>
                          {fresh.has(o.order_number) && <span role="img" aria-label="새 주문" className="h-2 w-2 shrink-0 rounded-full bg-brand" />}
                        </span>
                        <span className="mt-1 block truncate text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">
                          {k ? `${k.hh}:${k.mm}` : '-'}&nbsp;&nbsp;{o.shipping_name || o.user_name || '-'}
                          {' · '}{formatPrice(o.total_amount)}
                        </span>
                      </span>
                      {badge && <span className={`shrink-0 rounded-md px-2 py-1 text-[12px] font-medium ${hot ? 'bg-brand-tint text-brand-text' : 'bg-wash text-gray-500 dark:text-gray-400'}`}>{badge}</span>}
                    </button>
                    {stage === 'waiting' && (
                      <button type="button" disabled={act.updating} onClick={() => act.handleStatusChange(o.order_number, 'PREPARING')}
                        className="mt-2 h-9 px-4 rounded-xl bg-brand text-white text-[13px] font-medium disabled:opacity-60">주문 확인</button>
                    )}
                  </div>
                )
              })}
            </Card>
          </section>
        ))}
      </div>
      {selected && (
        <Suspense fallback={null}>
          <OrderDetailModal
            order={selected} updating={act.updating}
            trackingForm={act.trackingForm} onTrackingFormChange={act.setTrackingForm}
            onClose={() => setSelected(null)}
            onStatusChange={act.handleStatusChange}
            onRefund={act.handleRefund}
            onTrackingSubmit={act.handleTrackingSubmit}
          />
        </Suspense>
      )}
    </FullPage>
  )
}
