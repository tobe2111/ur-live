import { useTranslation } from '@/lib/i18n-lite'
import { noEnterSubmit } from '@/lib/no-enter-submit'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import { Button } from '@/components/ui/button'
import ImageUpload from '@/components/ImageUpload'
import ProductOptionForm, { ProductOption } from '@/components/ProductOptionForm'
import { Package, Loader2, X } from 'lucide-react'
import SellerLayout from '@/components/SellerLayout'
import { DashboardPageHeader } from '@/components/dashboard'
import { StickyActionBar } from '@/components/ui/sticky-action-bar'

import type { ProductFormData } from './seller-product-new/types'
import DigitalProductSection from './seller-product-new/DigitalProductSection'
import MealVoucherFields from './seller-product-new/MealVoucherFields'
import LivePriceSection from './seller-product-new/LivePriceSection'
import FormSection from './seller-product-new/FormSection'
import BulkUploadTools from './seller-product-new/BulkUploadTools'
import Fold from './owner-kit/Fold'
import { LIVE_COMMERCE_SUSPENDED } from '@/shared/feature-flags'
import ProductPreviewRail from './seller-product-new/ProductPreviewRail'
import { Select } from '@/components/ui/select'

const FORM_ID = 'seller-product-new-form'
const INPUT = 'w-full min-h-[48px] rounded-xl border border-gray-300 bg-white px-4 text-[15px] text-gray-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20'

