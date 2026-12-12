import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatNumber } from '@/utils/format'
import { priceDisplay } from '@/shared/price-display'

interface ProductHeaderProps {
  name: string;
  price: number;
  originalPrice?: number;
  discountRate?: number;
  sellerName?: string;
  sellerId?: number | string;
  soldCount?: number;
  /** 📦 2026-12-12 가격 바로 위 한 줄(배송 공구 특가 · 남은 시간). 없으면 안 그린다. */
  priceNote?: ReactNode;
  reviewCount?: number;
  avgRating?: number;
}

export function ProductHeader({ name, price, originalPrice, discountRate, sellerName, sellerId, soldCount, reviewCount, avgRating, priceNote }: ProductHeaderProps) {
  const formatPrice = (p: number) => new Intl.NumberFormat('ko-KR').format(p)
  // 💸 2026-10-14: 할인율 규칙 사본 제거 — SSOT 경유(결과 동일, 갈릴 수가 없어진다).
  const { showOriginal: hasDiscount, discount: displayDiscount, originalPrice: strikePrice } = priceDisplay({ price, original_price: originalPrice, discount_rate: discountRate })

  return (
    <>
      {/* v4 Brand strip */}
      {sellerName && (
        <div className="flex items-center justify-between px-5 pt-5 pb-4">
          <div className="flex items-center gap-2">
            <div className="rounded-full flex items-center justify-center w-9 h-9 bg-brand-tint border border-rule">
              <span className="text-[13px] font-medium text-brand-text">{sellerName.charAt(0)}</span>
            </div>
            <div>
              {sellerId ? (
                <Link to={`/s/${sellerId}`} className="text-[13px] font-medium text-gray-900 dark:text-white hover:underline">{sellerName}</Link>
              ) : (
                <p className="text-[13px] font-medium text-gray-900 dark:text-white">{sellerName}</p>
              )}
              <p className="text-[12px] text-gray-400 dark:text-gray-500">브랜드</p>
            </div>
          </div>
          {/* 🧭 2026-06-22: dead '팔로우' 버튼 제거(onClick·팔로우 API 없음) — 셀러명 링크로 스토어 진입. */}
          {sellerId && (
            <Link to={`/s/${sellerId}`} className="rounded-full px-3 py-2 border border-gray-300 dark:border-[#2C2F35] text-[12px] font-medium text-gray-700 dark:text-gray-200 active:scale-95 transition-transform">
              스토어
            </Link>
          )}
        </div>
      )}

      <div className="h-px bg-gray-100 dark:bg-[#1D1F29]" />

      {/* v4 Product info */}
      <section className="px-5 pt-5 pb-6">
        <p className="text-[13px] text-gray-900 dark:text-white leading-relaxed line-clamp-2">{name}</p>

        {/* Rating + stats */}
        {(reviewCount || soldCount) && (
          <div className="flex items-center gap-2 mt-2">
            {avgRating && (
              <>
                <span className="text-yellow-500 text-[12px]">★</span>
                <span className="text-[12px] font-medium text-gray-900 dark:text-white">{avgRating.toFixed(1)}</span>
              </>
            )}
            <span className="text-[12px] text-gray-400 dark:text-gray-500">
              {reviewCount ? `· 리뷰 ${formatNumber(reviewCount)}` : ''}
              {soldCount ? ` · ${formatNumber(soldCount)}명 구매` : ''}
            </span>
          </div>
        )}

        {priceNote && <div className="mt-5">{priceNote}</div>}
        {/* v4 Price cluster */}
        <div className={`flex items-baseline gap-2 ${priceNote ? 'mt-1' : 'mt-5'}`}>
          {/* 🔴 할인율은 `text-sale`(SSOT) — `red-500`(#EF4444)은 다크 값이 없어 다크 카드 위에서
              대비가 무너진다(2026-09 `--sale` 토큰이 생긴 이유가 정확히 그 사고다). */}
          {displayDiscount > 0 && (
            <span className="text-[24px] font-bold text-sale">{displayDiscount}%</span>
          )}
          <span className="text-[28px] font-bold text-gray-900 dark:text-white" style={{ letterSpacing: '-0.03em' }}>
            {formatPrice(price)}
          </span>
          <span className="text-[15px] text-gray-900 dark:text-white">원</span>
        </div>

        {hasDiscount && (
          <p className="text-[12px] text-gray-400 dark:text-gray-500 line-through mt-1">{formatPrice(strikePrice)}원</p>
        )}
      </section>
    </>
  )
}
