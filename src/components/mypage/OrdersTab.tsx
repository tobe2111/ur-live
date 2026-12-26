import { ListEmpty } from '@/components/ui/list-empty'
import { useMemo, useRef, useState } from 'react'
import { BoxIcon, TruckIcon, MessageIcon, TicketStubIcon, PeopleIcon } from '@/components/icons/urdeal-icons'
import { Link } from 'react-router-dom'
import { ChevronRight, Search } from 'lucide-react'
import { useTranslation } from '@/lib/i18n-lite'
import type { TFunction } from '@/lib/i18n-lite'
import { safeDate } from '@/utils/safe-date'
import type { Order, OrderItem } from '@/types/order'
import { orderItemLineTotal } from '@/types/order'
import { formatNumber } from '@/utils/format'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { getOrderKind, type OrderKind } from '@/shared/order-type'
import { canCancelOrderNow } from '@/shared/order-cancel-window'
import { PASS_LABEL, passStateOf } from '@/shared/order-pass'
import { canConfirmPurchase, isPurchaseConfirmed } from '@/shared/purchase-confirm'
import { SHOPPING_TAB_HIDDEN } from '@/shared/feature-flags'
import { Select } from '@/components/ui/select'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다
// 🎬 2026-11-03 19차 ⑤ — 종류 탭을 바꾸면 목록이 고른 탭 쪽에서 밀려 들어온다(오른쪽 탭 → 오른쪽에서, 왼쪽 탭 → 왼쪽에서).
injectMotionCss('ur-m-ordertabs', `@keyframes ur-ot-r { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; } }@keyframes ur-ot-l { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: none; } }.ur-ot-r { animation: ur-ot-r .26s cubic-bezier(.2,1,.3,1) backwards; }.ur-ot-l { animation: ur-ot-l .26s cubic-bezier(.2,1,.3,1) backwards; }@media (prefers-reduced-motion: reduce){.ur-ot-r,.ur-ot-l{animation:none!important}}`)

interface OrdersTabProps {
  orders: Order[]
  onCancelOrder: (orderId: number | string, orderNumber: string) => void
  onSelectOrder: (order: Order) => void
  onConfirmOrder?: (orderId: number | string, orderNumber: string) => void
  // 🏁 2026-06-12 (전수조사 🔴 G6): 배송완료 주문 반품 신청 입구 + 진행 상태 표시.
  onRequestReturn?: (orderId: number | string, orderNumber: string, mode?: 'after' | 'cancel') => void
  returnsByOrder?: Record<string, string>   // order_id → 반품 status (rejected/cancelled 제외)
  /** 🧭 2026-10-19 — 상태 필터(결제완료·취소·환불…)는 종류 탭과 **같은 줄** 오른쪽에 선다.
   *  종전엔 상태 칩 줄과 종류 탭 줄이 위아래로 둘이라 "어느 줄이 무엇을 거르는지" 를 읽어야 했다. */
  statusOptions?: { key: string; label: string }[]
  statusValue?: string
  onStatusChange?: (key: string) => void
}

// ─── 택배사별 외부 추적 URL (OrderDetailModal 에서 import) ──────────────────────

export function getTrackingUrl(courier?: string, trackingNumber?: string): string {
  if (!courier || !trackingNumber) return ''
  const n = encodeURIComponent(trackingNumber)
  const urls: Record<string, string> = {
    'CJ대한통운':    `https://www.cjlogistics.com/ko/tool/parcel/tracking?gnbInvNo=${n}`,
    '우체국택배':     `https://service.epost.go.kr/trace.RetrieveDomRigiTraceList.comm?sid1=${n}`,
    '한진택배':      `https://www.hanjin.com/kor/CMS/DeliveryMgr/WaybillResult.do?mCode=MN038&schLang=KR&wblnumText2=${n}`,
    '로젠택배':      `https://www.ilogen.com/web/personal/trace/${n}`,
    '롯데택배':      `https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo=${n}`,
    'GS택배':       `https://www.cvsnet.co.kr/invoice/tracking.do?invoice_no=${n}`,
    '쿠팡로켓배송':   `https://www.coupang.com/my/orders/lookup?q=${n}`,
    '홈픽':         `https://www.homepick.com/parcel-tracking?trackingNo=${n}`,
  }
  return urls[courier] ?? `https://tracker.delivery/#/${courier}/${n}`
}

