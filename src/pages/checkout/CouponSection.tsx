/**
 * 🛡️ 2026-05-01: TD-018 분할 — CheckoutPage 의 쿠폰 적용 섹션 추출.
 */
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { getUserFriendlyError } from '@/lib/errorHandler'
import { formatNumber } from '@/utils/format'

interface Props {
  couponCode: string
  setCouponCode: (v: string) => void
  couponDiscount: number
  /** 쿠폰이 붙는 상품값과 장바구니의 매장들(`shared/coupon-pick`). */
  target: { amount: number; sellerIds: number[] }
  onApplied: (discount: number, couponId: number) => void
}

export default function CouponSection({ couponCode, setCouponCode, couponDiscount, target, onApplied }: Props) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  async function handleApply() {
    if (!couponCode.trim() || busy) return
    setBusy(true)
    try {
      const res = await api.post('/api/coupons/apply', { code: couponCode.trim(), order_amount: target.amount, seller_ids: target.sellerIds })
      if (res.data.success) {
        onApplied(res.data.data.discount, res.data.data.coupon_id)
        toast.success(t('checkout.coupon.applySuccess', { defaultValue: '{{name}}: {{amount}}원 할인', name: res.data.data.name, amount: formatNumber(res.data.data.discount) }))
      } else {
        toast.error(res.data.error)
      }
    } catch (err: unknown) {
      toast.error(getUserFriendlyError(err, t('checkout.coupon.applyError', { defaultValue: '쿠폰 적용 실패' })))
    } finally { setBusy(false) }
  }

  return (
    <section className="bg-white dark:bg-[#11141C] px-5 py-4 border-t border-gray-100 dark:border-[#2C2F35]">
      <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-2">{t('checkout.coupon.title', { defaultValue: '할인 쿠폰' })}</h2>
      {/* 🛡️ 2026-05-23 영구 fix: flex children min-width:0 (min-w-0) 누락 → input 이 content 크기 유지하며
            shrink-0 버튼을 viewport 밖으로 밀어내던 사고. flex container 에 w-full + min-w-0, input 에 min-w-0. */}
      <div className="flex gap-2 w-full min-w-0">
        <input
          value={couponCode}
          onChange={e => setCouponCode(e.target.value.toUpperCase())}
          placeholder={t('checkout.coupon.placeholder', { defaultValue: '쿠폰 코드 입력' })}
          aria-label={t('checkout.coupon.placeholder', { defaultValue: '쿠폰 코드 입력' })}
          className="flex-1 min-w-0 px-3 py-2 border border-line rounded-lg text-[15px] bg-surface text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-blue-400 focus:outline-none"
        />
        <button
          onClick={handleApply}
          disabled={busy}
          className="px-4 py-2 bg-brand text-white text-[15px] font-bold rounded-lg shrink-0"
        >
          {t('checkout.coupon.apply', { defaultValue: '적용' })}
        </button>
      </div>
      {couponDiscount > 0 && (
        <div className="mt-3 flex items-center justify-between text-[15px]">
          <span className="text-gray-600 dark:text-gray-300">{t('checkout.coupon.applied', { defaultValue: '쿠폰 할인' })}</span>
          <span className="font-bold tabular-nums text-sale">-{formatNumber(couponDiscount)}{t('checkout.summary.wonSuffix', { defaultValue: '원' })}</span>
        </div>
      )}
    </section>
  )
}
