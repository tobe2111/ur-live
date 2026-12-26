/**
 * 🖥️ 2026-07-18 (교환권 PC 2단 분리): VouchersPage god 파일화 방지 — 공용 교환권 카드/행 + 타입을
 *   별도 파일로 추출(파일크기 래칫 준수). 모바일(VoucherRow)·홈/PC 그리드(VoucherCard)가 공유.
 *   ⚠️ 이미지 속성(width/height/srcSet/lazy/fetchPriority/dominant_color)·React.memo·onLoad 색추출 전부
 *   보존(잠금 로딩 최적화) — 이동만, 로직 byte-불변.
 */
import { memo, useState } from 'react'
import { cardImageAlt } from '@/utils/deal-title'
import { GiftBoxIcon, HomeIcon, BagIcon, StoreIcon, TicketStubIcon } from '@/components/icons/urdeal-icons'
import { useNavigate } from 'react-router-dom'
import { BookOpen, Clapperboard, Coffee, Croissant, Drumstick, Fuel, Gamepad2, HardDrive, IceCreamCone, Music, Pizza, Plug, RadioTower, Sandwich, Shirt, Smartphone, Soup, Sparkle, Utensils, Wrench, type LucideIcon } from 'lucide-react'
import { usePrefetchGroupBuyProduct } from '@/hooks/queries'
import DealRow from '@/components/deal/DealRow'
import { cfImage, cfSrcSet, cfImageOnError } from '@/utils/cf-image'
import { formatNumber } from '@/utils/format'
import { extractDominantColor, reportDominantColor } from '@/utils/dominant-color'
import { priceDisplay } from '@/shared/price-display'
import { VOUCHER_TILE_CLASS, VOUCHER_TILE_IMG_W, VOUCHER_TILE_SIZES, VOUCHER_PAUSED_LABEL, voucherSoldLabel } from '@/shared/voucher-tile'

export interface VoucherProduct {
  id: number
  name: string
  price: number
  original_price?: number
  discount_rate?: number
  image_url?: string
  brand_name?: string | null
  brand_icon_url?: string | null
  category?: string | null
  sold_count?: number
  avg_rating?: number
  review_count?: number
  dominant_color?: string | null
  /** 🔋 지금 못 산다(KT 충전 부족). */
  kt_paused?: boolean
}

