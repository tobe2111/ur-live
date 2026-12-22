import { useTranslation } from '@/lib/i18n-lite'

export function ProductNoticeSection() {
  const { t } = useTranslation()

  const notices = [
    {
      title: t('product.noticeInspectionTitle', { defaultValue: '검수 포함' }),
      description: t('product.noticeInspectionDesc', { defaultValue: '모든 상품은 철저한 검수 과정을 거칩니다' }),
    },
    {
      title: t('product.noticeShippingTitle', { defaultValue: '배송 기간 5-7 영업일' }),
      description: t('product.noticeShippingDesc', { defaultValue: '매장 발송 및 검수 완료 후 배송됩니다' }),
    },
    {
      title: t('product.noticeReturnTitle', { defaultValue: '교환/반품 안내' }),
      description: t('product.noticeReturnDesc', { defaultValue: '상품 수령 후 7일 이내 교환/반품 가능합니다' }),
    },
  ]

  return (
    <div className="space-y-3">
      {notices.map((notice, index) => (
        <div key={index} className="flex items-start gap-3">
          <div className="mt-1 h-1.5 w-1.5 rounded-full bg-[var(--ink-soft)] flex-shrink-0" />
          <div>
            <p className="text-[13px] font-medium text-[var(--ink)]">
              {notice.title}
            </p>
            <p className="mt-1 text-[12px] text-[var(--ink-soft)]">
              {notice.description}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}
