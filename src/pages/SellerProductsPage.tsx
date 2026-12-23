import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { Navigate, useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { isVoucherCategory } from '@/shared/constants/voucher-categories'
import { toast } from '@/hooks/useToast'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import SellerLayout from '@/components/SellerLayout'
import SellerProductTabs from '@/components/seller/SellerProductTabs'
import { DashboardPageHeader, DashboardActions, DashboardEmptyState, DashboardLoading } from '@/components/dashboard'
import { getSellerId } from '@/lib/seller-auth'
import { Download, Edit, Eye, EyeOff, Loader2, Package, Plus, ShoppingBag, Ticket, Trash2, Upload, Zap } from 'lucide-react'
import { downloadSellerTemplate } from '@/utils/product-template'
import ProductRow from './seller-products/ProductRow'
import BulkUploadModal from '@/components/BulkUploadModal'
import { formatNumber } from '@/utils/format'
import { confirmDialog } from '@/components/ui/confirm-dialog'

interface Product {
  id: number
  name: string
  description: string
  price: number
  stock: number
  image_url: string
  is_active: boolean
  category?: string
  created_at: string
}

export default function SellerProductsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState<number | null>(null)
  const [showBulkUpload, setShowBulkUpload] = useState(false)
  // 🔗 2026-07-02 (대표 #2 — 온라인 상품 판매 ↔ 이용권 철저 분리): '내 상품' 안에서 종류 구분.
  // 🎟️ 2026-12-21 — 고르기 전엔 **가진 쪽**을 보여 준다. 이용권만 있는 매장이 '등록된 상품이 없습니다' 부터 보던 것을 고쳤다(미리보기 실측).
  const { data: hasMall = false, isFetched: mallKnown } = useApiQuery<boolean>(['seller', 'gb-mall'], '/api/seller/gb/mall', { select: (r: any) => !!r?.linked })
  const [myKind, setMyKind] = useState<'product' | 'voucher' | null>(null)
  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 Promise.allSettled → useApiQuery 2개(transform 은 select 에서).
  const productsQ = useApiQuery<Product[]>(['seller', 'products-mine'], '/api/seller/products', {
    select: (r: any) => (r?.success ? (r.data || []).filter((p: Product & { is_supply_product?: boolean }) => !p.is_supply_product) : []),
  })
  // 🧨 2026-12-14: '공급 상품' 탭 제거 — 도매몰 철거(2026-10-11)로 그 탭이 부르던 도매 상품 API 가 404 였다(라이브 실측).
  const products = productsQ.data ?? []
  // 🔗 2026-07-02 (#2): 온라인 상품(쇼핑몰) vs 이용권(오프라인 카테고리) 분리 — SSOT isVoucherCategory.
  const myOnline = products.filter(p => !isVoucherCategory(p.category || ''))
  const myVouchers = products.filter(p => isVoucherCategory(p.category || ''))
  const kind: 'product' | 'voucher' = myKind ?? (myOnline.length === 0 && myVouchers.length > 0 ? 'voucher' : 'product')
  const displayList = kind === 'voucher' ? myVouchers : myOnline
  const loading = productsQ.isLoading
  const error = productsQ.isError ? t('seller.productListLoadFailed') : ''
  const loadProducts = () => { productsQ.refetch() }

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 바꿨으면 true. 🧹 2026-12-23: 확인 창은 **멈출 때만** — 다시 파는 데 한 번 더 물을 이유가 없다. */
  async function handleToggleActive(productId: number, currentStatus: boolean): Promise<boolean> {
    if (currentStatus && !(await confirmDialog(t('seller.confirmToggleActive', { status: t('seller.toggleDeactivate') })))) {
      return false
    }

    try {
      const sessionToken = localStorage.getItem('seller_token')
      

      // 🛡️ 2026-07-02 (쇼핑 전수조사): 서버 허용 status 는 ACTIVE/SOLD_OUT/HIDDEN/DELETED — 'PAUSED'
      //   는 400 이었음. 비활성화 = HIDDEN(일시중지, 재활성화 가능), 활성화 = ACTIVE.
      const response = await api.put(
        `/api/seller/products/${productId}`,
        { is_active: !currentStatus, status: !currentStatus ? 'ACTIVE' : 'HIDDEN' },
        { headers: { 'Authorization': `Bearer ${sessionToken}` } }
      )

      if (response.data.success) {
        toast.success(t('seller.productStatusChanged'))
        loadProducts()
        return true
      }
    } catch (error: unknown) {
      if (import.meta.env.DEV) console.error('Failed to toggle product:', error)
      const axiosErr = error as { response?: { data?: { error?: string } } }
      toast.error(axiosErr.response?.data?.error || t('seller.productStatusChangeFailed'))
    }
    return false
  }

  async function handleDelete(productId: number) {
    if (!(await confirmDialog({ message: t('seller.confirmDeleteProduct'), danger: true }))) {
      return
    }

    setDeleting(productId)

    try {
      const sessionToken = localStorage.getItem('seller_token')
      

      const response = await api.delete(`/api/seller/products/${productId}`, {
        headers: { 'Authorization': `Bearer ${sessionToken}` }
      })

      if (response.data.success) {
        toast.success(t('seller.productDeleted'))
        loadProducts()
      }
    } catch (error: unknown) {
      if (import.meta.env.DEV) console.error('Failed to delete product:', error)
      const axiosErr = error as { response?: { data?: { error?: string } } }
      toast.error(axiosErr.response?.data?.error || t('seller.productDeleteFailed'))
    } finally {
      setDeleting(null)
    }
  }

  function formatPrice(price: number) {
    return formatNumber(price)
  }

  // 🎟️ 2026-12-23: 이용권만 파는 가게에는 '상품' 목록이 '이용권' 목록과 똑같은 것을 다른 모양으로 한 번 더 보여 줬다.
  //   물건(택배 상품)이 하나도 없고 몰도 없으면 이용권 화면 하나로 간다.
  if (productsQ.isSuccess && mallKnown && !hasMall && myOnline.length === 0 && myVouchers.length > 0) return <Navigate to="/seller/group-buy" replace />

  return (
    <SellerLayout title={t('seller.nav.products')}>
      <SellerProductTabs />
      <div className="mx-auto max-w-5xl">
        {/* 🛡️ 2026-04-22 배치 127: 디자인 시스템 적용 */}
        {/* 🎛️ 2026-08-31 (대표 — "버튼 배치가 중구난방이고 체계적이지 않다"): 액션 체계 적용.
            이전: [대량등록 양식 다운로드(에메랄드 아웃라인)] [대량등록(오렌지 아웃라인)]
                  [빠른 공구(검정 solid)] [상품 등록(검정 solid)] — 넷이 두 줄로 흩어져 있었다.
              ⓐ 에메랄드·오렌지는 **아무 뜻도 없다**(성공도 경고도 아닌 장식색).
                 색을 장식으로 쓰면 진짜 신호(빨강=위험)가 안 보인다.
              ⓑ **검정이 둘**이라 무엇이 주 행동인지 화면이 말하지 못했다.
            ⇒ 주 1개(상품 등록) · 나머지는 ⋯ 로 접는다(빠른 공구도 2026-12-23 에 ⋯ 로).
               대량등록은 쓰는 사람만 쓴다 — 늘 보일 이유가 없다.
            제목도 뺐다: 상단바 "상품 관리" · 탭 "상품 관리" · 제목 "상품 관리" 로 **세 번**이었다. */}
        <DashboardPageHeader
          actions={
            <DashboardActions
              primary={
                <Button
                  onClick={() => navigate('/seller/products/new')}
                  className="ur-btn ur-btn-md ur-btn-primary"
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  <span>{t('seller.addProduct')}</span>
                </Button>
              }
              overflow={[
                /* ⚡ 3분 등록 진입점 — 이 링크가 없으면 `/seller/products/quick` 은 아무도 못 찾는 죽은 페이지다. */
                //   🏪 2026-12-23 공구 전용 가게(몰)가 연결된 매장에만 — 아닌 매장은 눌러도 "가게가 연결되지 않았어요" 로 끝났다.
                ...(hasMall ? [{ label: '빠른 공구', onClick: () => navigate('/seller/products/quick'), icon: <Zap className="h-4 w-4" /> }] : []),
                { label: t('seller.bulkUpload'), onClick: () => setShowBulkUpload(true), icon: <Upload className="h-4 w-4" /> },
                { label: t('seller.bulkTemplateDownload'), onClick: downloadSellerTemplate, icon: <Download className="h-4 w-4" /> },
              ]}
            />
          }
        />

        {/* 🗑️ 2026-06-26 (대표 — '의미 없음'): 셀러 트래킹 링크(/browse?seller=) 제거 — 쇼핑 숨김 + 유어샵(/u/{handle})이 정식 공유 경로. */}

        {/* Error Message */}
        {error && (
          <div className="mb-6 rounded-[var(--dash-radius,16px)] border border-rule bg-white p-4">
            <div className="flex items-center gap-2 text-tone-bad">
              <Trash2 className="h-5 w-5" />
              <p className="text-sm font-medium">{error}</p>
            </div>
            <button onClick={() => window.location.reload()} className="ur-btn ur-btn-md ur-btn-primary mt-3">
              {t('seller.retryButton')}
            </button>
          </div>
        )}

        {/* 🔗 2026-07-02 (대표 #2 — 온라인 상품 ↔ 이용권 철저 분리): '내 상품' 종류 서브탭.
            온라인 상품(쇼핑몰)이 주인공, 이용권은 부가 채널로 명확히 구분.
            2026-12-21: 한쪽이 0개면 고를 것이 없으니 구분 칸을 안 그린다(가진 쪽이 바로 보인다). */}
        {myOnline.length > 0 && myVouchers.length > 0 && (
          <div className="mb-4 inline-flex gap-1 rounded-xl border border-gray-200 bg-white p-1">
            <button
              onClick={() => setMyKind('product')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                kind === 'product' ? 'bg-brand-tint text-brand-text' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              <ShoppingBag className="w-4 h-4 inline-block align-[-3px] mr-1" aria-hidden="true" />{t('seller.onlineProductsTab', { defaultValue: '온라인 상품' })} <span className="ml-1 opacity-70">{myOnline.length}</span>
            </button>
            <button
              onClick={() => setMyKind('voucher')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                kind === 'voucher' ? 'bg-brand-tint text-brand-text' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              <Ticket className="w-4 h-4 inline-block align-[-3px] mr-1" aria-hidden="true" />{t('seller.vouchersTab', { defaultValue: '이용권' })} <span className="ml-1 opacity-70">{myVouchers.length}</span>
            </button>
          </div>
        )}

        {/* Loading */}
        {loading ? (
          <DashboardLoading variant="skeleton" rows={4} />
        ) : (
          /* Products List */
          <div>
            {displayList.length === 0 ? (
              <DashboardEmptyState
                icon={<Package className="h-7 w-7" />}
                title={t('seller.noProductsRegistered')}
                action={
                  <Button
                    onClick={() => navigate('/seller/products/new')}
                    className="ur-btn ur-btn-md ur-btn-primary"
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    {t('seller.firstProductRegister')}
                  </Button>
                }
              />
            ) : (
              <>
                {/* Desktop Table View - Hidden on mobile */}
                <div className="hidden lg:block rounded-[var(--dash-radius,16px)] border border-rule bg-white border overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50 border-b">
                      <tr>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500">{t('common.image')}</th>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500">{t('seller.productName')}</th>
            <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">{t('common.price')}</th>
            <th className="px-6 py-3 text-center text-xs font-medium text-gray-500">{t('common.stock')}</th>
            <th className="px-6 py-3 text-center text-xs font-medium text-gray-500">{t('common.status')}</th>
            <th className="px-6 py-3 text-center text-xs font-medium text-gray-500">{t('seller.actionColumn')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {displayList.map((product) => (
                        <tr key={product.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4">
                            <div className="w-16 h-16 bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center">
                              {product.image_url && product.image_url.trim() !== '' ? (
                                <img
                                  src={product.image_url}
                                  alt={product.name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = 'none'
                                  }}
                                />
                              ) : null}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div>
                              <p className="text-sm font-medium text-gray-900">{product.name}</p>
                              <p className="text-xs text-gray-500 line-clamp-1 mt-1">{product.description || t('seller.noDescription')}</p>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm text-right text-gray-900 font-medium">
                            {formatPrice(product.price)}{t('common.won')}
                          </td>
                          <td className="px-6 py-4 text-center">
                            <Badge className={product.stock > 0 ? 'bg-white text-tone-ok border-rule' : 'bg-white text-tone-bad border-rule'}>
                              {product.stock > 0 ? `${product.stock}${t('common.count')}` : t('seller.soldOut')}
                            </Badge>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <button
                              onClick={() => handleToggleActive(product.id, product.is_active)}
                              className="inline-flex items-center gap-1"
                            >
                              {product.is_active ? (
                                <Badge className="bg-white text-gray-700 border-rule cursor-pointer hover:bg-gray-100">
                                  <Eye className="w-3 h-3 mr-1" />
                                  {t('seller.onSale')}
                                </Badge>
                              ) : (
                                <Badge className="bg-gray-100 text-gray-800 border-gray-200 cursor-pointer hover:bg-gray-200">
                                  <EyeOff className="w-3 h-3 mr-1" />
                                  {t('seller.inactiveStatus')}
                                </Badge>
                              )}
                            </button>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => navigate(`/seller/products/${product.id}/edit`)}
                                className="text-gray-700 hover:text-gray-700 transition-colors p-1"
                                title={t('common.edit')}
                              >
                                <Edit className="w-5 h-5" />
                              </button>
                              <button
                                onClick={() => handleDelete(product.id)}
                                disabled={deleting === product.id}
                                className="text-tone-bad hover:text-tone-bad transition-colors p-1 disabled:opacity-50"
                                title={t('common.delete')}
                              >
                                {deleting === product.id ? (
                                  <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-5 h-5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="lg:hidden rounded-[var(--dash-radius,16px)] border border-rule bg-white px-4">
                  {displayList.map((product) => (
                    <ProductRow key={product.id} product={product}
                      onEdit={() => navigate(`/seller/products/${product.id}/edit`)}
                      onToggle={() => handleToggleActive(product.id, product.is_active)} />
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
      <BulkUploadModal
        open={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
        tokenKey="seller_token"
        onSuccess={loadProducts}
      />
    </SellerLayout>
  )
}