// 🛡️ 2026-06-01 (loading): 피드 카드 React.memo — 부모(스크롤 reveal/잔액 등) 재렌더 시 전체 카드
//   재조정 방지. GroupBuyFeedCard/ReelCard 와 동일 패턴. 데이터/SSR/정렬/이미지속성 불변(순수 렌더 래퍼).
//   props 는 p + aboveFold 만(둘 다 스크롤에 불변) → shallow compare 로 카드 재렌더 0.
export const VoucherCard = memo(function VoucherCard({ p, aboveFold }: { p: VoucherProduct; aboveFold: boolean }) {
  const navigate = useNavigate()
  const prefetchProduct = usePrefetchGroupBuyProduct()  // 🚑 2026-07-10: /vouchers/:id 와 동일 키·엔드포인트
  // 💸 2026-10-14: 할인율 규칙 사본 제거 — SSOT 가 `showOriginal`(취소선)과 `discount`(배지)를 함께 정한다.
  const { showOriginal: hasStrike, discount: discountRate } = priceDisplay(p)
  // 🎫 2026-06-21 (대표 요청): 교환권은 리뷰/별점 미표시 — 구매수(소셜 proof)만.
  const soldCount = Number(p.sold_count || 0)
  const soldLabel = soldCount >= 10000
    ? `${(soldCount / 10000).toFixed(1).replace(/\.0$/, '')}만`
    : soldCount >= 1000
    ? `${(soldCount / 1000).toFixed(1).replace(/\.0$/, '')}천`
    : String(soldCount)
  const [cardColor, setCardColor] = useState<string | null>(p.dominant_color || null)
  const [imgError, setImgError] = useState(false)
  return (
    <button
      type="button"
      onClick={() => navigate(`/vouchers/${p.id}`)}
      onMouseEnter={() => prefetchProduct(p.id)}
      onTouchStart={() => prefetchProduct(p.id)}
      onFocus={() => prefetchProduct(p.id)}
      className="ur-cv-card text-left active:scale-[0.98] transition-transform w-full flex flex-col rounded-2xl overflow-hidden"
    >
      {/* 🎨 이미지 영역 — 상세와 동톤(은은한 그라데이션). dominant_color 있으면 로딩 플레이스홀더로(잠금). */}
      <div
        className={`relative aspect-square w-full overflow-hidden bg-gradient-to-b from-[#F7F8FA] to-[#EFF1F4] dark:from-[#15171C] dark:to-[#0F1115]${p.kt_paused ? ` ${VOUCHER_TILE_CLASS.thumbPaused}` : ''}`}
        style={cardColor ? { backgroundColor: cardColor } : undefined}
      >
        {p.image_url && !imgError ? (
          <img
            src={cfImage(p.image_url, { width: 300, format: 'auto' }) || p.image_url}
            srcSet={cfSrcSet(p.image_url, 300) || undefined}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 300px"
            /* 🔎 2026-10-11 SEO: 사진에 붙는 유일한 이름 — 브랜드를 함께 싣는다. */
            alt={cardImageAlt(p.name, p.brand_name)}
            width={300}
            height={300}
            loading={aboveFold ? 'eager' : 'lazy'}
            fetchPriority={aboveFold ? 'high' : 'auto'}
            decoding="async"
            onLoad={(e) => {
              const el = e.currentTarget as HTMLImageElement
              el.style.opacity = '1'
              const color = extractDominantColor(el)
              if (color) {
                if (!cardColor) setCardColor(color)
                if (!p.dominant_color) reportDominantColor(p.id, color)
              }
            }}
            onError={() => setImgError(true)}
            style={{ opacity: aboveFold ? 1 : 0, transition: 'opacity 200ms ease-out' }}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-gray-400 dark:text-gray-400">
            <GiftBoxIcon className="w-10 h-10" />
            {p.brand_name && <span className="text-[12px] font-medium">{p.brand_name}</span>}
          </div>
        )}
      </div>
      {/* 🎨 본문 — 클린 화이트(다크 토글 대응). 잉크 가격 강조 + 뉴트럴 메타. 컴팩트(별점 제거·여백 축소). */}
      <div className="px-2 pt-2 pb-2 flex flex-col flex-1">
        {p.brand_name && (
          <p className="text-[12px] font-medium leading-none mb-1 text-gray-400 dark:text-gray-500">{p.brand_name}</p>
        )}
        <p className="text-[13px] leading-tight line-clamp-2 font-medium text-gray-800 dark:text-gray-100">{p.name}</p>
        <div className="flex items-baseline gap-1 mt-1">
          {/* 🖥️ 2026-07-16 (대표 — 할인 % 나와야지): 가격 옆에 할인율 코랄레드로 명시. */}
          {discountRate > 0 && (
            <span className="text-[15px] font-bold text-sale dark:text-[#4D8DF5] tracking-tight">{discountRate}%</span>
          )}
          <span className="text-[16px] font-bold text-[#171B24] dark:text-white tracking-tight">{formatNumber(p.price)}</span>
          <span className="text-[12px] font-medium text-[#171B24] dark:text-white">딜</span>
          {hasStrike && (
            <span className="text-[12px] ml-1 leading-none line-through text-gray-300 dark:text-gray-600">{formatNumber(p.original_price!)}딜</span>
          )}
        </div>
        {p.kt_paused ? <p className={VOUCHER_TILE_CLASS.paused}>{VOUCHER_PAUSED_LABEL}</p> : soldCount > 0 && (
          <p className="mt-1 text-[12px] text-gray-400 dark:text-gray-500">구매 {soldLabel}</p>
        )}
      </div>
    </button>
  )
})

