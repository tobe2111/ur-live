/**
 * 🔎 검색 결과 목록 — 폰은 이용권 줄, PC 는 홈과 같은 사진 카드, 교환권은 교환권 카드 (2026-12-24 대표 "모두 고쳐서 배포").
 *   종전 PC 는 폰 줄을 그대로 늘여 오른쪽이 통째로 비었다. 교환권은 이용권 줄로 그려 "주소 미등록 · 50,000원" 이라고 말했다(교환권은 딜이다).
 *   첫 화면은 워커가 같은 모양으로 먼저 그린다(`worker/utils/search-first-screen.ts`): 폰 = 줄, PC = 카드. 교환권은 안 그린다.
 */
import { lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import RestaurantRow from '@/pages/restaurant-map/RestaurantRow'
import { usePrefetchMapDetail } from '@/pages/restaurant-map/prefetch-detail'
import GroupBuyFeedCard from '@/pages/main-home/GroupBuyFeedCard'
import { detailHref } from '@/shared/product-flow'
import { FEED_PC_GRID } from '@/shared/deal-card-grid'
import { HOME_CARD_IMG_WIDTH_LG, HOME_CARD_LG_QUERY } from '@/shared/home-card-image'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { SR_CLS } from '@/shared/search-page'

const VoucherCard = lazy(() => import('@/pages/vouchers/shared').then((m) => ({ default: m.VoucherCard })))

export interface SearchProduct {
  id: number
  name: string
  price: number
  original_price: number
  discount_rate: number
  image_url: string
  deal_only?: number
  category?: string
  brand_name?: string | null
  sold_count?: number
  restaurant_name?: string
  restaurant_address?: string
  restaurant_phone?: string
  restaurant_lat?: number
  restaurant_lng?: number
  avg_rating?: number
  dominant_color?: string | null
}

export default function SearchResultList({ products, exchange = false, motion = true }: { products: SearchProduct[]; exchange?: boolean; motion?: boolean }) {
  const navigate = useNavigate()
  const prefetchDetail = usePrefetchMapDetail() // 🧭 2026-10-15: 손가락이 닿은 순간 상세를 데운다(지도와 같은 훅)
  const pc = useMediaQuery(HOME_CARD_LG_QUERY)
  if (exchange) return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <div className={SR_CLS.exchangeGrid}>{products.map((p, i) => <VoucherCard key={p.id} p={p} aboveFold={i < 4} />)}</div>
    </Suspense>
  )
  if (pc) return (
    <div className={FEED_PC_GRID}>
      {products.map((p, i) => <GroupBuyFeedCard key={p.id} p={p} aboveFold={i < 4} imgWidth={HOME_CARD_IMG_WIDTH_LG} />)}
    </div>
  )
  /* 🎫 2026-09-03 (대표 — "이용권 UI 가 원래 쓰는 것대로 안 나오네. 5줄짜리 말이야"): 지도 목록과 **같은 행 컴포넌트**.
     검색엔 위치가 없으므로 `userLoc=null`(거리 미표시), 선택 개념도 없어 `isSelected=false`. */
  return (
    <div className={`${SR_CLS.list}${motion ? ` ${SR_CLS.listMotion}` : ''}`}>
      {products.map((product) => (
        <RestaurantRow
          key={product.id}
          r={{
            id: product.id,
            name: product.name,
            restaurant_name: product.restaurant_name || '',
            restaurant_address: product.restaurant_address || '',
            restaurant_phone: product.restaurant_phone || '',
            restaurant_lat: product.restaurant_lat ?? 0,
            restaurant_lng: product.restaurant_lng ?? 0,
            price: product.price,
            original_price: product.original_price,
            image_url: product.image_url,
            discount_rate: product.discount_rate ?? null,
            rating: product.avg_rating ?? 0,
            category: product.category,
          }}
          isSelected={false}
          userLoc={null}
          onSelect={(r) => navigate(detailHref(r))}
          onIntent={prefetchDetail}
        />
      ))}
    </div>
  )
}
