import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { AlertIcon } from '@/components/icons/urdeal-icons'
import { ChevronRight } from 'lucide-react'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import MobileFooter from '@/components/MobileFooter'
import { OrdersTab } from '@/components/mypage/OrdersTab'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { getUserIdSync, isLoggedInSync, requireLogin } from '@/utils/auth'
import type { Order } from '@/types/order'
import { isVoucherCategory } from '@/shared/constants/voucher-categories'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useMyOrders } from '@/hooks/queries/useMyData'
import { useMyReturns } from '@/hooks/queries/useMyReturns'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/hooks/queries/queryKeys'
// 🛡️ 2026-05-27 (loading P1): 모달 ~10-15KB lazy — 사용자가 상세 클릭 시만 fetch.
const OrderDetailModal = lazy(() => import('./my-orders/OrderDetailModal'))
// 🏁 2026-06-12 (전수조사 🔴 G6): 반품 신청 입구 — 배송완료 주문에서 진입.
import { isReturnClosed } from '@/shared/return-request'
const ReturnRequestModal = lazy(() => import('./my-orders/ReturnRequestModal'))
import CancelOrderModal from './my-orders/CancelOrderModal'

// 🛡️ 2026-05-02: TD-018 분할 — Order/Cancel 모달을 ./my-orders/ 디렉토리로 추출.
//   미사용 import (Badge, X, Truck, ChevronRight, formatKST, formatNumber,
//   getTrackingUrl, OrderItem) 정리.