// 🎨 2026-06-20 (사용자 요청): /vouchers 전체 페이지 = 1줄 리스트 행(이미지 왼쪽 + 이름/가격 오른쪽 + 구분선).
//   레퍼런스(매장주문 메뉴)는 "행 포맷"만 참고 — 내용(상품명/브랜드/딜 가격/할인/평점)은 기존 카드와 동일.
//   이미지 속성(width/height/srcSet/lazy/fetchPriority/dominant_color)·React.memo·onLoad 색추출 전부 보존(잠금).
//   홈(embedded)은 계속 그리드(VoucherCard) — 이 행은 비embedded /vouchers 전용(모바일).
export const VoucherRow = memo(function VoucherRow({ p, aboveFold }: { p: VoucherProduct; aboveFold: boolean }) {
  const navigate = useNavigate()
  const prefetchProduct = usePrefetchGroupBuyProduct()  // 🚑 2026-07-10: /vouchers/:id 와 동일 키·엔드포인트
  // 💸 2026-10-14: 할인율 규칙 사본 제거 — SSOT 가 `showOriginal`(취소선)과 `discount`(배지)를 함께 정한다.
  const { showOriginal: hasStrike, discount: discountRate } = priceDisplay(p)
  // 🎫 2026-06-21 (대표 요청): 교환권은 리뷰/별점 미표시 — 구매수만.
  const soldCount = Number(p.sold_count || 0)
  const soldLabel = soldCount >= 10000
    ? `${(soldCount / 10000).toFixed(1).replace(/\.0$/, '')}만`
    : soldCount >= 1000
    ? `${(soldCount / 1000).toFixed(1).replace(/\.0$/, '')}천`
    : String(soldCount)
  const [cardColor, setCardColor] = useState<string | null>(p.dominant_color || null)
  const [imgError, setImgError] = useState(false)
  /**
   * 🎫 2026-09-03 — 줄 형태의 **표면은 `DealRow`(SSOT)** 가 그린다. 이 파일은 교환권 고유의
   *   내용(브랜드·딜 단위·구매수)과 **잠금 이미지 계약**만 갖는다.
   *   ⚠️ 아래 `<img>` 는 통째로 `thumb` 슬롯에 넘어간다 —
   *      width/height/srcSet/sizes/lazy/fetchPriority/onLoad 색추출/fade-in 전부 byte-불변.
   */
  return (
    <DealRow
      onClick={() => navigate(`/vouchers/${p.id}`)}
      prefetch={() => prefetchProduct(p.id)}  /* 🚑 2026-07-10: /vouchers/:id 와 동일 키·엔드포인트 */
      thumbClassName="bg-gradient-to-b from-[#F7F8FA] to-[#EFF1F4] dark:from-[#15171C] dark:to-[#0F1115]"
      thumbStyle={cardColor ? { backgroundColor: cardColor } : undefined}
      thumb={p.image_url && !imgError ? (
        <img
          src={cfImage(p.image_url, { width: 240, format: 'auto' }) || p.image_url}
          srcSet={cfSrcSet(p.image_url, 240) || undefined}
          sizes="120px"
          /* 🔎 2026-10-11 SEO: 위 카드와 같은 규칙. */
          alt={cardImageAlt(p.name, p.brand_name)}
          width={240}
          height={240}
          loading={aboveFold ? 'eager' : 'lazy'}
          fetchPriority={aboveFold ? 'high' : 'auto'}
          decoding="async"
          onLoad={(e) => {
            const el = e.currentTarget as HTMLImageElement
            el.style.opacity = '1'
            const color = extractDominantColor(el)
            if (color) {
              if (!cardColor) setCardColor(color)
              if (!p.dominant_color) reportDominantColor(p.id, color)
            }
          }}
          onError={() => setImgError(true)}
          style={{ opacity: aboveFold ? 1 : 0, transition: 'opacity 200ms ease-out' }}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-gray-400 dark:text-gray-400">
          <GiftBoxIcon className="w-8 h-8" />
          {p.brand_name && <span className="text-[12px] font-medium px-1 text-center line-clamp-1">{p.brand_name}</span>}
        </div>
      )}
      eyebrow={p.brand_name || undefined}
      title={p.name}
      price={p.price}
      originalPrice={hasStrike ? p.original_price : null}
      unit="딜"
      discountPct={discountRate}
      meta={soldCount > 0 ? `구매 ${soldLabel}` : undefined}
    />
  )
})

/**
 * 🎟️ 2026-10-14 대표 확정 *"교환권은 b 시안으로"* — 모바일 `/vouchers` 목록 = **3열 타일**.
 *   [사진] · [브랜드 ›] · [이름 두 줄] · [할인율 가격] · [구매 N] (카카오 선물하기 모양).
 *   클래스는 `@/shared/voucher-tile` 한 곳 — 워커 첫 화면이 같은 상수로 그린다(갈리면 마운트 때 밀린다).
 *   ⚠️ 이미지 계약(width/height/srcSet/sizes/lazy/fetchPriority/onLoad 색추출/fade-in)은 위 두 카드와 같다.
 *   정가 취소선은 안 쓴다 — 3열 폭(~114px)에서 가격 줄이 두 줄로 꺾인다. 할인율이 같은 정보를 말한다.
 *   브랜드 줄은 진짜 버튼이다(누르면 그 브랜드로 거른다) — 그래서 바깥은 `button` 이 아니라 `role="link"`.
 */
