/**
 * 🛡️ 2026-05-02: TD-018 분할 — MyOrdersPage 주문 상세 모달 (사용자 시점).
 *   배송 타임라인 + 결제 정보 + 매장 문의 + 리뷰/취소 액션 포함.
 */
import { useState } from 'react'
import { TruckIcon, BoxIcon } from '@/components/icons/urdeal-icons'
import { Link } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import { ChevronRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/hooks/useToast'
import { formatKST } from '@/utils/date'
import { formatNumber } from '@/utils/format'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { getTrackingUrl } from '@/components/mypage/OrdersTab'
import TrackingModal from '@/components/shipping/TrackingModal'
import type { Order, OrderItem } from '@/types/order'
import { orderItemLineTotal } from '@/types/order'
import { getOrderKind } from '@/shared/order-type'
import { isPurchaseConfirmed } from '@/shared/purchase-confirm'
import { canCancelOrderNow } from '@/shared/order-cancel-window'
import { PASS_LABEL, passStateOf } from '@/shared/order-pass'
import SheetShell from './SheetShell'
import api from '@/lib/api'

const ROW = 'w-full min-h-[48px] flex items-center justify-between text-left text-[15px] font-medium text-gray-900 dark:text-white'

interface Props {
  order: Order
  onClose: () => void
  onCancel: (id: string | number, orderNumber: string) => void
  // 🛡️ 2026-06-18: 구매 내역 삭제(숨김) — 종료 상태 주문만.
  onHide?: (id: string | number, orderNumber: string) => void
}

export default function OrderDetailModal({ order, onClose, onCancel, onHide }: Props) {
  const { t } = useTranslation()
  const [showTracking, setShowTracking] = useState(false)
  // 🛡️ 2026-06-18: 종류 분류 — 교환권/공구는 배송 섹션·배송비 숨김.
  const kind = getOrderKind(order as { items?: OrderItem[] })
  const isProduct = kind === 'product'
  // 🎟️ 이용권·교환권·숙소는 배송이 없다 — 주문내역 카드와 같은 말로(2026-12-26, 종전 '배송완료'·'상품준비중').
  const pass = isProduct ? null : passStateOf(order)
  // 결제 라인 — 서버 mapOrder 가 내려준 실값(subtotal/shipping_fee/discount) 우선, 없으면 아이템 합산.
  const items = Array.isArray(order.items) ? order.items : []
  const itemsTotal = items.reduce((sum, item) => sum + orderItemLineTotal(item), 0)
  const productAmount = order.subtotal ?? itemsTotal
  const shippingFee = isProduct ? (order.shipping_fee ?? 0) : 0
  const discountAmount = order.discount_amount ?? 0
  const totalAmount = order.total_amount ?? order.amount ?? 0
  // 🧾 카드(Toss) 결제만 영수증이 있다 — 딜 결제·취소된 주문 중 미결제는 없다.
  const hasCardReceipt = !!(order.toss_payment_key || order.payment_key) && order.payment_method !== 'deal_points'
  const [receiptLoading, setReceiptLoading] = useState(false)
  // 'card'·'deal_points' 같은 내부 값이 그대로 보이던 것 — 아는 것만 우리말로, 모르는 영문 코드는 안 보인다.
  const pm = String(order.payment_method || '')
  const payLabel = pm === 'deal_points' ? t('orderSheet.payDeal', { defaultValue: '딜' })
    : /^card$/i.test(pm) ? t('orderSheet.payCard', { defaultValue: '카드' })
      : /[가-힣]/.test(pm) ? pm : ''
  const contactUrl = order.seller_kakao_chat_url as string | undefined
  const contactTel = String(order.seller_phone || '').replace(/[^0-9+]/g, '')
  async function openReceipt() {
    // 팝업 차단을 피하려고 누르는 순간 빈 창을 먼저 열고, 주소를 받으면 그 창을 보낸다.
    const win = window.open('', '_blank')
    setReceiptLoading(true)
    try {
      const res = await api.get(`/api/orders/${order.id}/receipt`)
      const url = res.data?.data?.url as string | undefined
      if (url && /^https:\/\//.test(url)) {
        if (win) { win.opener = null; win.location.href = url } else window.location.href = url
      } else {
        win?.close()
        toast.error(t('ordersTab.receiptFail', { defaultValue: '영수증을 불러오지 못했어요' }))
      }
    } catch (e: unknown) {
      win?.close()
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg || t('ordersTab.receiptFail', { defaultValue: '영수증을 불러오지 못했어요' }))
    } finally {
      setReceiptLoading(false)
    }
  }

  return (
    <>
    <SheetShell
      title={t('orderDetail.title', { defaultValue: '주문 상세' })}
      sub={order.order_number}
      onClose={onClose}
    >
        <div className="space-y-5">
          {/* Order Info */}
          <div>
            <div className="space-y-2 text-[15px]">
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">{t('orderDetail.orderDate', { defaultValue: '주문일시' })}</span>
                <span className="font-medium text-gray-900 dark:text-white">
                  {formatKST(order.created_at)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">{t('orderDetail.orderStatus', { defaultValue: '주문상태' })}</span>
                <Badge
                  className={`
                    border-0 px-3 py-1
                    ${/* 🚦 2026-09-29: `배송완료`·`배송중` 이 둘 다 같은 잉크였고 `준비중`(amber)은
                         MONO 중화로 회색이 됐다 — 네 상태 중 셋이 구별되지 않았다. 중화를 통과하는
                         `tone-*` 로(주문내역 목록 `OrdersTab` 과 같은 배정 — 한 주문을 목록에서 보고
                         열었을 때 색이 달라지면 그게 더 나쁘다). */''}
                    ${pass === 'usable' || pass === 'stay' || (!pass && order.status.toLowerCase() === 'delivered')
                      ? 'bg-tone-ok-bg text-tone-ok'
                      : pass === 'used' || pass === 'expired'
                      ? 'bg-gray-100 text-gray-600 dark:bg-white/[0.08] dark:text-gray-300'
                      : order.status.toLowerCase() === 'shipping'
                      ? 'bg-tone-info-bg text-tone-info'
                      : ['cancelled', 'refunded'].includes(order.status.toLowerCase())
                      ? 'bg-tone-bad-bg text-tone-bad'
                      : order.status.toLowerCase() === 'preparing'
                      ? 'bg-tone-warn-bg text-tone-warn'
                      : 'bg-gray-100 text-gray-600 dark:bg-white/[0.08] dark:text-gray-300'
                    }
                  `}
                >
                  {pass
                    ? t(`ordersTab.pass.${pass}`, { defaultValue: PASS_LABEL[pass] })
                    : order.status.toLowerCase() === 'delivered'
                    ? t('orderDetail.statusDelivered', { defaultValue: '배송완료' })
                    : order.status.toLowerCase() === 'shipping'
                    ? t('orderDetail.statusShipping', { defaultValue: '배송중' })
                    : ['cancelled', 'refunded'].includes(order.status.toLowerCase())
                    ? t('orderDetail.statusCancelled', { defaultValue: '취소/환불' })
                    : order.status.toLowerCase() === 'preparing'
                    ? t('orderDetail.statusPreparing', { defaultValue: '상품준비중' })
                    : t('orderDetail.statusPaid', { defaultValue: '결제완료' })
                  }
                </Badge>
              </div>
            </div>
          </div>

          {/* Order Items */}
          <div className="border-t border-rule pt-5">
            <div className="space-y-3">
              {items.map((item, idx) => {
                const src = item.product_thumbnail || item.image_url
                return (
                  <div key={idx} className="flex gap-3">
                    {src ? (
                      <img
                        src={cfImage(src, { width: 128, height: 128, fit: 'cover' })}
                        alt=""
                        width={56}
                        height={56}
                        loading="lazy"
                        className="w-14 h-14 shrink-0 rounded-lg object-cover bg-gray-100 dark:bg-[#1D1F29]"
                        onError={(e) => cfImageOnError(e.currentTarget, src)}
                      />
                    ) : (
                      <div className="w-14 h-14 shrink-0 rounded-lg bg-gray-100 dark:bg-[#1D1F29] flex items-center justify-center">
                        <BoxIcon className="w-5 h-5 text-gray-300 dark:text-gray-600" aria-hidden="true" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-medium text-gray-900 dark:text-white line-clamp-2">
                        {item.product_name}
                      </p>
                      {item.option_value && (
                        <p className="text-[12px] text-gray-500 dark:text-gray-400">
                          {t('orderDetail.optionLabel', { value: item.option_value, defaultValue: '옵션: {{value}}' })}
                        </p>
                      )}
                      <div className="flex justify-between items-center mt-1">
                        <p className="text-[13px] text-gray-500 dark:text-gray-400">
                          {t('orderDetail.itemQty', { qty: item.quantity, defaultValue: '{{qty}}개' })}
                        </p>
                        <p className="text-[15px] font-medium text-gray-900 dark:text-white">
                          {/* 🛡️ 2026-06-18: price_snapshot 직접곱(→0원 버그) 대신 lineTotal 헬퍼 */}
                          {formatNumber(orderItemLineTotal(item))}원
                        </p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Shipping Info — 🛡️ 2026-06-18: 상품 주문만 (교환권/공구는 배송 없음) */}
          {isProduct && (
          <div className="border-t border-rule pt-5">
            <div className="space-y-2 text-[15px]">
              <div className="flex gap-2">
                <span className="text-gray-500 dark:text-gray-400 min-w-[60px]">{t('orderDetail.recipient', { defaultValue: '받는분' })}</span>
                <span className="font-medium text-gray-900 dark:text-white">{order.shipping_name}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-gray-500 dark:text-gray-400 min-w-[60px]">{t('orderDetail.phone', { defaultValue: '연락처' })}</span>
                <span className="font-medium text-gray-900 dark:text-white">{order.shipping_phone}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-gray-500 dark:text-gray-400 min-w-[60px]">{t('orderDetail.address', { defaultValue: '주소' })}</span>
                <span className="font-medium text-gray-900 dark:text-white">
                  {(() => {
                    const addr = order.shipping_address
                    if (typeof addr === 'object' && addr !== null) {
                      const a = addr as { postal_code?: string; address1?: string; address2?: string }
                      return [a.postal_code && `[${a.postal_code}]`, a.address1, a.address2].filter(Boolean).join(' ')
                    }
                    return [order.shipping_postal_code && `[${order.shipping_postal_code}]`, addr, order.shipping_address_detail].filter(Boolean).join(' ')
                  })()}
                </span>
              </div>
              {/* 배송 상태 타임라인 */}
              {order.tracking_number && (() => {
                const status = order.status?.toUpperCase()
                const steps = [
                  { label: t('orderDetail.stepPaid', { defaultValue: '결제완료' }), done: true },
                  { label: t('orderDetail.stepPrepare', { defaultValue: '상품준비' }), done: ['SHIPPING', 'DELIVERED', 'DONE'].some(s => status?.includes(s)) || !!order.tracking_number },
                  { label: t('orderDetail.stepShipping', { defaultValue: '배송중' }), done: ['SHIPPING'].some(s => status?.includes(s)) || status === 'DELIVERED' },
                  { label: t('orderDetail.stepDelivered', { defaultValue: '배송완료' }), done: status === 'DELIVERED' },
                  // 📦 2026-12-14 배송완료 ≠ 구매확정 — 마지막 칸을 따로 둔다(shared/purchase-confirm.ts).
                  { label: t('ordersTab.statusPurchaseConfirmed', { defaultValue: '구매확정' }), done: status === 'DELIVERED' && isPurchaseConfirmed(order as { settlement_status?: string | null }) },
                ]
                return (
                  <div className="pt-3 border-t border-line">
                    <div className="flex items-center justify-between mb-3">
                      {steps.map((step, si) => (
                        <div key={si} className="flex items-center flex-1">
                          <div className="flex flex-col items-center">
                            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[12px] font-medium ${step.done ? 'bg-gray-900 text-white' : 'bg-gray-200 dark:bg-[#2C2F35] text-gray-400 dark:text-gray-500'}`}>
                              {step.done ? '✓' : si + 1}
                            </div>
                            <span className={`text-[12px] mt-1 ${step.done ? 'text-blue-600 font-medium' : 'text-gray-400 dark:text-gray-500'}`}>{step.label}</span>
                          </div>
                          {si < steps.length - 1 && <div className={`flex-1 h-0.5 mx-1 mt-[-12px] ${steps[si + 1].done ? 'bg-blue-500' : 'bg-gray-200 dark:bg-[#2C2F35]'}`} />}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <TruckIcon className="h-4 w-4 text-blue-600" />
                        <div className="text-[13px]">
                          {order.courier && (
                            <span className="text-gray-500 dark:text-gray-400">{order.courier} · </span>
                          )}
                          <span className="font-medium text-gray-900 dark:text-white">{order.tracking_number}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {/* 🛡️ 2026-05-25 (migration 0279): 인앱 추적 모달 — tracker.delivery 무료 API */}
                        <button
                          onClick={() => setShowTracking(true)}
                          className="text-[13px] text-brand-text font-medium hover:opacity-60 transition-opacity flex items-center gap-1"
                        >
                          {t('orderDetail.trackingDetail', { defaultValue: '상세 추적' })}
                        </button>
                        {getTrackingUrl(order.courier, order.tracking_number) && (
                          <a
                            href={getTrackingUrl(order.courier, order.tracking_number)}
                            target="_blank" rel="noopener noreferrer"
                            className="text-[13px] text-blue-600 font-medium hover:opacity-60 transition-opacity flex items-center gap-1"
                          >
                            {t('orderDetail.trackingLink', { defaultValue: '배송조회' })}
                            <ChevronRight className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })()}
            </div>
          </div>
          )}

          {/* Payment Info — 🛡️ 2026-06-18: 하드코딩 3,000원 제거, 실 subtotal/shipping_fee/discount 로 분해 */}
          <div className="border-t border-rule pt-5">
            <div className="space-y-2 text-[15px]">
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">{t('orderDetail.productAmount', { defaultValue: '상품 금액' })}</span>
                <span className="font-medium text-gray-900 dark:text-white">{formatNumber(productAmount)}원</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-gray-400">{t('orderDetail.discountAmount', { defaultValue: '할인 금액' })}</span>
                  <span className="font-medium text-sale">-{formatNumber(discountAmount)}원</span>
                </div>
              )}
              {isProduct && (
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-gray-400">{t('orderDetail.shippingFee', { defaultValue: '배송비' })}</span>
                  <span className="font-medium text-gray-900 dark:text-white">
                    {shippingFee > 0 ? `${formatNumber(shippingFee)}원` : t('orderDetail.freeShipping', { defaultValue: '무료' })}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-line">
                <span className="text-gray-900 dark:text-white font-medium">{t('orderDetail.totalAmount', { defaultValue: '총 결제금액' })}</span>
                <span className="text-[16px] font-bold text-gray-900 dark:text-white">{formatNumber(totalAmount)}원</span>
              </div>
              {payLabel && (
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-gray-400">{t('orderDetail.paymentMethod', { defaultValue: '결제수단' })}</span>
                  <span className="font-medium text-gray-900 dark:text-white">{payLabel}</span>
                </div>
              )}
              {/* 🧾 2026-12-14 카드 영수증 — 결제 직후 화면에서만 보이던 것을 여기서 다시 연다(서버가 Toss 조회). */}
              {hasCardReceipt && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={openReceipt}
                    disabled={receiptLoading}
                    className="text-[13px] font-medium text-brand-text hover:opacity-60 transition-opacity flex items-center gap-1 disabled:opacity-40"
                  >
                    {t('ordersTab.receipt', { defaultValue: '영수증' })}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 할 수 있는 일 — 되는 것만 한 줄씩 */}
          <div className="divide-y divide-rule border-t border-rule">
            {(pass === 'usable' || pass === 'stay') && (
              <Link to={pass === 'stay' ? '/my-stays' : kind === 'voucher' ? '/my-gifticons' : '/my-vouchers'} replace className={`${ROW} text-brand-text dark:text-brand-text`}>
                {pass === 'stay' ? t('ordersTab.openStay', { defaultValue: '숙소 예약 보기' }) : t('orderSheet.usePass', { defaultValue: '사용하기' })}
                <ChevronRight className="h-4 w-4 text-gray-400 dark:text-gray-500" aria-hidden="true" />
              </Link>
            )}
            {(contactUrl || contactTel) && (
              <a href={contactUrl || `tel:${contactTel}`} {...(contactUrl ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={ROW}>
                {contactUrl ? t('orderDetail.sellerInquiry', { defaultValue: '매장 문의' }) : t('orderSheet.call', { defaultValue: '매장에 전화하기' })}
                <ChevronRight className="h-4 w-4 text-gray-400 dark:text-gray-500" aria-hidden="true" />
              </a>
            )}
            {(pass ? pass === 'used' : ['delivered', 'done'].includes(order.status.toLowerCase())) && order.items?.[0]?.product_id && (
              <Link to={`/products/${order.items[0].product_id}`} replace className={ROW}>
                {t('orderSheet.review', { defaultValue: '리뷰 쓰기' })}
                <ChevronRight className="h-4 w-4 text-gray-400 dark:text-gray-500" aria-hidden="true" />
              </Link>
            )}
            {canCancelOrderNow(order, isProduct) && (pass === null || pass === 'usable') && (
              <button type="button" onClick={() => { onClose(); onCancel(order.id, order.order_number ?? String(order.id)) }} className={ROW}>
                {t('orderDetail.cancelOrder', { defaultValue: '주문 취소' })}
              </button>
            )}
            {/* 🛡️ 2026-06-18: 구매 내역 삭제(숨김) — 종료 상태 주문만 (진행 중은 추적 손실 방지) */}
            {onHide && ['delivered', 'done', 'cancelled', 'refunded'].includes(order.status.toLowerCase()) && (
              <button type="button" onClick={() => { onClose(); onHide(order.id, order.order_number ?? String(order.id)) }} className={`${ROW} text-gray-500 dark:text-gray-400`}>
                {t('orderDetail.hideOrder', { defaultValue: '구매 내역 삭제' })}
              </button>
            )}
          </div>
        </div>
    </SheetShell>
      {/* 🛡️ 2026-05-25 (migration 0279): 인앱 추적 timeline (tracker.delivery) */}
      {showTracking && <TrackingModal orderId={order.id} onClose={() => setShowTracking(false)} />}
    </>
  )
}
