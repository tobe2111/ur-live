/**
 * 🛡️ 2026-05-22: 공구 토스 결제 confirm 페이지 — Toss success URL 에서 도달.
 *
 * 흐름:
 *   1) Toss 호스팅 결제 페이지에서 결제 완료 → redirect /group-buy/confirm-payment?paymentKey=...&orderId=...&amount=...&productId=...&qty=...
 *   2) 본 페이지 mount → /api/group-buy/confirm-toss 호출 → 서버가 Toss 승인 + voucher 발급
 *   3) 성공 시 **결제 완료 티켓 화면**(PaymentCompleteTicket) — 실패 시 에러 표시 + 고객센터 안내
 *
 * 🧺 2026-09-15 (대표 *"장바구니쪽도 진행해줘"*): `?cart=1` 이면 **장바구니 결제**다 — 확정 엔드포인트가
 *   `/cart/confirm-toss` 로 갈리고, 품목은 URL 이 아니라 **서버 기록**(`gb_cart_intents`)에서 온다.
 *   그래서 이 화면은 `productId·qty` 를 안 받는다(받으면 그게 곧 바꿔치기 통로다 — `cart-intent.ts`).
 *
 * 🎫 2026-09-02 (대표 시안 — 코레일톡 "결제가 완료되었어요"): 성공 직후 1.5초 뒤 /my-vouchers 로 자동 이동하던
 *   것을 폐기했다. 사용자가 "완료되었어요"를 한 번도 못 봤다. 이제 티켓 한 장을 보여 주고 '이용권 확인'으로 지갑에 간다.
 *   confirm 호출·퍼널 계측·추천 적립·지갑 invalidate 는 그대로다(실행 시점·순서 불변).
 */