// 🛡️ 2026-06-18: 첫 페인트 스켈레톤 — 검색바 + 탭 + 카드 3개 형태 (스피너-온리 금지).
function OrdersSkeleton() {
  return (
    <div className="space-y-3 animate-pulse" aria-hidden="true">
      <div className="h-11 rounded-xl bg-gray-100 dark:bg-[#161616]" />
      <div className="flex gap-5 border-b border-gray-100 dark:border-[#2C2F35] pb-2">
        {[40, 32, 44, 32].map((w, i) => (
          <div key={i} className="h-4 rounded bg-gray-100 dark:bg-[#161616]" style={{ width: w }} />
        ))}
      </div>
      {/* 🩸 2026-10-01 — 카드 **셋 → 하나** (대표 *"저런 로딩이 발생되는 근본적인 원인을 모두 없애줘"*).
          하네스 실측(`--slow=1500 --shift --height=844`): 주문이 0건인 사람에게 셋을 그렸다가
          빈 상태로 바뀌면서 그 아래가 **−212px 위로 당겨졌다**(푸터가 눈에 띄게 올라온다).
          스켈레톤의 일은 *"목록이 온다"* 고 말하는 것이지 **몇 개가 올지 흉내 내는 것이 아니다** —
          개수는 알 수 없고, 틀린 개수는 그만큼의 밀림이 된다. 하나면 ⓐ 주문이 있는 사람(≥1건)의
          첫 장과 맞고 ⓑ 0건인 사람의 당겨짐이 1/3 로 준다. 양쪽 다 나아진다. */}
      <div className="space-y-3">
        {[0].map(i => (
          <div key={i} className="rounded-2xl border border-gray-100 dark:border-[#2C2F35] p-4">
            <div className="h-3 w-16 rounded bg-gray-100 dark:bg-[#161616] mb-3" />
            <div className="flex gap-3">
              <div className="w-16 h-16 rounded-lg bg-gray-100 dark:bg-[#161616] shrink-0" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-3.5 w-3/4 rounded bg-gray-100 dark:bg-[#161616]" />
                <div className="h-3 w-1/3 rounded bg-gray-100 dark:bg-[#161616]" />
                <div className="h-3.5 w-1/4 rounded bg-gray-100 dark:bg-[#161616]" />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-gray-100 dark:border-[#2C2F35] flex justify-between">
              <div className="h-5 w-20 rounded bg-gray-100 dark:bg-[#161616]" />
              <div className="h-5 w-24 rounded bg-gray-100 dark:bg-[#161616]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function MyOrdersPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // 🛡️ 2026-05-28 (사용자 요청 A): /my-orders 는 주문내역 전용. 장바구니는 /cart (CartPage) 하나로 일원화
  //   (이전엔 cart/orders 탭 — /cart 와 중복 + 디자인 불일치). 헤더는 쇼핑 페이지 표준 스타일.
  // 🛡️ 2026-06-01 Tier2: 수동 loadData → useMyOrders 재사용(RQ 중복요청 dedup → isLoadingRef 불필요).
  const { data: ordersRaw = [], isLoading: loading, isError, refetch } = useMyOrders()
  const allOrders = ordersRaw as unknown as Order[]
  // 🛡️ 2026-07-02: 상태 필터 — 마이페이지 주문 현황 바(?status=)와 배선. 칩 클릭으로도 전환.
  const [searchParams, setSearchParams] = useSearchParams()
  const statusFilter = searchParams.get('status') || 'all'
  /**
   * 🎟️ 2026-09-02 (대표 "주문내역 페이지 지금 잘못됐어 · 배송 형태는 아니고")
   *
   * 이 칩 줄은 쇼핑몰의 **배송 5단계**였다. 유어딜이 파는 것은 매장 이용권과 문자 교환권이라
   * 배송 단계가 아예 없어서, `배송준비/배송중/배송완료` 세 칩은 **누르면 언제나 0건**이었다
   * (쇼핑탭은 2026-07-10 부터 숨김). 대표 스크린샷의 그 줄이 정확히 그 상태다.
   *
   * ⇒ 배송 칩은 **배송 주문이 실제로 있을 때만** 보여준다. 없으면 [전체 · 결제완료 · 취소·환불]
   *   세 칩만 남는다 — 이용권/교환권 주문에 실제로 존재하는 상태들이다.
   * ⚠️ 지우지 않고 **조건부**로 둔 이유: 쇼핑을 다시 열면 그 화면이 그대로 필요하고,
   *   지금도 과거 배송 주문을 가진 사람에게는 그 필터가 유효하다(대표 화면에 실제로 2건 있다).
   */
  const hasShippingOrders = useMemo(
    () => allOrders.some(o => ['PREPARING', 'SHIPPING', 'DELIVERED'].includes((o.status || '').toUpperCase())),
    [allOrders],
  )
  const STATUS_FILTERS: { key: string; label: string; match: string[] | null }[] = [
    { key: 'all', label: t('myOrders.filterAll', { defaultValue: '전체' }), match: null },
    { key: 'paid', label: t('orderStatus.paid', { defaultValue: '결제완료' }), match: ['PAID', 'DONE'] },
    ...(hasShippingOrders ? [
      { key: 'preparing', label: t('orderStatus.preparing', { defaultValue: '배송준비' }), match: ['PREPARING'] },
      { key: 'shipping', label: t('orderStatus.shipping', { defaultValue: '배송중' }), match: ['SHIPPING'] },
      { key: 'delivered', label: t('orderStatus.delivered', { defaultValue: '배송완료' }), match: ['DELIVERED'] },
    ] : []),
    { key: 'cancelled', label: t('orderStatus.cancelledRefunded', { defaultValue: '취소·환불' }), match: ['CANCELLED', 'REFUNDED', 'FAILED'] },
  ]
  const activeFilter = STATUS_FILTERS.find(f => f.key === statusFilter) ?? STATUS_FILTERS[0]
  const orders = useMemo(
    () => activeFilter.match
      ? allOrders.filter(o => activeFilter.match!.includes((o.status || '').toUpperCase()))
      : allOrders,
    [allOrders, activeFilter],
  )
  // 🏁 2026-06-12 (전수조사 🔴 G6): 반품 진행 상태 표시 + 중복 신청 차단용 본인 반품 목록.
  const qc = useQueryClient()
  const { data: myReturns = [] } = useMyReturns()
  const returnsByOrder: Record<string, string> = {}
  for (const r of myReturns) {
    // 📦 2026-12-14 값 = 신청 종류(반품·교환·취소 요청). 끝난 것(환불·발송 끝난 교환)은 빼서 '진행중' 칩이 남지 않게.
    if (r.order_id != null && !isReturnClosed(r)) returnsByOrder[String(r.order_id)] = r.request_type || 'return'
  }
  const [returnModal, setReturnModal] = useState<{ orderId: number | string; orderNumber: string; mode?: 'after' | 'cancel' } | null>(null)
  const [processing, setProcessing] = useState(false)
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  useEscapeKey(() => { if (selectedOrder) setSelectedOrder(null) })
  const [cancelModal, setCancelModal] = useState<{
    isVoucher?: boolean
    isOpen: boolean
    orderId: number | string | null
    orderNumber: string
  }>({
    isOpen: false,
    orderId: null,
    orderNumber: ''
  })
  const [cancelReason, setCancelReason] = useState('')
  const [isPartialCancel, setIsPartialCancel] = useState(false)
  const [cancelAmount, setCancelAmount] = useState('')
  // 🛡️ 2026-06-01 Tier2: 에러는 useMyOrders 의 isError 로 대체(훅이 실패 시 캐시 fallback).
  const error = isError ? t('myOrders.errorOrders') : null

  // Check login status (통합 인증 사용)
  const userId = getUserIdSync()

  useEffect(() => { document.title = t('myOrders.docTitle') }, [t])

  // ✅ UX C5 FIX: 로그인 체크는 최초 마운트 시에만 (activeTab 변경 시 리다이렉트 루프 방지)
  useEffect(() => {
    if (!isLoggedInSync() || !userId) {
      requireLogin(navigate, t('myOrders.loginRequired'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // mutation(구매확정/취소) 후 목록 갱신용
  function loadData() { refetch() }

  async function handleConfirmOrder(orderId: number | string, orderNumber: string) {
    if (!(await confirmDialog({ message: t('myOrders.confirmPurchasePrompt', { orderNumber, defaultValue: `주문 ${orderNumber}을(를) 구매확정 하시겠습니까?\n구매확정 후에는 취소할 수 없습니다.` }), danger: true }))) return
    setProcessing(true)
    try {
      const response = await api.post(`/api/orders/${orderId}/confirm`)
      if (response.data.success) {
        toast.success(t('myOrders.confirmSuccess'))
        loadData()
      } else {
        toast.error(response.data.error || t('myOrders.confirmFail'))
      }
    } catch (error: unknown) {
      const error_ = error as { response?: { data?: { error?: string }; status?: number } }
      toast.error(error_.response?.data?.error || t('myOrders.confirmError'))
    } finally {
      setProcessing(false)
    }
  }

  /** 🎬 2026-11-03 14차 ⑦ — 지운 줄이 왼쪽으로 밀려 사라지고 아래 줄이 올라온다(새 목록을 받기 전에). 동작 줄이기면 안 한다. */
  async function collapseOrderRow(orderId: number | string) {
    const row = document.querySelector<HTMLElement>(`[data-order-row="${orderId}"]`)
    try { if (!row?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return } catch { return }
    const h = row.offsetHeight
    await row.animate([
      { opacity: 1, transform: 'none', height: `${h}px` },
      { opacity: 0, transform: 'translateX(-24px)', height: `${h}px`, offset: 0.5 },
      { opacity: 0, transform: 'translateX(-24px)', height: '0px', marginTop: '-12px' },
    ], { duration: 340, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' }).finished.catch(() => {})
  }

  // 🛡️ 2026-06-18: 구매 내역 삭제(숨김) — 실제 삭제 X, 내 목록에서만 숨김.
  async function handleHideOrder(orderId: number | string, orderNumber: string) {
    if (!(await confirmDialog({
      message: t('myOrders.hidePrompt', { orderNumber, defaultValue: '이 구매 내역을 삭제하시겠습니까?\n주문 자체는 취소되지 않으며, 목록에서만 보이지 않게 됩니다.' }),
      danger: true,
    }))) return
    setProcessing(true)
    try {
      const response = await api.post(`/api/orders/${orderId}/hide`)
      if (response.data?.success) {
        toast.success(t('myOrders.hideSuccess', { defaultValue: '구매 내역에서 삭제되었습니다' }))
        await collapseOrderRow(orderId)
        loadData()
      } else {
        toast.error(response.data?.error || t('myOrders.hideFail', { defaultValue: '삭제하지 못했습니다' }))
      }
    } catch (error: unknown) {
      const error_ = error as { response?: { data?: { error?: string } } }
      toast.error(error_.response?.data?.error || t('myOrders.hideFail', { defaultValue: '삭제하지 못했습니다' }))
    } finally {
      setProcessing(false)
    }
  }

  async function handleCancelOrder(orderId: number | string, orderNumber: string) {
    // 🎟️ 이용권 주문이면 부분 환불이 **장 단위**다(금액 입력이 아니라). 판별은 종류 SSOT.
    const o = orders.find(x => String(x.id) === String(orderId))
    const isVoucher = (o?.items ?? []).some(it => Number(it.deal_only) !== 1 && isVoucherCategory(it.category))
    setCancelModal({ isOpen: true, orderId, orderNumber, isVoucher })
    setCancelReason('')
    setIsPartialCancel(false)
    setCancelAmount('')
  }

  async function confirmCancelOrder() {
    const { orderId } = cancelModal
    if (!orderId) return
    if (!cancelReason.trim()) {
      toast.error(t('myOrders.cancelReasonRequired'))
      return
    }
    if (isPartialCancel && (!cancelAmount || Number(cancelAmount) <= 0)) {
      toast.error(cancelModal.isVoucher
        ? t('myOrders.cancelQtyRequired', { defaultValue: '환불할 이용권 장수를 입력해 주세요' })
        : t('myOrders.cancelAmountRequired'))
      return
    }
    setProcessing(true)
    try {
      const response = await api.post(`/api/orders/${orderId}/cancel`, {
        reason: cancelReason,
        // 🎟️ 이용권은 장수(cancel_qty)를 보낸다 — 금액은 서버가 계산한다(임의 금액 환불 차단).
        ...(isPartialCancel && cancelAmount
          ? (cancelModal.isVoucher ? { cancel_qty: Number(cancelAmount) } : { cancel_amount: Number(cancelAmount) })
          : {}),
      })
      if (response.data.success) {
        const n = response.data?.data?.refunded_qty
        toast.success(n ? t('myOrders.cancelVoucherSuccess', { count: n, defaultValue: `이용권 ${n}장이 환불되었습니다` }) : t('myOrders.cancelSuccess'))
        setCancelModal({ isOpen: false, orderId: null, orderNumber: '' })
        setCancelReason('')
        setIsPartialCancel(false)
        setCancelAmount('')
        loadData()
      } else {
        toast.error(response.data.error || t('myOrders.cancelFail'))
      }
    } catch (error: unknown) {
      const error_ = error as { response?: { data?: { error?: string; message?: string }; status?: number } };
      if (import.meta.env.DEV) console.error('Failed to cancel order:', error)
      toast.error(error_.response?.data?.error || t('myOrders.cancelError'))
    } finally {
      setProcessing(false)
    }
  }


  // ← 2026-10-19 (대표 *"다 이상적으로 진행해줘 모두"*): 마이 하위 화면 공용 머리줄 · 필터는 한 줄
  //   (종류 탭 + 오른쪽 상태 고르기 — 종전 상태 칩 줄과 종류 탭 줄이 위아래 둘이었다).
  return (
    <div className={`${SUB_PAGE_CLS} pb-safe-nav md:pb-20`}>
      <SEO title={t('myOrders.docTitle')} description={t('myOrders.seoDesc')} url="/my-orders" noindex />

      <SubPageHeader title={t('myOrders.title')} backLabel={t('notifications.back', { defaultValue: '뒤로' })} />

      {/* Content */}
      {/* 📐 2026-10-01 — **본문이 최소 한 화면을 채운다.**
          스켈레톤 높이와 결과 높이는 원리상 같을 수 없다(몇 건이 올지 모른다). 그러면 그 차이만큼
          **바로 아래 푸터가 화면을 가로질러 움직인다** — 실측으로 두 방향 다 봤다:
          카드 셋이면 0건인 사람에게 −212px(위로 당겨짐), 하나면 +154px(아래로 밀림).
          개수를 맞히려는 시도는 둘 다 틀린다. ⇒ **맞히지 말고 푸터를 화면 밖으로 보낸다.**
          본문이 최소 60dvh 면 어느 상태든 푸터가 첫 화면 밖이라, 안에서 자라고 줄어도
          사람이 읽는 영역은 안 움직인다. 주문이 많으면 그 아래로 자연히 길어진다. */}
      <main className="ur-content-medium px-5 sm:px-5 lg:px-8 pt-3 pb-6 sm:pt-5 sm:pb-10 min-h-[60dvh]">
        {loading ? (
          /* 🛡️ 2026-06-18: 스피너 → 스켈레톤 카드 (CLAUDE.md 첫 페인트 표준) */
          <OrdersSkeleton />
        ) : error ? (
          /* ✅ UX C5 FIX: 에러 상태 + 재시도 버튼 (리다이렉트 루프 방지) */
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <AlertIcon className="w-12 h-12 text-red-500 mx-auto mb-5" />
              <p className="text-[15px] text-gray-900 dark:text-white mb-5">{error}</p>
              <button
                onClick={() => loadData()}
                className="px-6 py-2 bg-brand hover:bg-brand-dark text-white rounded-xl transition-colors font-medium"
              >
                {t('common.retry', { defaultValue: '다시 시도' })}
              </button>
            </div>
          </div>
        ) : (
          <OrdersTab
            orders={orders}
            onCancelOrder={handleCancelOrder}
            onSelectOrder={(order) => setSelectedOrder(order)}
            onConfirmOrder={handleConfirmOrder}
            onRequestReturn={(orderId, orderNumber, mode) => setReturnModal({ orderId, orderNumber, mode })}
            returnsByOrder={returnsByOrder}
            statusOptions={STATUS_FILTERS}
            statusValue={activeFilter.key}
            onStatusChange={(key) => setSearchParams(key === 'all' ? {} : { status: key }, { replace: true })}
          />
        )}
        {/* 📦 2026-12-14 반품·교환 내역(/my-returns) 입구 — 종전엔 라우트만 있고 들어가는 메뉴가 없었다.
            목록 **아래**에 둔다: 반품 목록이 늦게 와도 위의 내용을 밀지 않는다(머리줄은 서버 첫 화면과 같아야 한다). */}
        {!loading && myReturns.length > 0 && (
          <button type="button" onClick={() => navigate('/my-returns')}
            className="mt-8 w-full flex items-center justify-between py-3 text-[15px] font-medium text-gray-900 dark:text-white border-t border-rule">
            {t('myOrders.returnsLink', { defaultValue: '반품·교환 내역' })}
            <ChevronRight className="h-4 w-4 text-gray-400 dark:text-gray-500" aria-hidden="true" />
          </button>
        )}
      </main>

      {/* Order Detail Modal — extracted to ./my-orders/OrderDetailModal */}
      {selectedOrder && (
        <Suspense fallback={null}>
          <OrderDetailModal
            order={selectedOrder}
            onClose={() => setSelectedOrder(null)}
            onCancel={handleCancelOrder}
            onHide={handleHideOrder}
          />
        </Suspense>
      )}

      {/* 반품 신청 모달 — 🏁 2026-06-12 G6 */}
      {returnModal && (
        <Suspense fallback={null}>
          <ReturnRequestModal
            orderId={returnModal.orderId}
            orderNumber={returnModal.orderNumber}
            mode={returnModal.mode}
            onClose={() => setReturnModal(null)}
            onSubmitted={() => {
              setReturnModal(null)
              qc.invalidateQueries({ queryKey: queryKeys.myReturns() })
            }}
          />
        </Suspense>
      )}

      {/* Cancel Order Modal — extracted to ./my-orders/CancelOrderModal */}
      {cancelModal.isOpen && (
        <CancelOrderModal
          orderNumber={cancelModal.orderNumber}
          reason={cancelReason}
          onReasonChange={setCancelReason}
          isVoucher={!!cancelModal.isVoucher}
          isPartialCancel={isPartialCancel}
          onPartialCancelChange={setIsPartialCancel}
          cancelAmount={cancelAmount}
          onCancelAmountChange={setCancelAmount}
          processing={processing}
          onClose={() => { setCancelModal({ isOpen: false, orderId: null, orderNumber: '' }); setCancelReason(''); setIsPartialCancel(false); setCancelAmount('') }}
          onConfirm={confirmCancelOrder}
        />
      )}

      {/* Mobile Footer */}
      <MobileFooter />
    </div>
  )
}
