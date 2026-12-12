/**
 * 📦 배송 공구 한 줄 — 사진 · 판매자 · 이름 · 할인율 · 공구가 · 정가 · 남은 시간.
 *   🎫 디자인 시스템: 평면 목록(테두리·그림자 0), 강조는 할인율(빨강 = 가격 이득 축)과 남은 시간(브랜드 블루) 둘뿐.
 */
import { Link } from 'react-router-dom'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber } from '@/utils/format'
import { remainingLabel } from '@/shared/shipping-deals'
import { parseUTCDate } from '@/utils/date'

export interface ShippingDeal {
  product_id: number
  name: string
  image_url: string | null
  seller_name: string | null
  price: number
  list_price: number
  original_price: number
  discount_pct: number
  sold_count: number
  start_at: string | null
  deadline: string | null
  sold_out: boolean
}

function startLabel(iso: string | null): string {
  if (!iso) return '곧 시작'
  const d = parseUTCDate(iso)
  if (Number.isNaN(d.getTime())) return '곧 시작'
  const kst = new Date(d.getTime() + 9 * 3600_000)
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일 ${kst.getUTCHours()}시 시작`
}

export default function ShippingDealRow({ deal, upcoming = false, nowMs }: { deal: ShippingDeal; upcoming?: boolean; nowMs: number }) {
  const left = upcoming ? startLabel(deal.start_at) : remainingLabel(deal.deadline, nowMs)
  return (
    <Link
      to={`/products/${deal.product_id}`}
      className="flex gap-4 py-4 border-b border-rule last:border-b-0 active:opacity-80"
    >
      <div className="relative w-24 h-24 shrink-0 overflow-hidden rounded-xl bg-gray-100 dark:bg-[#1D1F29]">
        {deal.image_url && (
          <img
            src={cfImage(deal.image_url, { width: 240 })}
            onError={(e) => cfImageOnError(e.currentTarget, deal.image_url)}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
          />
        )}
        {deal.sold_out && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[13px] font-medium text-white">품절</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {deal.seller_name && <p className="text-[12px] text-gray-500 dark:text-gray-400 truncate">{deal.seller_name}</p>}
        <p className="mt-0.5 text-[15px] font-medium text-gray-900 dark:text-white line-clamp-2">{deal.name}</p>
        <div className="mt-1 flex items-baseline gap-1.5">
          {deal.discount_pct > 0 && <span className="text-[16px] font-bold text-sale">{deal.discount_pct}%</span>}
          <span className="text-[16px] font-bold text-gray-900 dark:text-white">{formatNumber(deal.price)}원</span>
          {deal.original_price > deal.price && (
            <span className="text-[12px] text-gray-400 dark:text-gray-500 line-through">{formatNumber(deal.original_price)}원</span>
          )}
        </div>
        <p className="mt-1 text-[12px] text-gray-500 dark:text-gray-400">
          {left && <span className="font-medium text-brand dark:text-[#4D8DF5]">{left}</span>}
          {!upcoming && deal.sold_count > 0 && <span>{left ? ' · ' : ''}{formatNumber(deal.sold_count)}개 구매</span>}
        </p>
      </div>
    </Link>
  )
}
