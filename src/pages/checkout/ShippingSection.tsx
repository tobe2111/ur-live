/**
 * 🛡️ 2026-05-01: TD-018 분할 — CheckoutPage 의 배송지 표시 섹션 추출.
 *
 * 표시만 담당. 변경/선택 클릭 시 부모의 setShowAddressModal 호출.
 */
import { useTranslation } from '@/lib/i18n-lite'
import { ChevronRight } from 'lucide-react'
import type { ShippingAddress } from './types'

interface Props {
  selectedAddress: ShippingAddress | null
  onOpenAddressModal: () => void
  /** 저장해 둔 배송지가 있는가 — 없으면 고를 것도 없으니 바로 적게 한다 */
  hasSaved: boolean
}

export default function ShippingSection({ selectedAddress, onOpenAddressModal, hasSaved }: Props) {
  const { t } = useTranslation()
  return (
    <section className="bg-white dark:bg-[#11141C] px-5 py-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">{t('checkout.shipping.title', { defaultValue: '배송지' })}</h2>
        {selectedAddress && (
          <button type="button" onClick={onOpenAddressModal} className="-my-3 min-h-[44px] pl-4 text-[13px] font-medium text-brand-text">
            {t('checkout.shipping.change', { defaultValue: '변경' })}
          </button>
        )}
      </div>

      {!selectedAddress ? (
        // 🧹 2026-12-24 빨간 경고 → "선택" → 빈 목록 → "추가" 네 걸음을 한 걸음으로. 칸을 누르면 바로 적는다.
        <button type="button" onClick={onOpenAddressModal} className="mt-3 flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border border-rule-strong px-4 text-left text-[15px] text-ink-soft">
          {hasSaved ? t('checkout.shipping.pleaseSelect', { defaultValue: '배송지를 선택해주세요' }) : t('checkout.newAddress.title', { defaultValue: '새 배송지 추가' })}
          <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
        </button>
      ) : (
        <div className="mt-5 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-medium text-gray-900 dark:text-white">{selectedAddress.recipient_name}</span>
            {selectedAddress.is_default === 1 && (
              <span className="rounded-full bg-blue-50 px-2 py-1 text-[12px] font-medium text-blue-600">
                {t('checkout.shipping.defaultBadge', { defaultValue: '기본' })}
              </span>
            )}
          </div>
          <p className="text-[15px] leading-relaxed text-gray-400 dark:text-gray-500">{selectedAddress.phone}</p>
          <p className="text-[15px] leading-relaxed text-gray-900 dark:text-white">
            [{selectedAddress.postal_code}] {selectedAddress.address} {selectedAddress.address_detail}
          </p>
        </div>
      )}
    </section>
  )
}