export default function SellerProductNewPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // 🛡️ 2026-06-03 Tier2(대시보드): mount 페칭 → useApiQuery (/api/seller prefix 토큰 자동 주입).

  const [formData, setFormData] = useState<ProductFormData>({
    name: '',
    description: '',
    long_description: '',
    price: '',
    stock: '',
    image_url: '',
    live_stream_id: '',
    live_only_price: '',
    live_price_enabled: false,
    product_type: 'live',
    category: 'lifestyle',
    product_kind: 'physical',
    delivery_type: 'shipping',
    content_url: '',
    content_format: '',
    access_duration_days: '',
    preview_url: '',
  })

  const [productOptions, setProductOptions] = useState<ProductOption[]>([])

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const categoryOptions: { value: string; label: string }[] = [
    { value: 'fashion', label: t('common.fashion') },
    { value: 'beauty', label: t('common.beauty') },
    { value: 'food', label: t('common.food') },
    { value: 'electronics', label: t('common.electronics') },
    { value: 'lifestyle', label: t('common.lifestyle') },
    { value: 'meal_voucher', label: t('seller.products.mealVoucherCategory') },
  ]
  const categoryLabel = categoryOptions.find(c => c.value === formData.category)?.label || ''

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!formData.name?.trim()) { setError(t('seller.products.enterProductName')); return }
    if (!formData.price || Number(formData.price) <= 0) { setError(t('seller.products.priceAboveZero')); return }
    if (Number(formData.price) > 100000000) { setError(t('seller.products.priceTooHigh')); return }
    const isDigital = formData.product_kind !== 'physical'
    if (!isDigital && Number(formData.stock) < 0) { setError(t('seller.products.stockAboveZero')); return }
    if (isDigital && !formData.content_url?.trim()) { setError(t('seller.products.digitalContentUrlRequired', { defaultValue: '디지털 상품의 콘텐츠 URL을 입력해주세요' })); return }

    setLoading(true)
    try {
      const sessionToken = localStorage.getItem('seller_token')
      if (!sessionToken) { navigate('/seller/login'); return }

      const extra = formData as unknown as Record<string, string>
      const payload: Record<string, unknown> = {
        name: formData.name,
        description: formData.description,
        long_description: formData.long_description || undefined,
        price: Number(formData.price),
        stock: isDigital ? 999999 : Number(formData.stock),
        image_url: formData.image_url,
        live_stream_id: formData.live_stream_id ? Number(formData.live_stream_id) : null,
        live_only_price: formData.live_only_price ? Number(formData.live_only_price) : null,
        live_price_enabled: formData.live_price_enabled,
        product_type: formData.product_type,
        category: formData.category,
        product_kind: formData.product_kind,
        delivery_type: isDigital ? formData.delivery_type : 'shipping',
        content_url: isDigital ? formData.content_url : null,
        content_format: isDigital ? formData.content_format : null,
        access_duration_days: isDigital && formData.access_duration_days ? Number(formData.access_duration_days) : null,
        preview_url: isDigital ? formData.preview_url || null : null,
        ...(formData.category === 'meal_voucher' ? {
          restaurant_name: extra.restaurant_name || null,
          restaurant_address: extra.restaurant_address || null,
          restaurant_phone: extra.restaurant_phone || null,
          voucher_terms: extra.voucher_terms || null,
          voucher_expiry: extra.voucher_expiry || null,
          group_buy_target: Number(extra.group_buy_target) || 0,
          group_buy_deadline: extra.group_buy_deadline || null,
          store_verify_pin: extra.store_verify_pin || null,
        } : {}),
      }

      const response = await api.post('/api/seller/products', payload, {
        headers: { 'Authorization': `Bearer ${sessionToken}` }
      })

      if (response.data.success) {
        const productId = response.data.data?.id || response.data.data?.productId
        if (productOptions.length > 0 && productId) {
          try {
            await api.post(`/api/seller/products/${productId}/options`, {
              options: productOptions
            }, {
              headers: { 'Authorization': `Bearer ${sessionToken}` }
            })
          } catch (optError: unknown) {
            if (import.meta.env.DEV) console.error('Failed to save options:', optError)
            toast.error(t('common.productRegisteredOptionsFailed'))
          }
        }
        toast.success(t('common.productRegistered'))
        navigate('/seller/products')
      }
    } catch (error: unknown) {
      if (import.meta.env.DEV) console.error('Failed to create product:', error)
      const axiosErr = error as { response?: { data?: { error?: string } } }
      // 🛡️ 폼 데이터를 보존한 채 에러만 표시(이전: window.location.reload 로 전체 입력 유실).
      setError(axiosErr.response?.data?.error || t('common.productRegisterFailed'))
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setLoading(false)
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  return (
    <SellerLayout title={t('seller.productCreate')}>
      <div className="mx-auto max-w-5xl space-y-5">
        <DashboardPageHeader
          title={t('seller.productCreate')}
          icon={<Package className="h-5 w-5" />}
        />

        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-rule bg-white p-4">
            <Package className="mt-0.5 h-5 w-5 shrink-0 text-tone-bad" />
            <p className="flex-1 text-sm text-tone-bad">{error}</p>
            <button
              type="button"
              onClick={() => setError('')}
              aria-label={t('common.close', { defaultValue: '닫기' })}
              className="rounded-lg p-1 text-tone-bad hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <form id={FORM_ID} onSubmit={handleSubmit} onKeyDown={noEnterSubmit}>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            {/* ── 좌: 입력 폼 ── */}
            <div className="space-y-8">
              <FormSection title={t('seller.products.secImage', { defaultValue: '사진' })}>
                <ImageUpload value={formData.image_url} onChange={(url) => setFormData({ ...formData, image_url: url })} label="" maxSizeKB={800} variant="compact" />
              </FormSection>

              <FormSection title={t('seller.productName')}>
                <input type="text" name="name" value={formData.name} onChange={handleChange} required
                  aria-label={t('seller.productName')} placeholder={t('seller.productNamePlaceholderForm')} className={INPUT} />
                <textarea name="description" value={formData.description} onChange={handleChange} rows={3}
                  aria-label={t('seller.productDescription')} placeholder={t('seller.productDescription')} className={`${INPUT} py-3`} />
              </FormSection>

              <div className="grid grid-cols-2 gap-3">
                <FormSection title={t('seller.originalPrice')}>
                  <input type="number" inputMode="numeric" name="price" value={formData.price} onChange={handleChange} required min="0"
                    aria-label={t('seller.originalPrice')} placeholder="30,000" className={INPUT} />
                </FormSection>
                {formData.product_kind === 'physical' && (
                  <FormSection title={t('seller.stockQuantity')}>
                    <input type="number" inputMode="numeric" name="stock" value={formData.stock} onChange={handleChange} required min="0"
                      aria-label={t('seller.stockQuantity')} placeholder="100" className={INPUT} />
                  </FormSection>
                )}
              </div>
              {!LIVE_COMMERCE_SUSPENDED && (
                <LivePriceSection formData={formData} onChange={handleChange} onToggle={enabled => setFormData(p => ({ ...p, live_price_enabled: enabled }))} />
              )}

              <FormSection title={t('common.category')}>
                <Select name="category" value={formData.category} onChange={handleChange} required className={INPUT}>
                  {categoryOptions.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                </Select>
                {formData.category === 'meal_voucher' && <MealVoucherFields onChange={handleChange} />}
              </FormSection>

              {/* 가끔 쓰는 것 — 한 줄씩 접어 둔다. 접혀 있어도 값은 그대로 저장된다. */}
              <div className="divide-y divide-rule border-y border-rule">
                <Fold title={t('seller.products.secOptions', { defaultValue: '옵션' })} hint={productOptions.length > 0 ? `${productOptions.length}` : undefined} testId="options-fold">
                  <ProductOptionForm options={productOptions} onChange={setProductOptions} disabled={loading} />
                </Fold>
                <Fold title={t('seller.products.longDescription')} testId="long-desc-fold">
                  <textarea name="long_description" value={formData.long_description} onChange={handleChange} rows={6}
                    aria-label={t('seller.products.longDescription')} placeholder={t('seller.products.longDescPlaceholder')} className={`${INPUT} py-3`} />
                </Fold>
                <Fold title={t('seller.products.secType', { defaultValue: '상품 유형' })} testId="kind-fold">
                  <DigitalProductSection formData={formData} onChange={handleChange}
                    onKindChange={(kind, deliveryType, contentFormat) => setFormData(p => ({ ...p, product_kind: kind, delivery_type: deliveryType, content_format: contentFormat }))} />
                </Fold>
                <Fold title="엑셀로 한 번에 올리기" testId="bulk-fold"><BulkUploadTools /></Fold>
              </div>

              {/* PC 인라인 액션 (모바일은 하단 고정 바) */}
              <div className="hidden items-center justify-end gap-3 lg:flex">
                <Button
                  type="button"
                  onClick={() => navigate('/seller/products')}
                  className="bg-gray-100 px-6 py-2.5 text-gray-700 hover:bg-gray-200"
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={loading}
                  className="ur-btn ur-btn-md ur-btn-primary"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      {t('seller.registering')}
                    </span>
                  ) : (
                    t('seller.productCreate')
                  )}
                </Button>
              </div>
            </div>

            {/* ── 우: PC 미리보기 레일 (sticky) ── */}
            <aside className="hidden lg:sticky lg:top-4 lg:block">
              <ProductPreviewRail formData={formData} categoryLabel={categoryLabel} />
            </aside>
          </div>
        </form>
      </div>

      {/* 모바일 하단 고정 액션 바 (PC 는 위 인라인 버튼) */}
      <StickyActionBar
        responsiveClassName="lg:hidden"
        className="border-t border-gray-200 bg-white px-4 pt-2.5 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]"
      >
        <div className="mx-auto flex max-w-6xl gap-3">
          <Button
            type="submit"
            form={FORM_ID}
            disabled={loading}
            className="ur-btn ur-btn-lg ur-btn-primary flex-1"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin" />
                {t('seller.registering')}
              </span>
            ) : (
              t('seller.productCreate')
            )}
          </Button>
        </div>
      </StickyActionBar>
    </SellerLayout>
  )
}