export const VoucherTile = memo(function VoucherTile({ p, aboveFold, onBrand }: {
  p: VoucherProduct
  aboveFold: boolean
  onBrand?: (brand: string) => void
}) {
  const navigate = useNavigate()
  const prefetchProduct = usePrefetchGroupBuyProduct()  // /vouchers/:id 와 같은 키·엔드포인트
  const { discount: discountRate } = priceDisplay(p)
  const soldCount = Number(p.sold_count || 0)
  const [cardColor, setCardColor] = useState<string | null>(p.dominant_color || null)
  const [imgError, setImgError] = useState(false)
  const T = VOUCHER_TILE_CLASS
  const go = () => navigate(`/vouchers/${p.id}`)
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={go}
      onKeyDown={(e) => { if (e.key === 'Enter') go() }}
      onMouseEnter={() => prefetchProduct(p.id)}
      onTouchStart={() => prefetchProduct(p.id)}
      onFocus={() => prefetchProduct(p.id)}
      className={T.root}
    >
      <div className={p.kt_paused ? `${T.thumb} ${T.thumbPaused}` : T.thumb} style={cardColor ? { backgroundColor: cardColor } : undefined}>
        {p.image_url && !imgError ? (
          <img
            src={cfImage(p.image_url, { width: VOUCHER_TILE_IMG_W, format: 'auto' }) || p.image_url}
            srcSet={cfSrcSet(p.image_url, VOUCHER_TILE_IMG_W) || undefined}
            sizes={VOUCHER_TILE_SIZES}
            alt={cardImageAlt(p.name, p.brand_name)}
            width={VOUCHER_TILE_IMG_W}
            height={VOUCHER_TILE_IMG_W}
            loading={aboveFold ? 'eager' : 'lazy'}
            fetchPriority={aboveFold ? 'high' : 'auto'}
            decoding="async"
            onLoad={(e) => {
              const el = e.currentTarget as HTMLImageElement
              el.style.opacity = '1'
              const color = extractDominantColor(el)
              if (color) {
                if (!cardColor) setCardColor(color)
                if (!p.dominant_color) reportDominantColor(p.id, color)
              }
            }}
            onError={() => setImgError(true)}
            style={{ opacity: aboveFold ? 1 : 0, transition: 'opacity 200ms ease-out' }}
            className={T.img}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400 dark:text-gray-400">
            <GiftBoxIcon className="w-8 h-8" />
          </div>
        )}
      </div>
      {p.brand_name && (
        <button
          type="button"
          onClick={(e) => { if (!onBrand) return; e.stopPropagation(); onBrand(p.brand_name!) }}
          className={T.brand}
        >
          <span className={T.brandName}>{p.brand_name}</span>
          <span aria-hidden="true" className={T.chev}>›</span>
        </button>
      )}
      <p className={T.title}>{p.name}</p>
      <div className={T.priceRow}>
        {discountRate > 0 && <span className={T.discount}>{discountRate}%</span>}
        <span className={T.price}>{formatNumber(p.price)}</span>
        <span className={T.unit}>딜</span>
      </div>
      {p.kt_paused ? <p className={T.paused}>{VOUCHER_PAUSED_LABEL}</p>
        : soldCount > 0 && <p className={T.meta}>구매 {voucherSoldLabel(soldCount)}</p>}
    </div>
  )
})

/**
 * 🎁 2026-07-29 브랜드 칩 — PC 레일/모바일 스트립에 **같은 마크업이 두 벌** 있던 것을 하나로.
 *
 * 이 추출로 함께 고친 실측 결함(라이브):
 *   원본 브랜드 로고를 **32×32 로 렌더하면서 원본 그대로** 받고 있었다.
 *   실측 1장 176,870B → 자체 리사이저 경유 5,261B (`cf-resized: internal=ok`, 33배).
 *   교환권 탭의 브랜드 칩은 82개라 전량 스크롤 시 ~1.8MB 가 ~80KB 가 된다.
 *   `cfImage` 는 2026-07-13 에 giftishow 를 cdn-cgi 로 되돌려 놨는데(감사 로그) **이 자리만 안 쓰고 있었다.**
 *   width/height 를 명시해 뒤늦게 도착한 이미지가 칸을 흔들지 않게 한다.
 */
export interface VoucherBrandSummary {
  brand_name: string
  brand_icon_url: string | null
  cnt: number
}