import { useEffect, useState, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import BrandLoader from '@/components/brand/BrandLoader'
import { trackFunnel } from '@/lib/funnel'
import api from '@/lib/api'
import { fireAffiliateTrack } from '@/utils/affiliate-track'
import SEO from '@/components/SEO'
import { useTranslation } from '@/lib/i18n-lite'
import { useInvalidateMyVouchers } from '@/hooks/queries'
import PaymentCompleteTicket from './group-buy/PaymentCompleteTicket'
import CartComplete from './group-buy/CartComplete'
import { markOrderPaid } from '@/lib/paid-orders'

export default function GroupBuyConfirmPaymentPage() {
  const navigate = useNavigate()
  const invalidateVouchers = useInvalidateMyVouchers()
  const [params] = useSearchParams()
  const [state, setState] = useState<'processing' | 'success' | 'error'>('processing')
  const [errorMsg, setErrorMsg] = useState<string>('')
  const processedRef = useRef(false)
  /** 장바구니 결제의 결과 — 품목이 여럿일 수 있어 서버가 알려 준 것만 쓴다. */
  const [cartDone, setCartDone] = useState<{ qty: number; productIds: number[] } | null>(null)
  const { t } = useTranslation()

  const paymentKey = params.get('paymentKey') || ''
  const orderId = params.get('orderId') || ''
  const amount = Number(params.get('amount') || 0)
  /**
   * 🧾 2026-10-06 (대표 신고 — 완료 화면 "100원", 지갑 "7,500원"): 위 `amount` 는 **토스가 리다이렉트에
   *   붙여 준 카드 청구액**이다. 딜을 쓰면 그 둘이 갈린다(딜 7,400 + 카드 100 = 상품 7,500).
   *   종전엔 카드 청구액을 상품값 자리에 크게 띄우고 정가를 취소선으로 깔아서
   *   "14,500원짜리를 100원에 샀다"로 읽혔다 — 같은 구매를 두 화면이 다른 숫자로 말하고 있었다.
   *   ⇒ 표시는 **서버가 확정한 상품 총액**(`confirm-toss` 의 `amount`)으로 한다. 응답 전/실패 시엔
   *   종전 값으로 떨어진다(없는 숫자를 지어내지 않는다).
   */
  const [paid, setPaid] = useState<{ amount: number; dealUsed: number } | null>(null)
  /**
   * 🪙 2026-10-06 딜 전액 결제(`?deal=1`) — 토스를 안 탔으므로 승인할 것이 없다. 주문·이용권은 `/join`
   *   (payment_method='deal')이 **이미 만들었고**, 이 화면은 카드 결제와 같은 완료 티켓만 보여 준다.
   *   표시 전용이다 — 이 쿼리로 아무것도 발급되지 않는다(위조해도 남의 이용권이 생기지 않는다).
   */
  const isDealOnly = params.get('deal') === '1'
  const isCart = params.get('cart') === '1'
  const isGift = params.get('gift') === '1'
  const productId = Number(params.get('productId') || 0)
  const qty = Math.max(1, Number(params.get('qty') || 1))

  useEffect(() => {
    if (processedRef.current) return
    if (isDealOnly && productId && amount > 0) {
      setPaid({ amount, dealUsed: amount })
      setState('success')
      return
    }
    if (!paymentKey || !orderId || !amount || (!isCart && !productId)) {
      setErrorMsg(t('passBuy.invalidPaymentInfo', { defaultValue: '결제 정보가 올바르지 않습니다.' }))
      setState('error')
      return
    }
    processedRef.current = true

    // 🛡️ 2026-06-11 (갭#3b): success URL 의 ref 를 서버로 — 카드 결제도 추천 적립 동작.
    const ref = params.get('ref') || undefined
    // 🧺 장바구니는 품목을 **안 보낸다** — 서버가 주문번호로 기억하고 있다(`cart-intent.ts`).
    const req = isCart
      ? api.post('/api/group-buy/cart/confirm-toss', { paymentKey, orderId, amount, ref })
      : api.post('/api/group-buy/confirm-toss', { paymentKey, orderId, amount, productId, qty, ref })
    req
      .then((r) => {
        if (r.data?.success) {
          setState('success')
          markOrderPaid(orderId) // 🔙 이 뒤에 폰 뒤로를 눌러도 이미 쓴 결제창을 다시 띄우지 않는다(lib/paid-orders.ts)
          {
            const d = r.data?.data as { amount?: number; deal_used?: number } | undefined
            const goods = Number(d?.amount)
            if (Number.isFinite(goods) && goods > 0) setPaid({ amount: goods, dealUsed: Math.max(0, Number(d?.deal_used) || 0) })
          }
          if (isCart) {
            const d = r.data?.data as { qty?: number; product_ids?: number[] } | undefined
            setCartDone({ qty: Number(d?.qty ?? 0), productIds: Array.isArray(d?.product_ids) ? d!.product_ids! : [] })
          }
          trackFunnel('payment_succeeded', { type: 'group_buy' }) // 🆕 퍼널 계측 (이용권 결제 완료)
          fireAffiliateTrack(r.data?.data?.order_id, Number(productId), undefined) // 큐레이터 적립 (fail-soft)
          invalidateVouchers()
          if (isGift) navigate('/my-gifticons', { replace: true }) // 🎁 교환권은 매장 티켓이 아니라 교환권 보관함으로
        } else {
          setErrorMsg(r.data?.error || t('passBuy.paymentFailed', { defaultValue: '결제 처리 실패' }))
          setState('error')
        }
      })
      .catch((err) => {
        const msg = err?.response?.data?.error || err?.message || t('passBuy.approvalError', { defaultValue: '결제 승인 중 오류' })
        setErrorMsg(msg)
        setState('error')
      })
  }, [paymentKey, orderId, amount, productId, qty, isCart, isDealOnly, navigate])

  if (state === 'success') {
    // 🧺 장바구니에서 **한 상품만** 샀으면 기존 티켓 그대로(같은 화면을 두 벌로 만들지 않는다).
    const singleId = cartDone && cartDone.productIds.length === 1 ? cartDone.productIds[0]! : 0
    const ticketId = isCart ? singleId : productId
    return (
      <>
        <SEO title={t('passBuy.seoComplete', { defaultValue: '결제 완료 - 유어딜' })} url="/group-buy/confirm-payment" noindex />
        {ticketId
          ? <PaymentCompleteTicket productId={ticketId} qty={isCart ? (cartDone?.qty ?? qty) : qty} amount={paid?.amount ?? amount} dealUsed={paid?.dealUsed ?? 0} />
          : <CartComplete qty={cartDone?.qty ?? 0} kinds={cartDone?.productIds.length ?? 0} amount={paid?.amount ?? amount} />}
      </>
    )
  }

  return (
    <div className="min-h-[100dvh] bg-warm flex items-center justify-center px-4">
      <SEO title={t('passBuy.seoProcessing', { defaultValue: '공구 결제 처리' })} url="/group-buy/confirm-payment" noindex />
      <div className="text-center max-w-sm">
        {state === 'processing' && (
          <>
            <BrandLoader label={t('passBuy.approving', { defaultValue: '결제 승인 중' })} />
            <p className="text-[15px] text-gray-500 dark:text-gray-400 mt-2">{t('passBuy.pleaseWait', { defaultValue: '잠시만 기다려주세요' })}</p>
          </>
        )}
        {state === 'error' && (
          <>
            {/* 🎫 아이콘 없이 제목 한 줄 — 시안의 "없는 것을 지킨다"(빨간 X 원 폐기). */}
            <p className="text-[20px] font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">{t('passBuy.errorTitle', { defaultValue: '결제를 완료하지 못했어요' })}</p>
            <p className="text-[15px] text-gray-500 dark:text-gray-400 mt-3 leading-relaxed">{errorMsg}</p>
            <p className="text-[12px] text-gray-400 dark:text-gray-500 mt-3">{t('passBuy.contactSupport', { defaultValue: '고객센터에 문의해주세요.' })}<br/>{t('passBuy.paymentRef', { defaultValue: '결제 정보: {{ref}}', ref: orderId.slice(0, 20) })}</p>
            <button
              onClick={() => navigate(isCart ? '/cart' : isGift ? `/vouchers/${productId}` : `/pass/${productId}`)}
              className="mt-8 px-6 py-3 bg-brand text-white rounded-full text-[15px] font-bold active:opacity-80"
            >
              {isCart ? t('passBuy.backToCart', { defaultValue: '장바구니로 돌아가기' }) : t('passBuy.backToProduct', { defaultValue: '상품 페이지로 돌아가기' })}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
