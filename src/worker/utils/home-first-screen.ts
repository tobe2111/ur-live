/**
 * 🏠 모바일 홈(`/`)의 **서버가 그리는 첫 화면** (2026-10-08 대표 *"처음에 유어딜 페이지 들어올 때
 * 만큼은 로딩 장면 없이 바로 페이지가 나타날 수 없나?"* → *"모두 다 하자"* → *"진행해줘"*).
 *
 * ## 왜 — 그릴 것이 이미 HTML 안에 와 있었다
 * 라이브 실측(2026-10-08, iPhone UA, JS 를 끈 채 서버 HTML 그대로 캡처): 홈 문서는 **48KB** 이고
 * 그 안에 `__SSR_INITIAL_MAIN__` + `__SSR_INITIAL_SECTIONS__` 가 **사진 URL까지** 들어 있다.
 * 심지어 워커는 그 시드로 첫 4장의 `<link rel=preload as=image>` 까지 이미 만든다
 * (`home-card-preload.ts`, 2026-08-27). 그런데 `#root` 는 catch-all 로 **유달이 로더**가 덮고 있어서,
 * 사진이 다 도착한 뒤에도 사람은 로더만 본다. 로더가 떠 있는 시간(600~1,100ms)은 어디나 비슷하고
 * **차이는 그 1초에 무엇이 보이느냐**뿐이다.
 *
 * ## ❌ 먼저 버린 길 — 워커에서 React 를 그리기
 * `entry-server.tsx` + `renderToStaticMarkup` 을 워커에서 돌리면 베끼기 자체가 사라진다. **산수로
 * 불가능하다**: `_worker.js` gzip 이 **991,518B** 이고 CI 게이트가 **1,032,000B**(main.yml) —
 * 여유 **39.5KB** 인데 `react-dom/server` 하나가 gzip ~40KB 다. 그 위에 페이지 트리·i18n·
 * react-query 가 얹힌다. 그리고 이 게이트는 **이미 한 번 배포를 깨뜨린 자리**다(#533 → #537).
 * ⇒ 베끼되, **시험이 진짜 컴포넌트를 렌더해 대조**한다(`home-ssr-first-screen-2026-10-08`).
 *
 * ## 무엇을 그리나 — 크롬(높이만) + **첫 섹션의 카드 4장**
 * React 는 `createRoot`(비-hydrate)라 마운트 때 `#root` 를 통째로 갈아엎는다. 서버가 그린 것과
 * 첫 렌더가 어긋나면 그 자리가 **튄다** ⇒ 어긋날 수 없는 것만 그린다.
 *
 *   1. **상단 크롬 3줄** — 높이를 만드는 클래스는 그대로. 글리프(로고·검색·알림·장바구니·핀·
 *      쉐브론·유어쇼츠 아이콘)는 **안 그린다**(두 벌이 갈리는 클래스). 위치 이름도 안 그린다 —
 *      `localStorage`(저장 지역·마지막 측위)에 달려 있어 서버가 모르고, **아는 척하면 돌아온
 *      사람에게 틀린 동네를 보여 준다.** 줄 높이는 위치 제목 줄과 카테고리 탭이 만든다
 *      (둘 다 **글자**라 안전하다 — 숫자로 예약하지 않는다). [목록|지도] 전환은 2026-10-14 에 걷혔다(지도 알약).
 *   2. **첫 섹션** — 패널 + 카드 **4장**(시드 그대로). 2026-11-02 대표 확정(모바일 안 1)으로 제목/부제 줄은 없고
 *      상단 배너가 이 섹션 **아래**로 내려갔다(`HomeSections bareFirst` 와 같은 모양).
 *      카드는 `GroupBuyFeedCard` 의 마크업을 그대로 옮기고 사진은 `DealCardMedia` 의 커버 한 장
 *      (`seen` 초기값이 `{0}` 이라 클라도 첫 렌더에 `<img>` 가 하나다).
 *      `src`/`srcSet`/`sizes` 는 **카드와 같은 함수**(`cfImage`/`cfSrcSet`)로 만든다 — 하나만
 *      달라도 브라우저가 preload 를 버리고 같은 사진을 두 번 받는다.
 *
 * ❌ **안 그리는 것**(서버가 모르거나 그리면 손해)
 *   - **거리(`N km`)** — 내 위치 기준이라 서버가 모른다. 주소 줄은 `justify-between` 한 줄이라
 *     거리가 나중에 들어와도 **높이가 안 바뀐다**.
 *   - **찜 하트 · 추첨 배지** — `absolute` 라 흐름에 영향 0. 하트는 hover 전엔 안 보인다.
 *   - **더보기 링크** — 제목 블록(17px + 부제)이 그 줄에서 더 높아서 없어도 줄 높이가 같다.
 *   - **둘째 섹션 이하 · 피드 · 유어쇼츠 레일** — 첫 화면 밖이다. 서버가 **안 그린** 것이
 *     나중에 채워지는 건 밀림이 아니다.
 *
 * ## 이 파일이 **못** 하는 것
 * - ~~배너~~ → 2026-10-14 해소: 섹션 응답이 `strip_banners` 를 싣고 첫 장을 그린다(`stripBannerHtml`).
 *   어드민이 배너를 바꾼 직후 최대 2분은 서버 첫 화면과 `/api/banners` 가 다를 수 있다(엣지 캐시 TTL).
 * - 클래스가 갈렸는지는 문자열로 못 잰다 → 시험이 **실제 컴포넌트를 렌더해** 대조한다.
 *   최종 판정은 프레임 캡처다(`out/firstpaint.mjs`).
 * - Save-Data 켠 사용자는 `cfImage` 가 quality 를 낮춰 URL 이 달라진다 → 그 사용자만 사진을
 *   다시 받는다(히어로 preload 가 2026-07-02 부터 안고 있는 것과 **같은** 트레이드오프).
 * - 마운트 전에는 탭·필터가 안 눌린다(카드 링크는 `<a href>` 라 **눌린다**).
 */