// ─── 종류 탭 / 상태 라벨 헬퍼 ──────────────────────────────────────────────────

type KindFilter = 'all' | OrderKind

/**
 * 🛡️ 2026-06-18: 상태를 큰 컬러 배지 → 은은한 컬러 텍스트(무신사 스타일). 종류별 라벨 분기.
 *
 * 🚦 2026-09-29: 그 "은은한 컬러" 가 **색이 아니었다.** rose·emerald·amber·blue 는
 *   `tailwind.config.js` 의 MONO 중화를 거쳐 전부 같은 잉크로 렌더된다(실측: 600 단계가 넷 다 `#4F545A`(2026-09-30 온도 정정 전 `#55534F`)).
 *   즉 `취소/환불` · `구매완료` · `배송중` · `상품준비중` 이 **픽셀 단위로 같은 회색**이었고,
 *   에러가 없어 아무도 신고하지 않았다. 의미 색은 중화를 통과하는 `tone-*` 뿐이다.
 */
function getStatusInfo(order: Order, kind: OrderKind, t: TFunction, confirmed = false): { label: string; cls: string } {
  const s = (order.status || '').toLowerCase()
  if (s === 'cancelled' || s === 'refunded') {
    return { label: t('ordersTab.statusCancelled', { defaultValue: '취소/환불' }), cls: 'text-tone-bad' }
  }
  if (kind !== 'product') {
    // 교환권·이용권: 배송 단계가 없다 — 남았나·썼나·기간이 지났나(`shared/order-pass.ts`).
    const p = passStateOf(order)
    return { label: t(`ordersTab.pass.${p}`, { defaultValue: PASS_LABEL[p] }), cls: p === 'cancelled' ? 'text-tone-bad' : p === 'usable' || p === 'stay' ? 'text-tone-ok' : 'text-gray-500 dark:text-gray-400' }
  }
  switch (s) {
    case 'shipping':
      return { label: t('ordersTab.statusShipping', { defaultValue: '배송중' }), cls: 'text-tone-info' }
    case 'delivered':
    case 'done':
      // 📦 2026-12-14 배송완료 ≠ 구매확정 — 확정된 주문만 '구매확정' 이라 쓴다(shared/purchase-confirm.ts).
      return confirmed
        ? { label: t('ordersTab.statusPurchaseConfirmed', { defaultValue: '구매확정' }), cls: 'text-tone-ok' }
        : { label: t('ordersTab.statusDelivered', { defaultValue: '배송완료' }), cls: 'text-tone-ok' }
    case 'preparing':
      return { label: t('ordersTab.statusPreparing', { defaultValue: '상품준비중' }), cls: 'text-tone-warn' }
    default:
      return { label: t('ordersTab.statusPaid', { defaultValue: '결제완료' }), cls: 'text-gray-600 dark:text-gray-300' }
  }
}

// 🛡️ 2026-06-18: YY.MM.DD(요일) 무신사 스타일 날짜 그룹 라벨.
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
function dateGroupLabel(iso?: string): { key: string; label: string } {
  const d = safeDate(iso)
  if (!d) return { key: 'unknown', label: '-' }
  const yy = String(d.getFullYear()).slice(2)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return { key: `${yy}.${mm}.${dd}`, label: `${yy}.${mm}.${dd}(${WEEKDAYS[d.getDay()]})` }
}

function optionText(item: OrderItem): string {
  if (item.option_value) return String(item.option_value)
  const o = (item as { options?: Record<string, unknown> }).options
  if (o && typeof o === 'object') {
    const vals = Object.values(o).filter(v => v != null && v !== '')
    if (vals.length) return vals.join(' / ')
  }
  return ''
}

