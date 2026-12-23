import { Link } from 'react-router-dom'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber } from '@/utils/format'
import { stripStorePrefix } from '@/utils/deal-title'
import { priceDisplay } from '@/shared/price-display'
import { canonicalDetailPath } from '@/shared/product-flow'
import type { Product } from '@/pages/main-home/types'
import { usePopularDeals } from './usePopularDeals'

/**
 * 🏨 PC 홈 · 숙소 큰 칸 (2026-12-24 대표 확정 "시안 1") — 첫 섹션 바로 아래, 큰 사진 하나 + 가격 + "날짜 고르기".
 *
 * 숙소는 지금 파는 것 중 인기순 첫 번째다. 이름을 코드에 박지 않는다 — 내려가면 다음 숙소가 서고, 없으면 칸이 없다.
 * 자료는 지역 타일과 같은 인기 목록(`usePopularDeals`)이라 요청이 늘지 않는다.
 * 받는 동안은 같은 높이의 자리를 세운다(아래 섹션이 안 밀린다).
 */
type StayRow = Product & { restaurant_name?: string | null; current_price?: number | null }
const GRID = 'grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-8 lg:gap-12 items-center'
const PHOTO = 'block overflow-hidden rounded-2xl aspect-[19/12] bg-gray-100 dark:bg-white/[0.06]'

export default function PcStayFeature() {
  const { data, isLoading } = usePopularDeals()
  if (isLoading) return <div className={GRID} aria-hidden="true"><span className={PHOTO} /></div>
  const p = data?.find((d) => d.category === 'stay_voucher' && !!d.image_url) as StayRow | undefined
  if (!p) return null
  const to = canonicalDetailPath(p) ?? `/stays/${p.id}`
  const pd = priceDisplay({ ...p, price: p.current_price ?? p.price })
  return (
    <section aria-labelledby="pc-stay-feature" className={GRID}>
      <Link to={to} tabIndex={-1} aria-hidden="true" className={PHOTO}>
        <img src={cfImage(p.image_url, { width: 1100, quality: 76 }) || p.image_url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover"
          onError={(e) => cfImageOnError(e.currentTarget, p.image_url)} />
      </Link>
      <div className="min-w-0">
        {p.restaurant_name && <p className="text-[15px] text-gray-500 dark:text-gray-400">{p.restaurant_name}</p>}
        <h2 id="pc-stay-feature" className="mt-1 text-[28px] lg:text-[34px] font-semibold leading-[1.3] tracking-[-.03em] text-gray-900 dark:text-white [word-break:keep-all]">
          {stripStorePrefix(p.name, p.restaurant_name)}
        </h2>
        <p className="mt-5 text-[24px] font-bold tabular-nums text-gray-900 dark:text-white">
          {pd.discount > 0 && <span className="text-sale">{pd.discount}% </span>}
          {formatNumber(pd.price)}원<span className="text-[16px] font-medium text-gray-500 dark:text-gray-400">/1박~</span>
          {pd.showOriginal && <s className="ml-2 text-[13px] font-normal text-gray-400 dark:text-gray-500">{formatNumber(pd.originalPrice)}원</s>}
        </p>
        <p className="mt-1 text-[15px] text-gray-500 dark:text-gray-400">날짜에 따라 값이 달라요</p>
        <Link to={to} className="mt-8 inline-flex h-12 items-center rounded-xl bg-brand px-8 text-[16px] font-bold text-white hover:bg-brand/90 transition-colors">날짜 고르기</Link>
      </div>
    </section>
  )
}