import { HOME_H1 } from '../../shared/seo/consumer-surfaces'
import { cfImage, cfSrcSet } from '../../utils/cf-image'
import { DEAL_CAT_LABELS, HOME_EXTRA_TABS, isHomeVisibleProduct } from '../../shared/deal-cats'
import { DEAL_ROW, shortRegion } from '../../shared/deal-card-grid'
import { HOME_CARD_ABOVE_FOLD, HOME_CARD_IMG_WIDTH_BASE, HOME_CARD_IMG_WIDTH_ROW, HOME_CARD_MAX_DPR } from '../../shared/home-card-image'
import { canonicalDetailPath } from '../../shared/product-flow'
import { priceDisplay } from '../../shared/price-display'
import { stripStorePrefix } from '../../utils/deal-title'
import { formatNumber } from '../../utils/format'
import { creatorCountLabel } from '../../shared/home-creator-count'
import { STRIP_CLS, stripBannersOf, stripBannerImageUrl, bannersOfSlot, type SeededStripBanner } from '../../shared/home-strip-banners'
import { resolveSectionMoreHref, isDeadEndHref } from '../../components/home/section-more-href'
import { homeFeedFirstScreen } from './home-feed-first-screen'
import { resolveBannerLink } from '../../components/home/banner-link'
import { HOME_TOP_LOGO, HOME_TOP_SEARCH, HOME_TOP_BELL, HOME_TOP_BAG, HOME_TOP_CHEVRON, HOME_TOP_LOCATE } from './home-top-markup'
import { homeLocLabelFromCookieHeader, HOME_LOC_LABEL_DEFAULT } from '../../shared/home-loc-label-cookie'
import { regionHeroFromCookieHeader, REGION_HERO_FADE_LIGHT, REGION_HERO_FADE_DARK, type RegionHero } from '../../shared/home-region-hero'
import { STAR_FS, starFillPct } from '../../shared/star-rating-fs'