// ─── 상품 썸네일 ───────────────────────────────────────────────────────────────

function ItemThumb({ item }: { item: OrderItem }) {
  const src = item.product_thumbnail || item.image_url
  if (!src) {
    return (
      <div className="w-16 h-16 shrink-0 rounded-lg bg-gray-100 dark:bg-[#1D1F29] flex items-center justify-center">
        <BoxIcon className="w-6 h-6 text-gray-300 dark:text-gray-600" aria-hidden="true" />
      </div>
    )
  }
  return (
    <img
      src={cfImage(src, { width: 128, height: 128, fit: 'cover' })}
      alt=""
      width={64}
      height={64}
      loading="lazy"
      className="w-16 h-16 shrink-0 rounded-lg object-cover bg-gray-100 dark:bg-[#1D1F29]"
      onError={(e) => cfImageOnError(e.currentTarget, src)}
    />
  )
}

// ─── OrdersTab 메인 ───────────────────────────────────────────────────────────

export function OrdersTab({ orders, onCancelOrder, onSelectOrder, onConfirmOrder, onRequestReturn, returnsByOrder, statusOptions, statusValue = 'all', onStatusChange }: OrdersTabProps) {
  const { t } = useTranslation()
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [slideDir, setSlideDir] = useState<0 | 1 | -1>(0) // 🎬 19차 ⑤ — 탭 순서로 정한 방향(처음엔 0 = 안 움직임)
  // 🎬 21차 ⑤ — 목록을 옆으로 밀면 옆 탭으로 넘어간다(손가락을 살짝 따라오다가, 충분히 밀면 넘어감). 세로 스크롤과 갈리게 가로가 확실할 때만.
  const swipe = useRef<{ x: number; y: number; dx: number; on: boolean } | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [search, setSearch] = useState('')

  function handleSellerContact(order: Order) {
    const kakao = order.seller_kakao_chat_url as string | undefined
    const phone = order.seller_phone as string | undefined
    if (kakao) {
      window.open(kakao, '_blank', 'noopener,noreferrer')
    } else if (phone) {
      // 번호를 잠깐 띄웠다 사라지게 하지 않고 바로 건다.
      window.location.href = `tel:${phone.replace(/[^0-9+]/g, '')}`
    }
  }

  // 종류 1회 산출 + 카운트
  const annotated = useMemo(
    () => orders.map(o => ({ order: o, kind: getOrderKind(o as { items?: OrderItem[] }) })),
    [orders]
  )
  const counts = useMemo(() => {
    const c: Record<KindFilter, number> = { all: annotated.length, product: 0, voucher: 0, groupbuy: 0 }
    for (const { kind } of annotated) c[kind]++
    return c
  }, [annotated])

  const KIND_TABS: { key: KindFilter; label: string }[] = [
    { key: 'all',      label: t('ordersTab.kindAll', { defaultValue: '전체' }) },
    /* 🛍️ 2026-10-18 — 쇼핑 탭이 숨겨진 동안 '상품' 칸은 늘 0건이라 감춘다. 단 **이 사람에게 상품 주문이
       있으면 남긴다** — 예전에 산 배송 상품을 걸러 볼 길을 지우면 안 된다(전체에는 어차피 보인다). */
    ...(SHOPPING_TAB_HIDDEN && counts.product === 0 ? [] : [{ key: 'product' as const, label: t('ordersTab.kindProduct', { defaultValue: '상품' }) }]),
    { key: 'voucher',  label: t('ordersTab.kindVoucher', { defaultValue: '교환권' }) },
    /* 🏷️ 2026-09-02 (대표 "주문내역에 이용권이 떠야하잖아"): 이 칸은 **voucher 카테고리 상품**
       (식사·미용·숙박·기타 매장 이용권)이다 — 2026-06-27 명칭 SSOT 가 "공구권 → 이용권" 으로 정한
       바로 그 종류인데 라벨만 옛 이름으로 남아 있었다. 내부 키(groupbuy)는 코드 식별자라 불변. */
    { key: 'groupbuy', label: t('ordersTab.kindGroupbuy', { defaultValue: '이용권' }) },
  ]

  // 검색 + 종류 필터
  const q = search.trim().toLowerCase()
  const filtered = useMemo(() => annotated.filter(({ order, kind }) => {
    if (kindFilter !== 'all' && kind !== kindFilter) return false
    if (q) {
      const hay = [
        order.order_number,
        order.seller_name,
        ...(Array.isArray(order.items) ? order.items.map(i => i.product_name) : []),
      ].filter(Boolean).join(' ').toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  }), [annotated, kindFilter, q])

  // 날짜 그룹핑 (orders 는 created_at DESC 로 옴 → 순서 유지)
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; rows: typeof filtered }>()
    for (const row of filtered) {
      const { key, label } = dateGroupLabel(row.order.created_at)
      if (!map.has(key)) map.set(key, { label, rows: [] })
      map.get(key)!.rows.push(row)
    }
    return Array.from(map.values())
  }, [filtered])

  // 산 것이 하나도 없으면 찾을 것도 거를 것도 없다 — 검색칸과 탭을 그리지 않는다.
  if (orders.length === 0 && statusValue === 'all') return <EmptyState kindFilter="all" searching={false} t={t} />
  return (
    <div className="space-y-3">
      {/* 검색 — 무신사 스타일 상단 검색바 */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-gray-500" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('ordersTab.searchPlaceholder', { defaultValue: '상품명 / 브랜드명으로 검색하세요.' })}
          aria-label={t('ordersTab.searchAria', { defaultValue: '주문 검색' })}
          className="w-full h-11 pl-10 pr-4 rounded-xl bg-gray-50 dark:bg-[#1D1F29] border border-line text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-gray-900/10 dark:focus:ring-white/10"
        />
      </div>

      {/* 종류 탭 — 텍스트+밑줄 · 오른쪽 끝에 상태 고르기(한 줄) */}
      <div className="flex items-end gap-3 border-b border-rule -mx-4 px-4">
      <div className="flex-1 min-w-0 flex gap-5 overflow-x-auto scrollbar-hide">
        {KIND_TABS.map(tab => {
          const active = kindFilter === tab.key
          return (
            <button
              key={tab.key}
              onClick={() => {
                if (tab.key === kindFilter) return
                const from = KIND_TABS.findIndex((k) => k.key === kindFilter)
                const to = KIND_TABS.findIndex((k) => k.key === tab.key)
                setSlideDir(to > from ? 1 : -1)
                setKindFilter(tab.key)
              }}
              className={`relative whitespace-nowrap pb-2 text-[15px] transition-colors ${
                active
                  ? 'font-bold text-gray-900 dark:text-white'
                  : 'font-medium text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300'
              }`}
            >
              {tab.label}
              {counts[tab.key] > 0 && (
                <span className={`ml-1 text-[12px] ${active ? 'text-gray-900 dark:text-white' : 'text-gray-300 dark:text-gray-600'}`}>
                  {counts[tab.key]}
                </span>
              )}
              {active && <span className="absolute left-0 -bottom-px h-0.5 w-full bg-gray-900 dark:bg-white rounded-full" />}
            </button>
          )
        })}
      </div>
      {statusOptions && statusOptions.length > 1 && onStatusChange && (orders.length > 0 || statusValue !== 'all') && (
        <label className="relative shrink-0 mb-2">
          <span className="sr-only">{t('ordersTab.statusFilter', { defaultValue: '주문 상태' })}</span>
          <Select
            value={statusValue}
            onChange={(e) => onStatusChange(e.target.value)}
            className={`h-8 pl-3 pr-7 rounded-full appearance-none text-[13px] font-medium focus:outline-none ${
              statusValue !== 'all' ? 'bg-brand text-white' : 'bg-wash text-gray-900 dark:text-white'
            }`}
          >
            {statusOptions.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
          </Select>
        </label>
      )}
      </div>

      {/* 목록 — 탭이 바뀔 때마다 새로 그려 방향대로 밀려 들어온다(19차 ⑤) */}
      <div
        key={kindFilter}
        ref={listRef}
        className={slideDir > 0 ? 'ur-ot-r' : slideDir < 0 ? 'ur-ot-l' : undefined}
        onTouchStart={(e) => { const p = e.touches[0]; swipe.current = { x: p.clientX, y: p.clientY, dx: 0, on: false } }}
        onTouchMove={(e) => {
          const st = swipe.current; const p = e.touches[0]; if (!st || !p) return
          const dx = p.clientX - st.x, dy = p.clientY - st.y
          if (!st.on && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) st.on = true
          if (!st.on) return
          st.dx = dx
          if (listRef.current) listRef.current.style.transform = `translateX(${Math.round(dx * 0.35)}px)`
        }}
        onTouchEnd={() => {
          const st = swipe.current; swipe.current = null
          const el = listRef.current
          if (el) { el.style.transition = 'transform .2s'; el.style.transform = ''; window.setTimeout(() => { el.style.transition = '' }, 220) }
          if (!st?.on || Math.abs(st.dx) < 60) return
          const i = KIND_TABS.findIndex((k) => k.key === kindFilter)
          const next = KIND_TABS[i + (st.dx < 0 ? 1 : -1)]
          if (!next) return
          setSlideDir(st.dx < 0 ? 1 : -1)
          setKindFilter(next.key)
        }}
      >
      {filtered.length === 0 ? (
        <EmptyState kindFilter={kindFilter} searching={!!q} t={t} />
      ) : (
        <div className="space-y-5">
          {groups.map(group => (
            <section key={group.label}>
              {/* 날짜 그룹 헤더 — 🎬 20차 ② 내리면 위(화면 머리 52px · PC 네비 56px 아래)에 붙어 따라오고,
                  다음 날짜 묶음이 올라오면 그 머리를 밀어 올린다(묶음마다 section 이라 sticky 가 묶음 안에서만 붙는다). */}
              <h2 className="sticky top-[52px] md:top-[108px] z-30 bg-warm text-[15px] font-bold text-gray-900 dark:text-white py-2 px-1">
                {group.label}
              </h2>
              <div className="space-y-3">
                {group.rows.map(({ order, kind }) => (
                  // 🎬 2026-11-03 14차 ⑦ — 지울 때 이 줄을 찾아 접는 표지(MyOrdersPage → `rowLeave`).
                  <div key={order.id} data-order-row={order.id}>
                  <OrderCard
                    order={order}
                    kind={kind}
                    onSelectOrder={onSelectOrder}
                    onCancelOrder={onCancelOrder}
                    onConfirmOrder={onConfirmOrder}
                    onRequestReturn={onRequestReturn}
                    returnStatus={returnsByOrder?.[String(order.id)]}
                    onSellerContact={handleSellerContact}
                    t={t}
                  />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      </div>
    </div>
  )
}

// ─── 주문 카드 ─────────────────────────────────────────────────────────────────

function OrderCard({
  order, kind, onSelectOrder, onCancelOrder, onConfirmOrder, onRequestReturn, returnStatus, onSellerContact, t,
}: {
  order: Order
  kind: OrderKind
  onSelectOrder: (o: Order) => void
  onCancelOrder: (id: number | string, n: string) => void
  onConfirmOrder?: (id: number | string, n: string) => void
  onRequestReturn?: (id: number | string, n: string, mode?: 'after' | 'cancel') => void
  returnStatus?: string
  onSellerContact: (o: Order) => void
  t: TFunction
}) {
  const confirmed = isPurchaseConfirmed(order as { settlement_status?: string | null })
  const status = getStatusInfo(order, kind, t, confirmed)
  const pass = kind === 'product' ? null : passStateOf(order)
  const s = (order.status || '').toLowerCase()
  // 숙소는 예약 화면에서만 취소된다(서버 STAY_CANCEL) · 다 쓴 이용권은 취소할 것이 없다 — 눌러도 안 되는 버튼을 두지 않는다.
  const canCancel = canCancelOrderNow(order, kind === 'product') && (pass === null || pass === 'usable')
  // 📦 2026-12-14 배송완료(추적이 잡은 것)에서도 확정 버튼이 남는다 — 종전엔 배송중에만 떠서 추적이 먼저 잡으면 확정할 길이 없었다.
  const canConfirm = kind === 'product' && canConfirmPurchase(order as { status?: string; settlement_status?: string | null }) && !returnStatus && !!onConfirmOrder
  const canReturn  = kind === 'product' && ['delivered', 'done'].includes(s) && !confirmed && !!onRequestReturn && !returnStatus
  // 📦 2026-12-14 상품 준비중(판매자가 포장을 시작했을 수 있다)은 바로 취소가 아니라 **취소 요청** — 판매자 승인 = 전액 환불.
  const canCancelRequest = kind === 'product' && s === 'preparing' && !!onRequestReturn && !returnStatus
  const orderNum = order.order_number ?? String(order.id)
  const items = Array.isArray(order.items) ? order.items : []
  const hasTracking = kind === 'product' && !!order.courier && !!order.tracking_number

  const openDetail = () => onSelectOrder(order)

  return (
    <article className="bg-surface rounded-2xl border border-gray-100 dark:border-[#2C2F35] overflow-hidden">
      {/* 클릭 영역: 상태 + 판매처 + 상품 → 상세 */}
      <div
        role="button"
        tabIndex={0}
        onClick={openDetail}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail() } }}
        className="w-full text-left px-4 pt-4 cursor-pointer"
      >
        <div className="flex items-center justify-between mb-2">
          <span className={`text-[12px] font-medium ${status.cls}`}>{status.label}</span>
          {/* 🏪 2026-08-12: 몰 주문이면 **그 가게 이름**이 판매처보다 앞선다 — 손님이 기억하는 건 가게다.
                본진 주문엔 `mall_name` 이 아예 없어(undefined) 종전 표시 그대로. */}
          {order.mall_name ? (
            <span className="text-[12px] font-medium text-gray-600 dark:text-gray-300 truncate max-w-[55%]">
              {order.mall_name}
            </span>
          ) : order.seller_name ? (
            <span className="text-[12px] font-medium text-gray-400 dark:text-gray-500 truncate max-w-[55%]">
              {order.seller_name}
            </span>
          ) : null}
        </div>

        <div className="space-y-3 pb-1">
          {items.slice(0, 3).map((item, idx) => {
            const opt = optionText(item)
            return (
              <div key={idx} className="flex gap-3">
                <ItemThumb item={item} />
                <div className="flex-1 min-w-0 py-1">
                  <p className="text-[15px] font-medium text-gray-900 dark:text-white line-clamp-2 leading-snug">
                    {item.product_name}
                  </p>
                  <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">
                    {opt && <span>{opt} · </span>}
                    {t('ordersTab.itemQty', { qty: item.quantity, defaultValue: `${item.quantity}개` })}
                  </p>
                  <p className="text-[15px] font-bold text-gray-900 dark:text-white mt-1">
                    {formatNumber(orderItemLineTotal(item))}
                    <span className="text-[12px] font-medium text-gray-500 dark:text-gray-400 ml-1">{t('ordersTab.won', { defaultValue: '원' })}</span>
                  </p>
                </div>
              </div>
            )
          })}
          {items.length > 3 && (
            <p className="text-[12px] text-gray-500 dark:text-gray-400 pl-[76px]">
              {t('ordersTab.moreItems', { count: items.length - 3, defaultValue: `외 ${items.length - 3}개` })}
            </p>
          )}
        </div>
      </div>

      {/* 배송 송장 (상품만) */}
      {hasTracking && (
        <div className="mx-4 mt-1 mb-3 flex items-center justify-between gap-2 px-3 py-2 bg-gray-50 dark:bg-[#1D1F29] rounded-xl">
          <div className="flex items-center gap-2 min-w-0">
            <TruckIcon className="h-3.5 w-3.5 text-blue-500 shrink-0" aria-hidden="true" />
            <span className="text-[12px] min-w-0 truncate">
              <span className="text-gray-500 dark:text-gray-400">{order.courier} · </span>
              <span className="font-medium text-gray-900 dark:text-white">{order.tracking_number}</span>
            </span>
          </div>
          <a
            href={getTrackingUrl(order.courier, order.tracking_number)}
            target="_blank" rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 text-[12px] font-medium text-brand-text hover:underline transition-colors flex items-center gap-1"
          >
            {t('ordersTab.trackingLink', { defaultValue: '배송조회' })}
            <ChevronRight className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* 🎟️ 2026-09-02 정정 — **지갑이 둘로 갈렸는데 링크는 하나였다.**
          2026-08-31 대표 지시로 `/my-vouchers` 는 **이용권 전용**이 되고 교환권(문자로 오는
          기프티콘)은 `/my-gifticons` 로 갔는데, 여기서는 두 종류를 똑같이 `/my-vouchers` 로
          보내고 있었다 → **교환권을 산 사람이 자기 교환권이 없는 지갑에 도착**했다.
          문구도 종류에 맞춰 나눈다(교환권/이용권은 다른 물건이다). */}
      {(pass === 'usable' || pass === 'stay') && (
        <Link
          to={pass === 'stay' ? '/my-stays' : kind === 'voucher' ? '/my-gifticons' : '/my-vouchers'}
          onClick={(e) => e.stopPropagation()}
          className="mx-4 mt-1 mb-3 flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-[#1D1F29] rounded-xl"
        >
          <span className="text-[12px] text-gray-600 dark:text-gray-300 flex items-center gap-2 min-w-0">
            {kind === 'voucher'
              ? <TicketStubIcon className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
              : <PeopleIcon className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />}
            <span className="truncate">{pass === 'stay' ? t('ordersTab.openStay', { defaultValue: '숙소 예약 보기' }) : kind === 'voucher'
              ? t('ordersTab.useInMyGifticons', { defaultValue: "'내 교환권'에서 사용하세요" })
              : t('ordersTab.useInMyVouchers', { defaultValue: "'내 이용권'에서 사용하세요" })}</span>
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-gray-400 dark:text-gray-500 shrink-0" />
        </Link>
      )}

      {/* 푸터: 결제금액 + 액션 */}
      <div className="px-4 pb-4 pt-3 flex items-center justify-between border-t border-gray-100 dark:border-[#2C2F35]">
        <div>
          <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-1">{t('ordersTab.paymentAmount', { defaultValue: '결제금액' })}</p>
          <p className="text-[16px] font-bold text-gray-900 dark:text-white">
            {formatNumber(order.total_amount ?? order.amount ?? 0)}
            <span className="text-[13px] font-medium text-gray-600 dark:text-gray-300 ml-1">{t('ordersTab.won', { defaultValue: '원' })}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {(order.seller_kakao_chat_url || order.seller_phone) && <button
            onClick={() => onSellerContact(order)}
            className="flex items-center gap-1 px-2 py-2 text-[12px] font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-[#11141C] border border-line rounded-full hover:bg-gray-50 dark:hover:bg-[#1D1F29] transition-colors"
            aria-label={t('ordersTab.inquiry', { defaultValue: '매장 문의' })}
          >
            <MessageIcon className="h-3 w-3" aria-hidden="true" />
            {t('ordersTab.inquiry', { defaultValue: '문의' })}
          </button>}
          {returnStatus && (
            /* 🚦 진행 *상태* 다(누르는 것이 아니다) — 중화되지 않는 tone 으로. */
            <span className="px-2 py-2 text-[12px] font-medium text-tone-warn bg-tone-warn-bg rounded-full">
              {returnStatus === 'exchange'
                ? t('ordersTab.exchangeInProgress', { defaultValue: '교환 진행중' })
                : returnStatus === 'cancel'
                  ? t('ordersTab.cancelRequested', { defaultValue: '취소 요청중' })
                  : t('ordersTab.returnInProgress', { defaultValue: '반품 진행중' })}
            </span>
          )}
          {canReturn && (
            <button
              onClick={() => onRequestReturn!(order.id, orderNum)}
              className="px-2 py-2 text-[12px] font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-[#11141C] border border-line rounded-full hover:bg-gray-50 dark:hover:bg-[#1D1F29] transition-colors"
            >
              {t('ordersTab.requestReturnExchange', { defaultValue: '반품·교환' })}
            </button>
          )}
          {canCancelRequest && (
            <button
              onClick={() => onRequestReturn!(order.id, orderNum, 'cancel')}
              className="px-2 py-2 text-[12px] font-medium text-red-600 bg-white dark:bg-warm border border-red-100 dark:border-red-900/40 rounded-full hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              {t('ordersTab.cancelRequest', { defaultValue: '취소 요청' })}
            </button>
          )}
          {canCancel && (
            <button
              onClick={() => onCancelOrder(order.id, orderNum)}
              className="px-2 py-2 text-[12px] font-medium text-red-600 bg-white dark:bg-warm border border-red-100 dark:border-red-900/40 rounded-full hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              {t('ordersTab.cancelOrder', { defaultValue: '취소' })}
            </button>
          )}
          {canConfirm && onConfirmOrder && (
            <button
              onClick={() => onConfirmOrder(order.id, orderNum)}
              /* 🔵 이 줄의 **긍정 행동**이다. emerald 는 중화돼 회색이라, 파괴적 행동(취소=빨강)만
                 눈에 띄고 정작 눌러야 할 버튼이 안 보였다 ⇒ 브랜드. */
              className="px-2 py-2 text-[12px] font-medium text-white bg-brand rounded-full hover:bg-brand-dark transition-colors"
            >
              {t('ordersTab.confirmOrder', { defaultValue: '구매확정' })}
            </button>
          )}
          <button
            onClick={openDetail}
            className="flex items-center text-[13px] font-medium text-gray-900 dark:text-white hover:text-gray-700 dark:hover:text-gray-200 transition-colors ml-1"
          >
            {t('ordersTab.detail', { defaultValue: '상세' })}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  )
}

// ─── 빈 상태 (필터별 문구) ─────────────────────────────────────────────────────

function EmptyState({ kindFilter, searching, t }: { kindFilter: KindFilter; searching: boolean; t: TFunction }) {
  let title: string
  let desc: string
  if (searching) {
    title = t('ordersTab.emptySearchTitle', { defaultValue: '검색 결과가 없어요' })
    desc = t('ordersTab.emptySearchDesc', { defaultValue: '다른 검색어로 다시 찾아보세요' })
  } else {
    switch (kindFilter) {
      case 'product':
        title = t('ordersTab.emptyProductTitle', { defaultValue: '상품 주문이 없어요' }); break
      case 'voucher':
        title = t('ordersTab.emptyVoucherTitle', { defaultValue: '교환권 구매 내역이 없어요' }); break
      case 'groupbuy':
        title = t('ordersTab.emptyGroupbuyTitle', { defaultValue: '이용권 구매 내역이 없어요' }); break
      default:
        title = t('ordersTab.emptyTitle', { defaultValue: '주문 내역이 없어요' })
    }
    desc = t('ordersTab.emptyDesc', { defaultValue: '마음에 드는 상품을 둘러보세요' })
  }
  return (
    <ListEmpty mood={searching ? 'notFound' : 'empty'} title={title} desc={desc} cta={searching ? undefined : { label: t('ordersTab.goToLive', { defaultValue: '이용권 둘러보기' }), to: '/' }} />
  )
}