export const BrandChip = memo(function BrandChip({
  brand,
  selected,
  onSelect,
  labelWidthClass = 'max-w-[56px]',
}: {
  brand: VoucherBrandSummary
  selected: boolean
  onSelect: () => void
  /** PC 레일(56px)과 모바일 스트립(60px)의 라벨 폭 차이만 외부에서 지정. */
  labelWidthClass?: string
}) {
  // 🖼️ 2026-11-18 (로그아웃 화면 재검토): 로고가 원본까지 못 오면 `cfImageOnError` 가 그림을 숨겨 **빈 흰 칸**만 남았다
  //   (브랜드 줄이 통째로 빈 동그라미 — 무엇을 고르는지 이름 줄로만 알 수 있었다). 그땐 로고 없는 브랜드처럼 이름 두 글자를 보인다.
  const [iconFailed, setIconFailed] = useState(false)
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className="flex flex-col items-center gap-1 active:scale-95 transition-transform shrink-0"
    >
      {/* 🎨 2026-06-10: 화이트 로고 타일 — 선택 시 모노크롬 ring + 살짝 확대(로고 본연 색 발색). */}
      <div
        className={`w-12 h-12 rounded-2xl overflow-hidden flex items-center justify-center bg-white dark:bg-white shadow-lift transition-all ${
          selected ? 'ring-2 ring-brand scale-105' : ''
        }`}
      >
        {brand.brand_icon_url && !iconFailed ? (
          <img
            src={cfImage(brand.brand_icon_url, { width: 96, format: 'auto' }) || brand.brand_icon_url}
            alt={brand.brand_name}
            loading="lazy"
            decoding="async"
            width={32}
            height={32}
            className="w-8 h-8 object-contain"
            onError={(e) => { cfImageOnError(e.currentTarget, brand.brand_icon_url); if (e.currentTarget.dataset.cfFallback === '2') setIconFailed(true) }}
          />
        ) : (
          <span className="text-[13px] font-medium text-gray-500 dark:text-gray-400">{brand.brand_name.slice(0, 2)}</span>
        )}
      </div>
      <span
        className={`text-[12px] line-clamp-1 ${labelWidthClass} text-center ${
          selected ? 'text-brand-text font-medium' : 'text-gray-600 dark:text-gray-400'
        }`}
      >
        {brand.brand_name}
      </span>
    </button>
  )
})

/**
 * 🖊️ 2026-08-30: 카테고리 이모지 맵 → **선 아이콘 맵**.
 *   KT Alpha 카테고리 50종을 이모지로 그리고 있었는데, 이 값은 교환권 화면의
 *   카테고리 칩·사이드바·헤더 **3곳**에 그대로 렌더된다. 이모지는 OS 마다 다른 그림이
 *   나오고(애플 컬러 / 노토 / Segoe) 우리가 고른 색·형태가 아니라 남의 그림이 뜬다.
 *   같은 줄의 나머지 UI 는 전부 lucide 선 아이콘이라 **한 화면에 두 언어**가 섞였다.
 *
 *   ⚠️ 키는 **DB `category` 실제 저장값** 그대로다(예: '편의점/마트'). 키를 다듬지 말 것 —
 *      정확일치 매핑이라 어긋나면 조용히 기본 아이콘으로 떨어진다.
 * 📦 2026-08-17 (file-size 래칫): VouchersPage 에서 이동.
 */
const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  '편의점/마트': StoreIcon, '편의점': StoreIcon, '마트/슈퍼': StoreIcon,
  '카페/베이커리': Coffee, '카페': Coffee, '커피/음료': Coffee,
  '베이커리': Croissant, '베이커리/도넛': Croissant,
  '외식/배달': Utensils, '외식': Utensils, '한식': Soup, '양식': Utensils,
  '패스트푸드': Sandwich, '버거': Sandwich,
  '치킨/피자': Pizza, '피자': Pizza, '치킨': Drumstick,
  '백화점/쇼핑': BagIcon, '백화점': BagIcon, '쇼핑': BagIcon, '백화점상품권': BagIcon,
  '뷰티/패션': Sparkle, '뷰티': Sparkle, '화장품': Sparkle, '패션': Shirt,
  '도서/문화': BookOpen, '도서': BookOpen, '문화': TicketStubIcon, '공연': TicketStubIcon, '영화': Clapperboard,
  '모바일/디지털': Smartphone, '모바일상품권': Smartphone, '모바일': Smartphone,
  '디지털': HardDrive, '생활/가전/디지털': Plug, '게임': Gamepad2,
  '주유/생활': Fuel, '주유': Fuel, '주유상품권': Fuel, '생활': HomeIcon,
  '통신': RadioTower, '올레': RadioTower, '3사 통합데이터 상품': RadioTower,
  '아이스크림': IceCreamCone, '기타상품권': TicketStubIcon,
  '마트': BagIcon, '마트상품권': BagIcon,
  '용역서비스': Wrench, '음악': Music,
}

/** 카테고리 아이콘. 매핑 없으면 선물 상자(기본). */
export function CategoryIcon({ category, className = 'w-3.5 h-3.5' }: { category: string; className?: string }) {
  const Icon = CATEGORY_ICON_MAP[category] || GiftBoxIcon
  return <Icon className={className} aria-hidden="true" />
}