export function escAttr(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
export function escText(s: string): string {
  return escAttr(s).replace(/'/g, '&#39;')
}

/**
 * 🔒 아래는 **소비 컴포넌트의 className 과 글자 하나까지 같아야 한다.**
 * 갈리면 마운트 때 그 자리가 튄다 — 시험이 컴포넌트를 렌더해 대조한다.
 *
 * 출처: `pages/mobile-home/MobileHomePage.tsx`(크롬) · `pages/pc-home/PcHomeLocationBar.tsx`(위치)
 *       `components/home/HomeSections.tsx`(섹션) · `pages/main-home/GroupBuyFeedCard.tsx`(카드)
 *       `components/deal/DealCardMedia.tsx`(사진) · `components/deal/StarRating.tsx`(별)
 */
export const HOME_FS_CLASS = {
  root: 'bg-white dark:bg-[#11141C]',
  chrome: 'sticky top-0 z-30 bg-white/95 dark:bg-[#11141C]/95 backdrop-blur-md border-b border-gray-100 dark:border-[#2C2F35]',
  // 🌆 2026-11-02 사진 머리(지역 사진이 있을 때) — 화면(`MobileHomePage`)과 글자 하나까지 같다(시험이 소스에서 대조).
  heroChrome: 'relative z-30 overflow-hidden ur-region-hero',
  heroBg: 'absolute inset-0 -z-10 pointer-events-none',
  heroImg: 'absolute inset-0 h-full w-full object-cover transition-opacity duration-200 opacity-100',
  topRow: 'px-4 h-11 flex items-center justify-between gap-2',
  locRow: 'px-4 pt-1 pb-3',
  locTrigger: 'inline-flex items-center gap-1 -ml-0.5 max-w-full',
  locLabel: 'text-[20px] font-semibold tracking-[-0.02em] text-gray-900 dark:text-white max-w-[220px] truncate',
  locate: 'inline-flex items-center justify-center w-8 h-8 rounded-full bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200 hover:text-gray-900 dark:hover:text-white transition-colors disabled:opacity-60',
  catRow: 'flex items-end gap-3 px-4',
  catNav: 'flex min-w-0 flex-1 gap-5 overflow-x-auto scrollbar-hide',
  catBase: 'shrink-0 pb-2 text-[15px] transition-colors border-b-2',
  catOn: 'font-bold text-gray-900 dark:text-white border-brand',
  catOff: 'text-gray-500 dark:text-gray-400 border-transparent',
  panel: 'ur-home-panel',
  secHead: 'flex items-end justify-between gap-3 mb-3',
  secTitle: 'text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white',
  secSub: 'mt-1 text-[13px] text-gray-500 dark:text-gray-400',
  grid: DEAL_ROW.grid, // 📋 2026-10-31 시안 10 — 폰 줄 목록(md+ 종전 4열)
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

/** `StarRating` 의 채움 비율 — 같은 식이어야 문자열이 byte-일치한다. */
export { starFillPct } // 2026-11-13 본체는 shared/star-rating-fs.ts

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
export interface SectionsSeed {
  data?: Array<{ id?: number | string; title?: string | null; subtitle?: string | null; near?: boolean; more_href?: string | null; products?: SeedProduct[] }>
}

function starHtml(value: number): string {
  const pct = starFillPct(value)
  return (
    `<span class="${HOME_FS_CLASS.starWrap}" style="font-size:11px;letter-spacing:0.5px" role="img" aria-label="5점 만점에 ${value.toFixed(1)}점">` +
    `<span class="${HOME_FS_CLASS.starBase}" aria-hidden="true">★★★★★</span>` +
    `<span class="${HOME_FS_CLASS.starFill}" style="width:${pct}%" aria-hidden="true">★★★★★</span>` +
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
    ? `<img src="${escAttr(resized)}"${set ? ` srcset="${escAttr(set)}"` : ''} sizes="${escAttr(homeCardSizes(w))}" alt="${escAttr(p.name || '')}" loading="${eager ? 'eager' : 'lazy'}" fetchpriority="${eager ? 'high' : 'auto'}" decoding="async" class="${HOME_FS_CLASS.cover}">`
    : ''

  return (
    `<a href="${escAttr(href)}" class="${row ? `${HOME_FS_CLASS.cardLink} ${DEAL_ROW.link}` : HOME_FS_CLASS.cardLink}">` +
    (row
      ? `<div class="${DEAL_ROW.mediaBox}"><div class="${HOME_FS_CLASS.media}">${img}</div></div>`
      : `<div class="${HOME_FS_CLASS.media}">${img}</div>`) +
    `<div class="${HOME_FS_CLASS.body}">` +
    // 📋 2026-11-03 대표 안 1 — 줄 목록도 격자와 같은 줄 순서(업체명 → 제목 → 시·구 → 별점 → 가격). 거리는 클라만.
    (merchant || onnuri
        ? `<p class="${HOME_FS_CLASS.merchant}"><span class="truncate">${escText(merchant || '')}</span>` +
          (onnuri ? `<span class="${HOME_FS_CLASS.onnuri}">온누리</span>` : '') +
          `</p>`
        : '') +
      `<p class="${HOME_FS_CLASS.title}">${escText(title)}</p>` +
      (addrShort ? `<p class="${HOME_FS_CLASS.addr}"><span class="truncate">${escText(addrShort)}</span></p>` : '') +
    (rating > 0
      ? `<p class="${HOME_FS_CLASS.rateRow}">${starHtml(rating)}<span class="${HOME_FS_CLASS.rateNum}">${rating.toFixed(1)}</span>` +
        (reviewCount > 0 ? `<span>(${formatNumber(reviewCount)})</span>` : '') +
        (Number(p.creator_count) > 0 ? `<span class="truncate">${escText(creatorCountLabel(Number(p.creator_count)))}</span>` : '') +
        `</p>`
      : '') +
    `<div class="${HOME_FS_CLASS.priceWrap}">` +
    (originalPrice > price && originalPrice > 0
      ? `<p class="${HOME_FS_CLASS.priceTop}"><span class="${HOME_FS_CLASS.orig}">${formatNumber(originalPrice)}${unit}</span></p>`
      : '') +
    `<p class="${HOME_FS_CLASS.priceRow}">` +
    (discount > 0 ? `<span class="${HOME_FS_CLASS.discount}">${discount}%</span>` : '') +
    `<span class="${HOME_FS_CLASS.price}">${formatNumber(price)}${unit}</span>` +
    (p.category === 'stay_voucher' && price > 0 ? `<span class="${HOME_FS_CLASS.perNight}">/1박~</span>` : '') +
    `</p></div></div></a>`
  )
}

/**
 * 🌆 2026-11-02 대표 *"처음 유어딜 켤 때 꽤 로딩 걸려"* — 지역 사진을 **서버가 처음부터** 그린다.
 *   실사용(11-02 폰 홈 p75): 화면 도착 → 이 사진 요청 출발까지 1.56초(LCP 1.98초). 사진이 앱 부팅 뒤에야 생겨서다.
 *   화면의 `RegionHeroBg` 와 같은 마크업 — 화면은 이 img(`data-home-hero`)가 있으면 페이드 없이 바로 보인 상태로 이어받는다.
 *   어떤 사진인지는 쿠키(`regionHeroFromCookieHeader` — 없으면 전국=서울)가 정한다. 틀려도 사진 한 장이 바뀔 뿐 자리는 같다.
 */
function heroBgHtml(hero: RegionHero): string {
  return (
    `<div aria-hidden="true" class="${HOME_FS_CLASS.heroBg}">` +
    `<img src="${escAttr(hero.src)}" alt="" fetchpriority="high" decoding="async" data-home-hero="${escAttr(hero.src)}" class="${HOME_FS_CLASS.heroImg}">` +
    `<div class="absolute inset-0 dark:hidden" style="background:${REGION_HERO_FADE_LIGHT}"></div>` +
    `<div class="absolute inset-0 hidden dark:block" style="background:${REGION_HERO_FADE_DARK}"></div>` +
    `</div>`
  )
}

function chromeHtml(hero: RegionHero | null, locLabel: string = HOME_LOC_LABEL_DEFAULT, activeCat: string = 'all'): string {
  // 🏠 2026-11-02 탭 줄은 전체 표(생활 포함 — 폰에선 `/life` 링크). 화면과 같은 글자를 그려야 마운트 때 안 바뀐다.
  const cats = DEAL_CAT_LABELS.map(({ key, label }) =>
    `<span class="${HOME_FS_CLASS.catBase} ${key === activeCat ? HOME_FS_CLASS.catOn : HOME_FS_CLASS.catOff}">${escText(label)}</span>`,
  ).join('') +
    // 📦 2026-12-12 줄 끝 별도 화면 링크(배송 공구) — 화면(`MobileHomePage`)과 같은 표·같은 꺼짐 클래스.
    HOME_EXTRA_TABS.map(({ label }) => `<span class="${HOME_FS_CLASS.catBase} ${HOME_FS_CLASS.catOff}">${escText(label)}</span>`).join('')
  return (
    (hero
      ? `<div data-region-hero="${escAttr(hero.slug)}" class="${HOME_FS_CLASS.heroChrome}">${heroBgHtml(hero)}`
      : `<div class="${HOME_FS_CLASS.chrome}">`) +
    // 🏠 2026-11-03 로고 줄·위치 줄도 화면과 같은 마크업으로(종전: 빈 상자 + 공백 이름 — 앱 부팅 뒤에야 채워졌다). 조각은 `home-top-markup.ts`.
    `<div class="${HOME_FS_CLASS.topRow}">` +
    `<a href="/" aria-label="홈" class="shrink-0 flex items-center">${HOME_TOP_LOGO}</a>` +
    `<div class="flex items-center gap-1 text-gray-900 dark:text-white">` +
    `<button aria-label="검색" class="p-2 shrink-0">${HOME_TOP_SEARCH}</button>` +
    `<button aria-label="알림" class="p-2 shrink-0">${HOME_TOP_BELL}</button>` +
    `<button aria-label="장바구니" class="p-2 shrink-0">${HOME_TOP_BAG}</button>` +
    `</div></div>` +
    `<div class="${HOME_FS_CLASS.locRow}">` +
    // 위치 이름은 안 그린다(위 머리말) — 줄 높이를 만드는 **같은 마크업**만 세운다.
    `<div class="min-w-0"><div class="relative inline-block"><div class="flex items-center gap-2">` +
    `<button class="${HOME_FS_CLASS.locTrigger}" aria-expanded="false"><span class="${HOME_FS_CLASS.locLabel}">${escText(locLabel)}</span>${HOME_TOP_CHEVRON}</button>` +
    `<button aria-label="현 위치로 설정" class="${HOME_FS_CLASS.locate}">${HOME_TOP_LOCATE}</button>` +
    `</div></div></div>` +
    `</div>` +
    `<div class="${HOME_FS_CLASS.catRow}"><nav class="${HOME_FS_CLASS.catNav}">${cats}</nav></div>` +
    (hero ? `<div aria-hidden="true" class="absolute bottom-0 h-px w-full"></div>` : '') +
    `</div>`
  )
}

/**
 * 🎫 2026-10-14 — 상단 배너의 **첫 장**. 배너는 첫 섹션 **위**라, 서버가 안 그리면 마운트 뒤 끼어들며
 *   카드 넷을 197px 아래로 민다(라이브 첫 방문 CLS 0.197 — 이 파일 머리말이 "별건"으로 남겨 둔 바로 그것).
 *   클래스는 `STRIP_CLS`(부품과 같은 상수), 사진은 부품과 **같은 `cfImage` 호출**이라 같은 URL 이다.
 *   ❌ 숫자 알약·멈춤 버튼은 안 그린다 — `absolute` 라 흐름에 영향이 없고, 멈춤 버튼은 SVG 다(두 벌 금지).
 *   🖥️ 이 첫 화면은 폰 UA 에만 나가므로 한 장 폭(PC 3장 레이아웃은 무관).
 */
function stripBannerHtml(banners: SeededStripBanner[]): string {
  const b = banners[0]
  if (!b) return ''
  const many = banners.length > 1
  const link = resolveBannerLink(b.link_url)
  const bg = stripBannerImageUrl(b.image_url, 'strip')
  const cls = `relative ${many ? STRIP_CLS.cardMany : STRIP_CLS.cardOne} ${many ? STRIP_CLS.pcCardW : ''} ${STRIP_CLS.card}`
  const style = bg ? '' : ' style="background:var(--brand-grad)"'
  const inner =
    (bg ? `<img src="${escAttr(bg)}" alt="" aria-hidden="true" loading="eager" fetchpriority="high" decoding="async" class="${STRIP_CLS.img}">` +
      `<div class="${STRIP_CLS.scrim}" aria-hidden="true"></div>` : '') +
    `<strong class="${escAttr(STRIP_CLS.title)}">${escText(b.title)}</strong>` +
    (b.description ? `<span class="${STRIP_CLS.desc}">${escText(b.description)}</span>` : '')
  const card = link?.kind === 'internal'
    ? `<a href="${escAttr(link.to)}" class="${escAttr(cls)}"${style}>${inner}</a>`
    : link?.kind === 'external'
      ? `<a href="${escAttr(link.href)}" target="_blank" rel="noopener noreferrer" class="${escAttr(cls)}"${style}>${inner}</a>`
      : `<div class="${escAttr(cls)}"${style}>${inner}</div>`
  return `<div class="${STRIP_CLS.root}" aria-roledescription="carousel" aria-label="이벤트 배너"><div class="relative">` +
    `<div class="${STRIP_CLS.rail} ${many ? STRIP_CLS.railMany : ''}">${card}</div></div></div>`
}

/** 화면(`HomeSections`, 폰 — rail 아님)의 섹션 머리 클래스. 글자 그대로 미러한다(시험이 소스와 대조). */
export const HOME_SEC_HEAD = {
  head: 'flex items-end justify-between gap-3 mb-3',
  headText: 'min-w-0',
  title: 'text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white',
  sub: 'mt-1 text-[13px] text-gray-500 dark:text-gray-400',
  more: 'shrink-0 text-[13px] text-gray-500 dark:text-gray-400 hover:underline underline-offset-4 whitespace-nowrap',
} as const

/**
 * 🏠 2026-11-14 대표 *"처음에 홈에서 밑 이용권들 불러오는게 늦어"* — 둘째 섹션('지금 인기 이용권')도 서버가 그린다.
 *   종전엔 첫 섹션 4장 + 띠 배너까지만 그려, 그 아래는 앱이 켜진 뒤(라이브 폰 4G·CPU 4배 1.8~2.2s)에야 카드가 생기고
 *   사진은 그 뒤 다른 요청 20여 개와 회선을 나눠 받았다. 같은 시드(`__SSR_INITIAL_SECTIONS__`)에 이미 와 있다.
 *   안 그리는 경우(빈 문자열 — 종전 그대로): ① 위치 정렬 섹션(부제가 손님 위치에 달려 서버가 모른다)
 *   ② `inline` 배너가 있다(화면은 띠 배너와 이 섹션 **사이**에 그것을 그린다 — 서버가 모르면 마운트 때 이 섹션이 밀린다)
 *   ③ 배너 시드가 없다(②를 판정할 수 없다 — 모르면 안 그린다). 사진은 lazy(화면 밖).
 */
export function homeSecondSectionHtml(sec: { title?: string | null; subtitle?: string | null; near?: boolean; more_href?: string | null; products?: SeedProduct[] } | undefined, bannersPayload: string | null): string {
  if (!sec || sec.near || !sec.title || !bannersPayload) return ''
  let inline = 0
  try { inline = bannersOfSlot(JSON.parse(bannersPayload), 'inline').length } catch { return '' }
  if (inline > 0) return ''
  const products = (sec.products ?? []).filter(p => p && p.id != null)
  if (products.length === 0) return ''
  const more = resolveSectionMoreHref(sec.more_href ?? null)
  const moreHtml = more && !isDeadEndHref(more) ? `<a href="${escAttr(more)}" class="${HOME_SEC_HEAD.more}">더보기</a>` : ''
  const head = `<div class="${HOME_SEC_HEAD.head}"><div class="${HOME_SEC_HEAD.headText}"><h3 class="${HOME_SEC_HEAD.title}">${escText(sec.title)}</h3>` +
    (sec.subtitle ? `<p class="${HOME_SEC_HEAD.sub}">${escText(sec.subtitle)}</p>` : '') + `</div>${moreHtml}</div>`
  return `<section class="${HOME_FS_CLASS.panel}">${head}<div class="${HOME_FS_CLASS.grid}">${products.map(p => cardHtml(p, false, undefined, true)).join('')}</div></section>`
}

/**
 * 홈 첫 화면 HTML — 실패하면 **빈 문자열**(호출부가 종전 로더로 되돌아간다. 무회귀).
 *
 * @param sectionsSeedJson `__SSR_INITIAL_SECTIONS__` 본문(JSON 문자열)
 * @param loaderHtml 종전 유달이 로더 HTML — 그린 내용 **아래**에 짧게 붙인다
 * @param _nearLabel 📍 2026-10-13 위치 라벨(쿠키 `ur_loc_n`). 2026-11-02 첫 섹션 제목 줄을 걷으면서 안 쓴다
 *   (호출부 `worker/index.ts` 는 잠금 파일이라 시그니처를 그대로 둔다).
 */
export function buildHomeFirstScreen(sectionsSeedJson: string, loaderHtml: string, _nearLabel = '', cookieHeader: string | null = null, bannersPayload: string | null = null, shortsSeedJson: string | null = null, mainSeedJson: string | null = null): string {
  type Sec = { title?: string | null; subtitle?: string | null; near?: boolean; more_href?: string | null; products?: SeedProduct[] }
  let sec: Sec | undefined
  let sec2: Sec | undefined
  let visibleCount = 0
  const sectionIds = new Set<number>()
  let strip: SeededStripBanner[] = []
  try {
    const parsed = JSON.parse(sectionsSeedJson) as SectionsSeed
    // 🏠 생활 이용권은 메인에 안 뜬다 — 화면(`HomeSections`)과 같은 규칙으로 거른 뒤 첫 줄을 고른다.
    const visible = (parsed?.data ?? [])
      .map(s => (Array.isArray(s?.products) ? { ...s, products: s.products.filter(isHomeVisibleProduct) } : s))
      .filter(s => Array.isArray(s?.products) && s.products.length > 0) as Sec[]
    sec = visible[0]
    sec2 = visible[1]
    visibleCount = visible.length
    // 목록이 뒤로 미루는 id = 시드의 **모든** 섹션 상품(`seededSectionProductIds` 와 같은 규칙 — 거르기 전 값)
    for (const x of (parsed?.data ?? [])) for (const p of (Array.isArray(x?.products) ? x.products : [])) if (typeof p?.id === 'number') sectionIds.add(p.id)
    strip = stripBannersOf(parsed)
  } catch {
    return ''
  }
  const products = (sec?.products ?? []).filter(p => p && p.id != null).slice(0, HOME_CARD_ABOVE_FOLD)
  if (!sec || products.length === 0 || !sec.title) return ''

  const cards = products.map((p, i) => cardHtml(p, i < HOME_CARD_ABOVE_FOLD, undefined, true)).join('')
  const second = homeSecondSectionHtml(sec2, bannersPayload)
  // 🏠 2026-11-16 그 아래(유어쇼츠 줄 + 목록 첫 6장) — 둘째 섹션을 그렸을 때만 이어 그린다(`home-feed-first-screen.ts`).
  const below = second ? homeFeedFirstScreen({ visibleSectionCount: visibleCount, sectionIds, mainSeedJson, shortsSeedJson, bannersPayload, cookieHeader, cardHtml: cardHtml as never }) : null
  const body =
    `<div class="${HOME_FS_CLASS.root}">` +
    // 🩸 2026-10-13 — 크롤러가 받는 홈 문서에 제목 요소가 h3 하나뿐이었다. `sr-only` 라 박스가
    //    0이고(= 첫 화면 잠금 무영향) React 쪽(`MobileHomePage`)도 **같은 자리에 같은 값**을 그린다.
    `<h1 class="sr-only">${escText(HOME_H1)}</h1>` +
    chromeHtml(regionHeroFromCookieHeader(cookieHeader), homeLocLabelFromCookieHeader(cookieHeader)) +
    // 🏠 2026-11-02 대표 확정(모바일 안 1) — 첫 섹션은 **제목 줄 없이** 카드만, 배너는 그 **아래**.
    //    화면(`MobileHomePage` → `HomeSections bareFirst`)과 같은 순서여야 마운트 때 안 튄다.
    `<div class="mt-3"><section class="${HOME_FS_CLASS.panel} ur-panel-flush">` +
    `<div class="${HOME_FS_CLASS.grid}">${cards}</div>` +
    `</section>${stripBannerHtml(strip)}${second}${below ? below.shorts : ''}</div>${below ? below.feed : ''}</div>`

  // 🧷 노드 id 는 `/pass/`·`/vouchers/` 와 같다 — `lib/boot-first-screen.ts` 가 경로를 안 가리고
  //   이 노드를 들고 있다가 Suspense 폴백 안에 **같은 노드로** 도로 붙인다(재파싱·재다운로드 0).
  return `<div id="ur-first-screen">${body}</div>${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}

/**
 * 🧭 2026-11-10 홈 `?category=<키>` 의 첫 화면 — **머리(로고 · 위치 · 카테고리 줄)만** 그리고 그 아래는 로더.
 *   전체 홈 첫 화면은 이 주소에 안 그린다(앱이 편성을 숨긴다 — `shared/home-query.ts`). 그 대가로 첫 글자가 0.85s → 2.9~3.7s 로 늦어져(라이브 실측)
 *   머리만이라도 서버가 그린다. 머리는 전체 홈과 같은 조각(`chromeHtml`)이고 켜진 탭만 다르다 — 목록은 API 가 와야 안다(시드 없음 · 새 캐시 키 0).
 */
export function buildHomeCategoryFirstScreen(category: string, loaderHtml: string, cookieHeader: string | null = null): string {
  // 전체 홈과 같은 보이지 않는 h1. `data-home-cat` 표식을 앞에 둔 건 전체 홈의 h1 글자열을 겨누는 주입 앵커가 이 줄에도 맞지 않게 하려는 것(한 곳이어야 한다).
  const body = `<div class="${HOME_FS_CLASS.root}"><h1 data-home-cat="${escAttr(category)}" class="sr-only">${escText(HOME_H1)}</h1>` +
    chromeHtml(regionHeroFromCookieHeader(cookieHeader), homeLocLabelFromCookieHeader(cookieHeader), category) + `</div>`
  return `<div id="ur-first-screen">${body}</div>${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}
