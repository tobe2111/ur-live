import { useTranslation } from '@/lib/i18n-lite'
import { ImageIcon } from 'lucide-react'
import { formatPrice } from '@/utils/format'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import type { ProductFormData } from './types'

interface Props {
  formData: Pick<ProductFormData, 'name' | 'price' | 'image_url' | 'category' | 'live_price_enabled' | 'live_only_price'>
  categoryLabel: string
}

/**
 * 🛡️ PC 우측 sticky 미리보기 레일 — 넓은 화면을 활용해 실제 카드 노출 모습을 보여 준다.
 *   모바일에선 렌더하지 않음(hidden lg:block, 부모에서 제어). 폼 입력이 즉시 반영돼 안심하고 등록.
 */
export default function ProductPreviewRail({ formData, categoryLabel }: Props) {
  const { t } = useTranslation()
  const hasContent = !!(formData.name?.trim() || formData.image_url || formData.price)
  const price = Number(formData.price) || 0

  return (
    <div className="space-y-4">
      <div className="rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white p-4">
        <p className="mb-3 text-xs font-bold text-gray-400">
          {t('seller.products.previewTitle', { defaultValue: '미리보기' })}
        </p>

        {hasContent ? (
          <div className="overflow-hidden rounded-xl border border-gray-100">
            <div className="relative aspect-square w-full bg-gray-100">
              {formData.image_url ? (
                <img
                  src={cfImage(formData.image_url, { width: 480, height: 480, fit: 'cover' })}
                  alt={formData.name || ''}
                  className="h-full w-full object-cover"
                  onError={(e) => cfImageOnError(e.currentTarget, formData.image_url)}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-gray-300">
                  <ImageIcon className="h-10 w-10" />
                </div>
              )}
              {categoryLabel && (
                <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {categoryLabel}
                </span>
              )}
            </div>
            <div className="p-3">
              <p className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold text-gray-900">
                {formData.name || t('seller.productNamePlaceholderForm')}
              </p>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="text-lg font-extrabold text-gray-900">{formatPrice(price)}</span>
                {formData.live_price_enabled && Number(formData.live_only_price) > 0 && (
                  <span className="rounded bg-tone-warn-bg px-1.5 py-0.5 text-[10px] font-bold text-tone-warn">
                    {t('seller.liveOnly')} {formatPrice(Number(formData.live_only_price))}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-gray-200 py-10 text-center">
            <ImageIcon className="h-8 w-8 text-gray-300" />
            <p className="px-4 text-xs text-gray-400">
              {t('seller.products.previewEmpty', { defaultValue: '상품 정보를 입력하면 실제 노출 모습이 여기에 표시됩니다' })}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
