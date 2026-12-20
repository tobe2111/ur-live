import { useTranslation } from '@/lib/i18n-lite'
import { useState, useEffect, lazy, Suspense } from 'react'; const StayManagePanel = lazy(() => import('./seller-product-edit/StayManagePanel')); const ShippingDealPanel = lazy(() => import('./seller-product-edit/ShippingDealPanel')); const SearchVisibilityPanel = lazy(() => import('./seller-product-edit/SearchVisibilityPanel')) // 🏨 숙소면 객실·달력·정책(2026-11-03 수정 화면 하나로) · 📦 택배 상품이면 기간 한정 특가·인플루언서 전용 특가(2026-12-13)
import { useNavigate, useParams } from 'react-router-dom'
import api from '@/lib/api'
import { confirmPriceChange } from '@/pages/seller-product-edit/confirm-price-change'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import { Button } from '@/components/ui/button'
import ProductOptionForm, { ProductOption } from '@/components/ProductOptionForm'
import VoucherFields from '@/pages/seller-product-edit/VoucherFields'; import { isShippingDealProduct } from '@/shared/shipping-deals'
import ProductPhotoField, { parseProductPhotos } from '@/pages/seller-product-edit/ProductPhotoField'; import { applyEditDraft, useEditDraftAutosave, clearEditDraft } from '@/pages/seller-product-edit/edit-draft' // 💾 2026-12-14 새로고침해도 고친 것(사진 등) 유지
import ProductShortsField from '@/pages/seller-product-edit/ProductShortsField'
import PriceStockFields from '@/pages/seller-product-edit/PriceStockFields'
import { isVoucherCategory } from '@/shared/constants/voucher-categories'; import LifeSubcatPicker from '@/components/life/LifeSubcatPicker' // 🏠 생활 업종
import { 
  ArrowLeft, 
  Package,
  Loader2,
  DollarSign,
  Box,
  FileText,
  Play,
  Image as ImageIcon
} from 'lucide-react'
import SellerLayout from '@/components/SellerLayout'
import BrandLoader from '@/components/brand/BrandLoader'
import { DashboardPageHeader } from '@/components/dashboard'
// 🛡️ 2026-05-02: TD-018 분할 — types 를 ./seller-product-edit/types 로 추출.
import type { LiveStream, Product } from './seller-product-edit/types'
import PromoRateField, { promoPctFromProduct, promoRateForSubmit } from './seller-product-edit/PromoRateField'
import { promptDialog } from '@/components/ui/confirm-dialog'
import { Select } from '@/components/ui/select'
/**
 * 레거시 이용권 카테고리(2026 이전 등록분). 새로 고를 수는 없고, **이미 그 값을 가진 상품을
 * 열었을 때만** 옵션으로 보여 준다 — 안 그러면 select 가 빈칸이 되고, 저장 한 번에 카테고리가
 * 조용히 바뀐다. 정규화 SSOT 는 `shared/constants/voucher-categories.ts`.
 */
const LEGACY_VOUCHER_OPTIONS = [
  { value: 'health_voucher', label: '헬스 이용권 (구)' },
  { value: 'pet_voucher', label: '반려 이용권 (구)' },
  { value: 'activity_voucher', label: '액티비티 이용권 (구)' },
] as const

/** 저장 버튼이 폼 **밖**(페이지 헤더)에 있어서 `form` 속성으로 묶는다. */
const EDIT_FORM_ID = 'seller-product-edit-form'

