/**
 * 🃏 이용권 카드의 **서버 그림** — 앱 카드(`pages/main-home/GroupBuyFeedCard.tsx`)와 글자 하나까지 같다(시험이 렌더해 대조).
 *   2026-12-24 `home-first-screen.ts` 에서 그대로 옮겼다(동작 변경 0). 화면별 첫 화면 CSS 생성기가 import 를 따라가므로,
 *   카드만 쓰는 화면(검색 · 지역 · 숙소)이 홈 머리의 클래스까지 끌고 와 상한(40KB)을 넘었다.
 */
import { cfImage, cfSrcSet } from '../../utils/cf-image'
import { DEAL_ROW, shortRegion } from '../../shared/deal-card-grid'
import { HOME_CARD_IMG_WIDTH_BASE, HOME_CARD_IMG_WIDTH_ROW, HOME_CARD_MAX_DPR } from '../../shared/home-card-image'
import { canonicalDetailPath } from '../../shared/product-flow'
import { priceDisplay } from '../../shared/price-display'
import { stripStorePrefix } from '../../utils/deal-title'
import { formatNumber } from '../../utils/format'
import { creatorCountLabel } from '../../shared/home-creator-count'
import { STAR_FS, starFillPct } from '../../shared/star-rating-fs'

export function escAttr(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
export function escText(s: string): string {
  return escAttr(s).replace(/'/g, '&#39;')
}

export const DEAL_CARD_FS = {
  cardLink: 'block group active:scale-[0.98] flex flex-col',
  media: 'relative aspect-[4/3] w-full overflow-hidden group/media rounded-xl bg-gray-100 dark:bg-[#222225]',
  cover: 'absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]',
  body: 'pt-3',
  merchant: 'flex items-center gap-1 text-[12px] leading-none mb-1 text-gray-500 dark:text-gray-400',
  onnuri: 'shrink-0 px-1 py-[1px] rounded bg-brand-tint text-brand-text text-[12px] font-medium',
  title: 'text-[15px] font-medium line-clamp-2 leading-snug text-gray-900 dark:text-white',
  addr: 'flex items-center justify-between gap-2 mt-1 text-[12px] min-w-0 text-gray-500 dark:text-gray-400',
  rateRow: 'flex items-center gap-2 mt-1 text-[12px] text-gray-500 dark:text-gray-400',
  starWrap: STAR_FS.wrap,
  starBase: STAR_FS.base,
  starFill: STAR_FS.fill,
  rateNum: 'font-medium text-gray-900 dark:text-white',
  priceWrap: 'mt-2',
  priceTop: 'flex items-baseline gap-1 leading-none',
  discount: 'text-[15px] font-bold text-sale',
  orig: 'text-[12px] line-through text-gray-500 dark:text-gray-400',
  priceRow: 'flex items-baseline gap-1 mt-1 leading-none',
  price: 'text-[16px] font-bold tracking-tight text-gray-900 dark:text-white',
  perNight: 'text-[12px] font-medium text-gray-500 dark:text-gray-400',
} as const

/** `DealCardMedia` 의 커버 `sizes` — 그 파일의 템플릿과 같은 식이어야 한다. */
export function homeCardSizes(width: number): string {
  return `(max-width: 640px) 50vw, (max-width: 1024px) 33vw, ${width}px`
}

/** 시드에서 읽는 최소 모양 — 서버 `CARD_COLS`(section-rules.ts)의 부분집합. */
export interface SeedProduct {
  id: number | string
  name?: string | null
  image_url?: string | null
  restaurant_name?: string | null
  restaurant_address?: string | null
  brand_name?: string | null
  gc_brand_name?: string | null
  onnuri_merchant?: number | string | null
  category?: string | null
  deal_only?: number | string | null
  price?: number | null
  current_price?: number | null
  original_price?: number | null
  discount_rate?: number | null
  avg_rating?: number | null
  review_count?: number | null
  /** 🎬 2026-11-09 그 가게 '다녀온 사람들' 콘텐츠 수(`content-counts.ts`) — 카드와 같은 문구로 미러. */
  creator_count?: number | null
}

function starHtml(value: number): string {
  const pct = starFillPct(value)
  return (
    `<span class="${DEAL_CARD_FS.starWrap}" style="font-size:11px;letter-spacing:0.5px" role="img" aria-label="5점 만점에 ${value.toFixed(1)}점">` +
    `<span class="${DEAL_CARD_FS.starBase}" aria-hidden="true">★★★★★</span>` +
    `<span class="${DEAL_CARD_FS.starFill}" style="width:${pct}%" aria-hidden="true">★★★★★</span>` +
    `</span>`
  )
}

/** 🏨 2026-10-19 숙소 목록 첫 화면도 이 카드를 쓴다(`stays-first-screen.ts`) — 카드는 한 벌이다. `href` 는 숙소의 날짜·인원 링크. */
/** 📋 `row` = 2026-10-31 시안 10 홈 줄 목록 — 카드 `row` 와 같은 `DEAL_ROW` 클래스(숙소 목록은 종전 격자). */
export function cardHtml(p: SeedProduct, eager: boolean, hrefOverride?: string, row = false, widthOverride?: number): string {
  const href = hrefOverride ?? canonicalDetailPath(p) ?? `/pass/${p.id}`
  const brandName = p.brand_name || p.gc_brand_name || null
  const merchant = p.restaurant_name || brandName
  const onnuri = !!p.onnuri_merchant
  const title = stripStorePrefix(p.name || '', p.restaurant_name || undefined)
  const addrShort = shortRegion(p.restaurant_address)
  const { price, originalPrice, discount } = priceDisplay({
    price: p.current_price ?? p.price ?? 0,
    original_price: p.original_price ?? undefined,
    discount_rate: p.discount_rate ?? undefined,
  })
  const unit = Number(p.deal_only) === 1 ? ' 딜' : '원'
  const rating = p.avg_rating ?? 0
  const reviewCount = p.review_count ?? 0

  // 🖼️ 사진 — 카드와 **같은 함수·같은 폭**(모바일 전용이라 base 폭 하나로 끝난다).
  const src = p.image_url || ''
  // 📋 2026-11-01 — 줄 목록(폰)은 120px 칸이라 ROW 폭. 클라 `homeCardImgWidth` 와 같은 판정(첫 화면은 폰 전용).
  const w = widthOverride ?? (row ? HOME_CARD_IMG_WIDTH_ROW : HOME_CARD_IMG_WIDTH_BASE) // 🖥️ 2026-11-12 PC 섹션 줄은 4열 폭(LG) — 화면 `homeCardImgWidth(isLg)` 와 같은 주소
  const resized = src ? cfImage(src, { width: w, format: 'auto' }) || src : ''
  const set = src ? cfSrcSet(src, w, HOME_CARD_MAX_DPR) : ''
  const img = resized
    ? `<img src="${escAttr(resized)}"${set ? ` srcset="${escAttr(set)}"` : ''} sizes="${escAttr(homeCardSizes(w))}" alt="${escAttr(p.name || '')}" loading="${eager ? 'eager' : 'lazy'}" fetchpriority="${eager ? 'high' : 'auto'}" decoding="async" class="${DEAL_CARD_FS.cover}">`
    : ''

  return (
    `<a href="${escAttr(href)}" class="${row ? `${DEAL_CARD_FS.cardLink} ${DEAL_ROW.link}` : DEAL_CARD_FS.cardLink}">` +
    (row
      ? `<div class="${DEAL_ROW.mediaBox}"><div class="${DEAL_CARD_FS.media}">${img}</div></div>`
      : `<div class="${DEAL_CARD_FS.media}">${img}</div>`) +
    `<div class="${DEAL_CARD_FS.body}">` +
    // 📋 2026-11-03 대표 안 1 — 줄 목록도 격자와 같은 줄 순서(업체명 → 제목 → 시·구 → 별점 → 가격). 거리는 클라만.
    (merchant || onnuri
        ? `<p class="${DEAL_CARD_FS.merchant}"><span class="truncate">${escText(merchant || '')}</span>` +
          (onnuri ? `<span class="${DEAL_CARD_FS.onnuri}">온누리</span>` : '') +
          `</p>`
        : '') +
      `<p class="${DEAL_CARD_FS.title}">${escText(title)}</p>` +
      (addrShort ? `<p class="${DEAL_CARD_FS.addr}"><span class="truncate">${escText(addrShort)}</span></p>` : '') +
    (rating > 0
      ? `<p class="${DEAL_CARD_FS.rateRow}">${starHtml(rating)}<span class="${DEAL_CARD_FS.rateNum}">${rating.toFixed(1)}</span>` +
        (reviewCount > 0 ? `<span>(${formatNumber(reviewCount)})</span>` : '') +
        (Number(p.creator_count) > 0 ? `<span class="truncate">${escText(creatorCountLabel(Number(p.creator_count)))}</span>` : '') +
        `</p>`
      : '') +
    `<div class="${DEAL_CARD_FS.priceWrap}">` +
    (originalPrice > price && originalPrice > 0
      ? `<p class="${DEAL_CARD_FS.priceTop}"><span class="${DEAL_CARD_FS.orig}">${formatNumber(originalPrice)}${unit}</span></p>`
      : '') +
    `<p class="${DEAL_CARD_FS.priceRow}">` +
    (discount > 0 ? `<span class="${DEAL_CARD_FS.discount}">${discount}%</span>` : '') +
    `<span class="${DEAL_CARD_FS.price}">${formatNumber(price)}${unit}</span>` +
    (p.category === 'stay_voucher' && price > 0 ? `<span class="${DEAL_CARD_FS.perNight}">/1박~</span>` : '') +
    `</p></div></div></a>`
  )
}