export default function SellerProductEditPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([])
  const [product, setProduct] = useState<Product | null>(null)

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    original_price: '',  // 💰 2026-09-14: 정가(표시 전용) — 서버는 받고 있었는데 화면만 안 보냈다.
    stock: '',
    image_url: '',
    live_stream_id: '',
    live_only_price: '',
    live_price_enabled: false,
    is_active: true,
    detail_images: [] as string[],
    photos: [] as string[],  // 🖼️ 2026-09-03 사진 목록(첫 장 = 대표 = image_url) — 등록 폼과 같은 모델
    product_type: 'featured',
    category: 'lifestyle', life_subcat: '' as string,
    // 이용권 필드
    restaurant_name: '',
    restaurant_address: '',
    restaurant_phone: '',
    voucher_terms: '',
    voucher_expiry: '',
    group_buy_target: '',
    group_buy_deadline: '',
    store_verify_pin: '',
    // 🎯 2026-07-01 (대표 "1인당 결제 최대 한도"): 0/빈값 = 무제한.
    max_per_person: '',
    promo_pct: 0,  // 💰 소개비 %(0~50) — 저장 시 /100 → 분수. 게이트 OFF 면 미노출.
  })
  
  const [productOptions, setProductOptions] = useState<ProductOption[]>([])

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery. 편집 폼이라 데이터 도착 시 시드.
  const productQ = useApiQuery<any>(['seller', 'product-edit', id], `/api/seller/products/${id}`, { select: (r: any) => (r?.success ? r.data : null) })
  const streamsQ = useApiQuery<LiveStream[]>(['seller', 'product-edit-streams'], '/api/seller/streams', { select: (r: any) => (r?.success ? r.data || [] : []) })
  const loading = productQ.isLoading; useEditDraftAutosave(id, formData, !!productQ.data && !!product)
  useEffect(() => { if (streamsQ.data) setLiveStreams(streamsQ.data) }, [streamsQ.data])
  useEffect(() => {
    const productData = productQ.data
    if (!productData) { if (productQ.isFetched && productQ.isError) setError(t('common.productLoadFailed')); return }
    setProduct(productData)
    let detailImages: string[] = []
    if (productData.detail_images) {
      detailImages = typeof productData.detail_images === 'string' ? JSON.parse(productData.detail_images) : productData.detail_images
    }
    const photos = parseProductPhotos(productData)  // 🖼️ 2026-09-03 사진 목록(옛 상품은 대표 1장)
    setFormData(applyEditDraft(id, {
      name: productData.name, description: productData.description || '', price: String(productData.price), stock: String(productData.stock),
      original_price: productData.original_price ? String(productData.original_price) : '',
      image_url: productData.image_url || '', live_stream_id: productData.live_stream_id ? String(productData.live_stream_id) : '',
      live_only_price: productData.live_only_price ? String(productData.live_only_price) : '', live_price_enabled: !!productData.live_price_enabled,
      is_active: productData.is_active, detail_images: detailImages, photos, product_type: productData.product_type || 'featured', category: productData.category || 'lifestyle',
      restaurant_name: productData.restaurant_name || '', restaurant_address: productData.restaurant_address || '', restaurant_phone: productData.restaurant_phone || '',
      voucher_terms: productData.voucher_terms || '', voucher_expiry: productData.voucher_expiry || '',
      group_buy_target: productData.group_buy_target ? String(productData.group_buy_target) : '', group_buy_deadline: productData.group_buy_deadline || '',
      store_verify_pin: productData.store_verify_pin || '',
      max_per_person: productData.max_per_person ? String(productData.max_per_person) : '',
      promo_pct: promoPctFromProduct(productData), life_subcat: String((productData as { life_subcat?: string | null }).life_subcat || ''),
    }))
    if (productData.options && Array.isArray(productData.options)) setProductOptions(productData.options)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productQ.data])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    // 💰 2026-10-06 (철거로 잃은 것 ② 복원): 판매가가 바뀌면 한 번 더 묻는다.
    //   판정·문구는 모듈 하나에 있다(`seller-product-edit/confirm-price-change.ts`) —
    //   **안 바뀌면 창이 아예 안 뜨고**, 금액을 계산하지 않는다(보낼 값은 그대로).
    if (!(await confirmPriceChange(t, product?.price, formData.price))) return

    setSubmitting(true)

    try {
      const sessionToken = localStorage.getItem('seller_token')

      if (!sessionToken) {
        navigate('/seller/login')
        return
      }

      const payload: Record<string, unknown> = {
        name: formData.name,
        description: formData.description,
        price: Number(formData.price),
        // 💰 빈 칸 = 정가 없음(할인 표시 해제). 서버 검증은 0~1억 + null 허용.
        original_price: formData.original_price === '' ? null : Number(formData.original_price),
        stock: Number(formData.stock),
        image_url: formData.photos[0] || formData.image_url,
        images: formData.photos.length ? JSON.stringify(formData.photos) : null,  // 🖼️ 없으면 수정마다 사라진다
        live_stream_id: formData.live_stream_id ? Number(formData.live_stream_id) : null,
        live_only_price: formData.live_only_price ? Number(formData.live_only_price) : null,
        live_price_enabled: formData.live_price_enabled,
        is_active: formData.is_active,
        detail_images: JSON.stringify(formData.detail_images),
        product_type: formData.product_type,
        category: formData.category, life_subcat: formData.category === 'home_voucher' ? formData.life_subcat : undefined,
        ...(isVoucherCategory(formData.category) ? {
          restaurant_name: formData.restaurant_name || null,
          restaurant_address: formData.restaurant_address || null,
          restaurant_phone: formData.restaurant_phone || null,
          voucher_terms: formData.voucher_terms || null,
          voucher_expiry: formData.voucher_expiry || null,
          group_buy_target: Number(formData.group_buy_target) || 0,
          group_buy_deadline: formData.group_buy_deadline || null,
          store_verify_pin: formData.store_verify_pin || null,
          // 🎯 2026-07-01 (대표 "1인당 결제 최대 한도" 수정): 0=무제한 해제, 1~99=제한.
          max_per_person: Number(formData.max_per_person) > 0 ? Math.min(99, Math.floor(Number(formData.max_per_person))) : 0,
          referral_commission_rate: promoRateForSubmit(formData.promo_pct),
        } : {}),
      }

      const response = await api.put(`/api/seller/products/${id}`, payload, {
        headers: { 'Authorization': `Bearer ${sessionToken}` }
      })

      if (response.data.success) {
        // Save options if they changed
        try {
          await api.post(`/api/seller/products/${id}/options`, {
            options: productOptions
          }, {
            headers: { 'Authorization': `Bearer ${sessionToken}` }
          })
        } catch (optError: unknown) {
          if (import.meta.env.DEV) console.error('Failed to save options:', optError)
          toast.error(t('common.productSavedOptionsFailed'))
        }
        
        toast.success(t('common.productUpdated')); clearEditDraft(id)
        navigate('/seller/products')
      }
    } catch (error: unknown) {
      const error_ = error as { response?: { data?: { error?: string; message?: string }; status?: number } };
      if (import.meta.env.DEV) console.error('Failed to update product:', error)
      setError(error_.response?.data?.error || t('common.productUpdateFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const { name, value, type } = e.target as HTMLInputElement
    
    if (type === 'checkbox') {
      setFormData({
        ...formData,
        [name]: (e.target as HTMLInputElement).checked
      })
    } else {
      setFormData({
        ...formData,
        [name]: value
      })
    }
  }

  async function addDetailImage() {
    const url = (await promptDialog({ message: t('seller.detailImageUrlPrompt'), prompt: {} }))
    if (url && url.trim()) {
      setFormData({
        ...formData,
        detail_images: [...formData.detail_images, url.trim()]
      })
    }
  }

  function removeDetailImage(index: number) {
    setFormData({
      ...formData,
      detail_images: formData.detail_images.filter((_, i) => i !== index)
    })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <BrandLoader />
      </div>
    )
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Package className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <p className="text-gray-600">{t('common.productNotFound')}</p>
          <Button
            onClick={() => navigate('/seller/products')}
            className="ur-btn ur-btn-md ur-btn-primary mt-4"
          >
            {t('common.backToList')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <SellerLayout title={t('seller.productEdit')}>
      <div className="mx-auto max-w-5xl space-y-6">
        {/* 🛡️ 2026-04-22 배치 132: SellerLayout 으로 전환 */}
        <DashboardPageHeader
          title={t('seller.productEdit')}
          subtitle={t('seller.editProductDesc')}
          icon={<Package className="h-5 w-5" />}
          actions={
            <>
              <button
                onClick={() => navigate('/seller/products')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{t('seller.backToProductList')}</span>
              </button>
              {/* 💾 2026-09-21 (대표: "변경사항 저장 버튼은 하단이 아닌 위에다가"): 폼 밖에 있지만
                  `form` 속성으로 같은 폼을 제출한다 — 검증·핸들러가 하단 버튼과 **완전히 동일**하다. */}
              <Button
                type="submit"
                form={EDIT_FORM_ID}
                disabled={submitting}
                className="ur-btn ur-btn-primary"
              >
                {submitting ? (
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('common.saving')}
                  </span>
                ) : (
                  t('seller.saveChanges')
                )}
              </Button>
            </>
          }
        />

        {/* Error Message */}
        {error && (
          <div className="mb-6 p-4 bg-white border border-rule rounded-lg">
            <div className="flex items-center gap-2 text-tone-bad">
              <Package className="w-5 h-5" />
              <p>{error}</p>
            </div>
          </div>
        )}{/* 🏨 2026-12-20 현정 보고 — 숙소는 객실·달력·정책이 본론이라 맨 위로(아래 일반 칸은 공통 정보). */}{formData.category === 'stay_voucher' && <Suspense fallback={null}><StayManagePanel productId={Number(id)} /></Suspense>}
        {/* Form */}
        <form id={EDIT_FORM_ID} onSubmit={handleSubmit} className="rounded-[var(--dash-radius,16px)] border border-rule bg-white border p-6 space-y-6">
          {/* Product Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('seller.productName')} <span className="text-tone-bad">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder={t('seller.productNamePlaceholderForm')}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-brand"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('seller.productDescription')}
            </label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleChange}
              placeholder={t('seller.descriptionPlaceholder')}
              rows={4}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-brand"
            />
          </div>

          {/* Price & Stock — 정가 칸 포함(파일크기 래칫 때문에 별도 파일) */}
          <PriceStockFields
            price={formData.price}
            originalPrice={formData.original_price}
            stock={formData.stock}
            margin={isVoucherCategory(formData.category)}
            onChange={handleChange}
          />

          {/* 라이브 전용 특가 */}
          <div className="p-4 bg-white border border-rule rounded-xl">
            <div className="flex items-center gap-2 mb-3">
              <input
                type="checkbox"
                id="live_price_enabled"
                checked={formData.live_price_enabled}
                onChange={e => setFormData({ ...formData, live_price_enabled: e.target.checked })}
                className="rounded border-rule text-tone-warn"
              />
              <label htmlFor="live_price_enabled" className="text-sm font-semibold text-tone-warn">
                {t('seller.liveOnly')}
              </label>
              <span className="text-xs text-tone-warn bg-tone-warn-bg px-2 py-0.5 rounded-full">{t('seller.liveOnlyDuring')}</span>
            </div>
            {formData.live_price_enabled && (
              <div>
                <input
                  type="number"
                  name="live_only_price"
                  value={formData.live_only_price}
                  onChange={handleChange}
                  placeholder={t('seller.liveOnlyPricePlaceholder')}
                  min="0"
                  className="w-full px-3 py-2 border border-rule rounded-lg text-gray-900 focus:ring-2 focus:ring-orange-500 bg-white"
                />
                <p className="text-xs text-tone-warn mt-1">{t('seller.liveOnlyPriceDesc')}</p>
              </div>
            )}
          </div>
          <ProductPhotoField
            category={formData.category}
            photos={formData.photos}
            imageUrl={formData.image_url}
            onPhotos={(next) => setFormData({ ...formData, photos: next, image_url: next[0] || '' })}
            onImageUrl={(url) => setFormData({ ...formData, image_url: url })}
          />
          <ProductShortsField productId={id ? Number(id) : undefined} />

          {/* Category Selection */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('common.category')} <span className="text-tone-bad">*</span>
            </label>
            <Select
              name="category"
              value={formData.category}
              onChange={handleChange}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-brand"
            >
              <option value="fashion">{t('common.fashion')}</option>
              <option value="beauty">{t('common.beauty')}</option>
              <option value="food">{t('common.food')}</option>
              <option value="electronics">{t('common.electronics')}</option>
              <option value="lifestyle">{t('common.lifestyle')}</option>
              {/* 🐛 2026-08-22: 이용권이 `meal_voucher` 하나뿐이라, 뷰티/숙박/기타 이용권을 열면
                  select 에 **일치하는 option 이 없어** 빈칸으로 보였다. 그 상태에서 다른 값을
                  한 번만 건드리면 카테고리가 조용히 바뀐다(= 소비자 피드에서 사라진다). */}
              <option value="meal_voucher">식사 이용권</option>
              <option value="beauty_voucher">뷰티 이용권</option>
              <option value="stay_voucher">숙박 이용권</option>
              <option value="home_voucher">생활 이용권 (이사·청소)</option>
              <option value="etc_voucher">기타 이용권</option>
              {/* 레거시 카테고리 — 기존 상품이 갖고 있으면 그대로 보이게(정규화는 서버 SSOT 담당). */}
              {LEGACY_VOUCHER_OPTIONS.filter((o) => o.value === formData.category).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </div>

          {/* 이용권 전용 필드 — 🐛 2026-08-22 대표 "1인당 이용권 구매 갯수를 셀러가 설정할 수
              있도록". 실제 결함은 **이용권 4종 중 식사 하나에서만** 이 블록이 뜬 것이었다.
              그래서 뷰티/숙박/기타 이용권은 1인당 한도를 처음부터 끝까지 설정할 수 없었다.
              (서버는 원래 카테고리를 안 가린다 — 막고 있던 건 이 화면뿐이었다.) */}
          {formData.category === 'home_voucher' && <LifeSubcatPicker value={formData.life_subcat} onChange={(v) => setFormData((f) => ({ ...f, life_subcat: v }))} />}
          {isVoucherCategory(formData.category) && (
            <><VoucherFields formData={formData} onChange={handleChange} />
              {/* 💰 2026-09-05: 등록 화면에만 있던 소개비 레버를 관리 화면에도. */}
              <PromoRateField promoPct={formData.promo_pct} price={Number(formData.price) || 0} category={formData.category}
                onChange={(pct) => setFormData(prev => ({ ...prev, promo_pct: pct }))} /></>
          )}

          {/* Product Type Selection */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-3">
              {t('seller.productType')} <span className="text-tone-bad">*</span>
            </label>
            <div className="space-y-3">
              <label className={`flex items-start gap-3 p-4 border-2 rounded-lg cursor-pointer transition-all hover:bg-gray-50 ${formData.product_type === 'live' ? 'border-brand bg-brand-tint' : 'border-gray-200'}`}>
                <input
                  type="radio"
                  name="product_type"
                  value="live"
                  checked={formData.product_type === 'live'}
                  onChange={handleChange}
                  className="mt-1 w-4 h-4 text-gray-700"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <Play className="w-5 h-5 text-tone-bad" />
                    <span className="font-semibold text-gray-900">{t('seller.liveOnlyProduct')}</span>
                  </div>
                  <p className="text-sm text-gray-600 mt-1">
                    {t('seller.liveOnlyProductDesc')}
                  </p>
                </div>
              </label>

              <label className={`flex items-start gap-3 p-4 border-2 rounded-lg cursor-pointer transition-all hover:bg-gray-50 ${formData.product_type === 'featured' ? 'border-brand bg-brand-tint' : 'border-gray-200'}`}>
                <input
                  type="radio"
                  name="product_type"
                  value="featured"
                  checked={formData.product_type === 'featured'}
                  onChange={handleChange}
                  className="mt-1 w-4 h-4 text-gray-700"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <Package className="w-5 h-5 text-gray-700" />
                    <span className="font-semibold text-gray-900">{t('seller.featuredProduct')}</span>
                  </div>
                  <p className="text-sm text-gray-600 mt-1">
                    {t('seller.featuredProductDesc')}
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Detail Images */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium text-gray-700">{t('seller.productDetailImages')}</label>
              <Button type="button" onClick={addDetailImage} className="ur-btn ur-btn-sm ur-btn-primary">
                {t('seller.addImage')}
              </Button>
            </div>
            
            {formData.detail_images.length > 0 ? (
              <div className="space-y-3">
                {formData.detail_images.map((imageUrl, index) => (
                  <div key={index} className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
                    <div className="w-24 h-24 bg-gray-200 rounded overflow-hidden flex-shrink-0">
                      <img
                        src={imageUrl}
                        alt={`${t('seller.detailImage')} ${index + 1}`}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://via.placeholder.com/96'
                        }}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-gray-500 mb-1">{t('seller.imageIndex', { index: index + 1 })}</p>
                      <p className="text-sm text-gray-700 break-all">{imageUrl}</p>
                    </div>
                    <Button
                      type="button"
                      onClick={() => removeDetailImage(index)}
                      className="ur-btn ur-btn-sm ur-btn-danger flex-shrink-0"
                    >
                      {t('common.delete')}
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 bg-gray-50 rounded-lg border border-dashed border-gray-300 text-center">
                <ImageIcon className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                <p className="text-sm text-gray-500">{t('seller.noDetailImages')}</p>
                <p className="text-xs text-gray-400 mt-1">{t('seller.addDetailImageGuide')}</p>
              </div>
            )}
            <p className="text-xs text-gray-500 mt-2">
              {t('seller.detailImageTip')}
            </p>
          </div>

          {/* Live Stream Selection */}
          {liveStreams.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('seller.liveStreamLink')}
              </label>
              <div className="relative">
                <Play className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <Select
                  name="live_stream_id"
                  value={formData.live_stream_id}
                  onChange={handleChange}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-brand appearance-none bg-white"
                >
                  <option value="">{t('seller.selectLiveStream')}</option>
                  {liveStreams.map((stream) => (
                    <option key={stream.id} value={stream.id}>
                      {stream.title} ({stream.status === 'live' ? 'LIVE' : stream.status === 'scheduled' ? t('common.scheduled') : t('common.ended')})
                    </option>
                  ))}
                </Select>
              </div>
              <p className="text-xs text-gray-500 mt-1">{t('seller.selectLiveStreamDesc')}</p>
            </div>
          )}

          {/* Active Status */}
          <div>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                name="is_active"
                checked={formData.is_active}
                onChange={handleChange}
                className="w-5 h-5 text-gray-700 border-gray-300 rounded focus:ring-blue-500"
              />
              <div>
                <p className="text-sm font-medium text-gray-700">{t('seller.productActivate')}</p>
                <p className="text-xs text-gray-500">{t('seller.productActivateDesc')}</p>
              </div>
            </label>
          </div>

          {/* Product Options — 🎫 이용권·숙소엔 색상·사이즈 옵션이 없다(2026-12-20 현정 보고). 이미 옵션이 있는 옛 상품은 그대로 보인다. */}
          {(!isVoucherCategory(formData.category) || productOptions.length > 0) && <div className="bg-white p-6 rounded-lg border border-gray-200">
            <ProductOptionForm
              options={productOptions}
              onChange={setProductOptions}
              disabled={submitting}
            />
          </div>}

          {/* Help Text */}
          <div className="pt-4 border-t">
            <div className="flex items-start gap-2 text-sm text-gray-600">
              <FileText className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <div>
                <p className="font-medium mb-1">{t('common.notices')}</p>
                <ul className="list-disc list-inside space-y-1 text-xs">
                  <li>{t('seller.productNameRequired')}</li>
                  <li>{t('seller.changesAppliedImmediately')}</li>
                  <li>{t('seller.inactiveProductHidden')}</li>
                </ul>
              </div>
            </div>
          </div>
        </form>{id && isShippingDealProduct({ category: formData.category }) && <div className="mt-6"><Suspense fallback={null}><ShippingDealPanel productId={Number(id)} listPrice={Number(formData.price) || 0} /></Suspense></div>}{id && <div className="mt-6"><Suspense fallback={null}><SearchVisibilityPanel productId={Number(id)} /></Suspense></div>}
      </div>
    </SellerLayout>
  )
}
