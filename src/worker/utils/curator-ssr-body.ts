/**
 * 🛍️ 유어샵(`/u/:handle`)의 **서버가 그리는 첫 화면** (2026-10-09 대표 *"모두 다 하자"*).
 *
 * ## 왜 — 공유 링크로 들어온 사람이 1초 동안 "누구의 가게인지" 를 못 본다
 * 라이브 실측(2026-10-08, iPhone UA): `/u/jiwon1228` 의 서버 HTML 은 **시드 2,639B** 를 이미
 * 담고 있다 — 이름·소개·SNS·핀 4개(사진 URL·가격·정가·매장명까지). 그런데 `#root` 는
 * 유달이 로더가 덮고 있어서, 가게가 다 도착한 뒤에도 사람은 로더만 봤다(실측 ~1초).
 * 유어샵은 **공유해서 퍼지는 것**이 존재 이유라, 그 1초가 가장 비싼 1초다.
 *
 * ## ⚠️ 이 화면은 ①`/vouchers/:id`·④홈과 **성질이 하나 달랐다** — 주인/방문자 폭
 * 이름 줄 오른쪽에 `[관리]` 버튼이 **주인에게만** 뜬다(c2 확정). 그래서 왼쪽 이름 칸이
 * 방문자 `222px` ↔ 주인 `140px`(390px·SNS 2 기준, 실측)로 갈리고, 이름이 그 사이 폭이면
 * `line-clamp-2` 가 1줄↔2줄로 갈려 헤더가 `126 ↔ 148px` 로 **22px** 어긋난다.
 * **서버는 누가 보는지 모른다** ⇒ 그 어긋남은 마운트 때 아래를 전부 밀어내는 밀림이다.
 *
 * 버린 길 둘: ⓐ **쿠키로 주인 판정** — 세션 쿠키가 있어도 `isOwner` 는 `localStorage.user_id`
 * 로 정해지므로(클라 전용) 쿠키는 그 질문에 답하지 못하고, HTML 을 사용자별로 가르게 된다.
 * ⓑ **이름 폭을 워커가 계산** — 글자 폭을 워커에서 추정하는 것은 이 레포가 반복해 당한
 * *두 벌이 갈리는* 클래스다. ⇒ 선택한 길: **부품이 그 자리를 항상 비워 둔다**
 * (`CuratorHeader` 의 `관리` 자리 예약 — 그 파일의 🪑 주석. 라이브 17곳 전부 변화 0).
 *
 * ## 무엇을 그리나 — **줄 4개까지**
 * React 는 `createRoot`(비-hydrate)라 마운트 때 `#root` 를 통째로 갈아엎는다. 서버가 그린 것과
 * 첫 렌더가 어긋나면 그 자리가 튄다 ⇒ 어긋날 수 없는 것만 그린다.
 *
 *   1. **브랜드 바** — `UrDealLogo` 는 글자(`urdeal`) + 점 하나라 워커가 그릴 수 있다
 *      (정적 로더가 이미 size 34 로 같은 것을 그린다 — 그 선례를 19 로 되풀이한다).
 *   2. **이름 줄** — 얼굴(2026-10-14 A) + 이름(h1) + 소개(bio). 오른쪽 버튼 자리는 **높이·폭만**:
 *      공유는 빈 `w-9 h-9`, 관리는 `invisible` 알약. 그 아래 **숫자 줄**(이용권·누적 구매) +
 *      SNS 이름표 자리(글자는 브랜드명, 아이콘은 빈 칸). 🔴 **아이콘 path 는 안 옮긴다**
 *      (lucide `Share2`·SNS SVG·`EditIcon` — 손으로 옮기면 두 벌이 갈린다). 아이콘은 그 빈
 *      칸 **안에서** 나중에 나타나므로 밀림 0 이다(2026-10-08 교환권 상세와 같은 처방).
 *   3. **칩·정렬 줄** — 라벨은 **안 그린다**(카테고리 라벨 표는 `voucher-types.ts` 에 있고 그
 *      파일은 `urdeal-icons` 를 import 한다 — 워커가 읽으면 번들이 터진다). 줄의 **높이만**
 *      `invisible` 칩 하나로 만든다. `empty:hidden` 때문에 빈 div 로는 자리가 접힌다.
 *   4. **진열 줄 4개** — `PinRow`→`DealRow` 의 마크업을 그대로. 사진 URL 은 `cfImage(…, {width:240})`
 *      로 **PinRow 와 같은 값**(하나만 달라도 마운트 때 다시 받는다). 할인율은 `priceDisplay`
 *      SSOT(선언값과 계산값의 `max` — 2026-09-29 에 화면마다 달랐던 것의 수습).
 *      순번 배지는 `curatorHomePins` SSOT 의 순서 — 그 숫자는 SNS 에서 부르는 **주소**다.
 *
 * ❌ **안 그리는 것**: 검색창(핀 12개 이상일 때만 — 자리 높이만 예약) · 빈 유어샵 화면
 *    (`EmptyUrShop`: 주인/방문자 문구가 갈린다) · 사업자 유어샵(`linked_seller` 가 있으면
 *    React 는 `SellerPublicPage` 를 그린다 — 레이아웃이 통째로 다르다) · 맨 아래 유입 링크
 *    (`!isOwner` 게이트).
 *    🔄 2026-10-14 유어샵 A 로 **얼굴이 돌아왔다** — 그 자리는 서버도 그린다(아래 `avatar`).
 * ✅ **PC(lg+)도 그린다** (2026-11-09 대표 승인 — 종전 ❌ 대체). 같은 DOM 이 CSS(`.ur-ushop-pc`)로 2열이 되므로 본문은 그대로이고,
 *    React 가 `#root` 맨 위에 세우는 전역 `DesktopTopNav`(sticky · 68+1+44px) 높이만 **PC UA 일 때** 맨 앞에 비운다(`PC_HOME_FS.topnav*`).
 *    종전 이유("서버가 그 둘을 모른 채 그리면 가로·세로가 같이 움직인다")는 이 둘로 풀린다. 라이브 실측(1440px): PC 유어샵 첫 글자 2.19s.
 *
 * ## 이 파일이 **못** 하는 것
 * - 클래스가 갈렸는지는 문자열로 못 잰다 → `curator-ssr-first-screen-2026-10-09` 테스트가
 *   **진짜 `PinRow`·`CuratorHeader` 를 렌더해** 토큰까지 대조한다. 최종 판정은 프레임 캡처다.
 * - 번역이 ko 가 아니면 `관리` 알약의 폭이 달라져 서버와 어긋날 수 있다(워커엔 i18n 이 없다).
 *   그때 어긋나는 것은 이름이 그 폭 창에 들어오는 가게뿐이고, 라이브는 KR 전용이다.
 * - 워커는 사진을 preload 하지 않는다(홈·교환권 상세와 달리 `/u/` 엔 그 배선이 없다).
 *   첫 화면의 `<img>` 가 파서 시점에 바로 받기 시작하므로 **같은 문서 안에서** 당겨진다.
 */
import { cfImage } from '../../utils/cf-image'
import { logoHtml } from './logo-html'
import { PC_HOME_FS } from '../../shared/pc-home-first-screen'
import { priceDisplay } from '../../shared/price-display'
import { formatNumber } from '../../utils/format'
import { curatorHomePins, curatorSoldTotal } from '../../shared/curator-pin-order'
import { SHARE_MASCOT_SRC } from '../../shared/ushop-share-card'
import { snsLinkStatus } from '../../shared/sns-link'
import { snsFollowerLabel } from '../../shared/ushop-sns-followers'
import { ushopNameSizePx } from '../../shared/ushop-name-size'
import { showUShopChips, showUShopSort } from '../../shared/ushop-pin-category'
import { PLAIN_CLS, PLAIN_THUMB_CLS, USHOP_TAB_CLS } from '../../shared/ushop-row'
import { buildCuratorNoscript } from './crawler-noscript'

function escAttr(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
function escText(s: string): string {
  return escAttr(s).replace(/'/g, '&#39;')
}

/**
 * 🔒 아래는 **`CuratorPage.tsx`·`CuratorHeader.tsx`·`PinRow.tsx`·`DealRow.tsx` 의 className 과
 *    글자 하나까지 같아야 한다.** 갈리면 마운트 때 그 자리가 튄다 — 테스트가 소스를 읽어 대조한다.
 */
export const CURATOR_FS_CLASS = {
  root: 'min-h-[100dvh] bg-warm text-gray-900 dark:text-white pb-28',
  pcGrid: 'ur-ushop-pc',
  side: 'ur-ushop-side',
  main: 'ur-ushop-main',
  header: 'bg-warm',
  /** 🧾 2026-11-03 유어샵 B — 이름·숫자 줄을 담는 흰 판(바탕은 `bg-warm`). 화면(`CuratorHeader`)과 한 글자까지 같다. */
  headCard: 'mx-3 mt-2 rounded-2xl bg-surface pt-1 pb-1',
  headerInner: 'max-w-3xl mx-auto',
  brandBar: 'flex items-center px-5 pt-3',
  brandLogo: 'lg:hidden active:opacity-70',
  nameRow: 'flex items-center gap-3 px-5 pt-3',
  avatar: 'w-10 h-10 rounded-full overflow-hidden bg-wash shrink-0',
  avatarPhoto: 'w-full h-full object-cover',
  avatarUdal: 'w-full h-full object-contain',
  nameCol: 'min-w-0 flex-1',
  nameLine: 'flex items-center gap-2 min-w-0',
  h1: 'min-w-0 font-bold text-gray-900 dark:text-white leading-tight tracking-[-0.03em] truncate',
  bio: 'mt-1 text-[13px] text-gray-500 dark:text-gray-400 leading-snug line-clamp-1',
  statsRow: 'mt-3 px-5 flex flex-wrap items-center justify-between gap-2',
  stats: 'min-w-0 truncate text-[13px] text-gray-500 dark:text-gray-400 tabular-nums',
  statNum: 'font-medium text-gray-900 dark:text-white',
  snsGroup: 'flex items-center gap-1 shrink-0',
  snsHit: 'h-9 inline-flex items-center active:opacity-70',
  snsPill: 'h-8 px-3 rounded-full bg-wash inline-flex items-center gap-1 text-[13px] font-medium text-gray-600 dark:text-gray-300',
  headerPad: 'h-3',
  cluster: 'ml-auto flex items-center gap-2 shrink-0',
  iconBtn: 'w-9 h-9 rounded-full flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-wash active:opacity-70 transition-colors',
  manageBtn: 'h-9 px-3 rounded-full bg-brand text-white text-[15px] font-bold inline-flex items-center gap-1 shrink-0 active:opacity-70',
  searchWrap: 'max-w-3xl mx-auto px-5 pt-3 pb-1',
  searchBox: 'flex items-center gap-2 h-11 px-4 rounded-xl bg-wash',
  chipsRow: 'max-w-3xl mx-auto px-5 pt-3 border-b border-rule flex items-center gap-2 empty:hidden',
  chip: USHOP_TAB_CLS,
  sortSlot: 'ml-auto shrink-0',
  sortBtn: 'h-9 inline-flex items-center',
  /** 🧾 2026-11-03 유어샵 B — 진열 줄을 담는 흰 판. PC(lg+)는 2열 칸이라 판을 걷는다. */
  rowsCard: 'mx-3 mt-3 rounded-2xl bg-surface lg:mx-0 lg:mt-0 lg:rounded-none lg:bg-transparent',
  rows: 'max-w-3xl mx-auto px-5 pb-4 divide-y divide-rule lg:divide-y-0 lg:grid lg:gap-2 ur-ushop-rows',
  row: `w-full flex items-center gap-3 text-left ${PLAIN_CLS.skin} active:opacity-60 transition-opacity`,
  rowThumb: `relative ${PLAIN_THUMB_CLS} shrink-0 overflow-hidden rounded-xl bg-gray-100 dark:bg-[#222225]`,
  rowThumbImg: 'w-full h-full object-cover',
  rowBody: 'flex-1 min-w-0',
  rowEyebrow: PLAIN_CLS.eyebrow,
  rowTitle: PLAIN_CLS.title,
  rowPriceLine: PLAIN_CLS.priceLine,
  rowDiscount: 'text-[15px] font-bold text-sale tracking-tight',
  rowPrice: 'text-[16px] font-bold text-gray-900 dark:text-white tracking-tight',
  rowUnit: 'text-[12px] font-medium text-gray-900 dark:text-white',
  rowStrike: 'text-[12px] ml-1 leading-none line-through text-gray-400 dark:text-gray-500',
} as const

/** `PinRow` 가 쓰는 값과 동일 — 하나만 달라도 브라우저가 사진을 두 번 받는다. */
export const CURATOR_THUMB_WIDTH = 240
/** 첫 화면에 그리는 줄 수. 390×844 에서 헤더(126) + 칩 줄(46) + 줄 4개(400) ≈ 572px. */
export const CURATOR_FS_ROWS = 4
/** `CuratorPage.tsx` 의 `SEARCH_MIN_PINS` 와 같아야 한다(검색창 자리 예약 조건). */
export const CURATOR_SEARCH_MIN_PINS = 12
/** 브랜드 바 로고 크기 — `CuratorHeader` 의 `<UrDealLogo size={19}/>`. */
export const CURATOR_LOGO_SIZE = 19

interface CuratorSeedPin {
  id?: number
  product_id?: number
  product_name?: string
  image_url?: string | null
  thumbnail?: string | null
  price?: number | null
  original_price?: number | null
  discount_rate?: number | null
  category?: string | null
  deal_only?: number | null
  deal_pct?: number | null
  dominant_color?: string | null
  restaurant_name?: string | null
  sold_count?: number | null
}
interface CuratorSeed {
  success?: boolean
  curator?: {
    handle?: string
    name?: string
    bio?: string | null
    profile_image?: string | null
    youtube_url?: string | null
    instagram_url?: string | null
    tiktok_url?: string | null
    sns_followers?: Partial<Record<'youtube' | 'instagram' | 'tiktok', number>> // 📈 2026-11-03 연동 팔로워 수
    ushop_sold?: number | null // 🛍️ 이 유어샵을 거쳐 팔린 수(머리의 '누적 구매')
  }
  pins?: CuratorSeedPin[]
  linked_seller?: unknown
}

// `logoHtml` 은 `./logo-html` 로 분리(2026-11-09 — 로그인 첫 화면과 공유).

/**
 * ⚡ 2026-11-08 — 유어샵 첫 화면의 **첫 줄 사진 주소**(LCP). 응답 헤더 `Link: rel=preload` 에 싣는다(`lcp-image-link.ts`).
 *   `rowHtml` 과 **같은 순서·같은 함수**(`curatorHomePins` → `cfImage(…, CURATOR_THUMB_WIDTH)`)라 주소가 갈릴 수 없다.
 */
export function curatorLcpImage(ssrPayload: string | null | undefined): string {
  if (!ssrPayload) return ''
  try {
    const d = JSON.parse(ssrPayload) as CuratorSeed
    // 첫 화면을 그리지 않는 경우(사업자 유어샵 · 실패 응답)엔 싣지 않는다 — `buildCuratorFirstScreen` 과 같은 조건.
    if (!d?.success || !d.curator?.handle || !d.curator?.name || d.linked_seller) return ''
    const first = curatorHomePins(Array.isArray(d.pins) ? d.pins : [])[0]
    const img = (first?.thumbnail || first?.image_url || '').trim()
    return img ? cfImage(img, { width: CURATOR_THUMB_WIDTH, format: 'auto' }) || '' : ''
  } catch { return '' }
}

/** 한 줄(= `PinRow` → `DealRow`). 사진이 없으면 빈 썸네일 칸만(부품과 같은 동작). */
function rowHtml(pin: CuratorSeedPin, handle: string, order: number): string {
  const img = (pin.thumbnail || pin.image_url || '').trim()
  const src = img ? cfImage(img, { width: CURATOR_THUMB_WIDTH, format: 'auto' }) || img : ''
  const pd = priceDisplay({ price: pin.price, original_price: pin.original_price, discount_rate: pin.discount_rate })
  const hasStrike = pin.original_price != null && pin.price != null && pd.showOriginal
  const unit = pin.deal_only === 1 ? '딜' : '원'
  const thumbStyle = pin.dominant_color ? ` style="background:${escAttr(pin.dominant_color)}"` : ''

  const priceLine = pin.price != null
    ? `<div class="${CURATOR_FS_CLASS.rowPriceLine}">` +
        (pd.discount > 0 ? `<span class="${CURATOR_FS_CLASS.rowDiscount}">${pd.discount}%</span>` : '') +
        `<span class="${CURATOR_FS_CLASS.rowPrice}">${escText(formatNumber(pin.price))}</span>` +
        `<span class="${CURATOR_FS_CLASS.rowUnit}">${unit}</span>` +
        (hasStrike
          ? `<span class="${CURATOR_FS_CLASS.rowStrike}">${escText(formatNumber(pin.original_price))}${unit}</span>`
          : '') +
      '</div>'
    : ''

  return (
    `<a href="/u/${escAttr(handle)}/p/${escAttr(String(pin.product_id ?? ''))}" class="${CURATOR_FS_CLASS.row}">` +
      `<div class="${CURATOR_FS_CLASS.rowThumb}"${thumbStyle}>` +
        (src
          ? `<img src="${escAttr(src)}" alt="${escAttr(pin.product_name || '')}" width="${CURATOR_THUMB_WIDTH}" height="${CURATOR_THUMB_WIDTH}"` +
            // ⚡ 2026-11-08 — 첫 화면 줄은 **지금 보이는 사진**이다. `loading="lazy"` 는 배치 계산 뒤로 미루고 우선순위도
            //   낮춰서, 라이브 `/u/jiwon1228` 첫 사진(7KB)이 스크립트 25개와 회선을 다투다 1.4초 뒤에 떴다(LCP 2.2s).
            //   ⇒ 서버가 그리는 줄은 즉시 받고, 첫 줄은 `fetchpriority="high"`(응답 헤더 preload 와 같은 주소 — `curatorLcpImage`).
            (order === 1 ? ' fetchpriority="high"' : '') +
            ` decoding="async" class="${CURATOR_FS_CLASS.rowThumbImg}">`
          : '') +
      '</div>' +
      `<div class="${CURATOR_FS_CLASS.rowBody}">` +
        `<p class="${CURATOR_FS_CLASS.rowEyebrow}">${pin.restaurant_name ? `${order} · ${escText(pin.restaurant_name)}` : order}</p>` +
        `<p class="${CURATOR_FS_CLASS.rowTitle}">${escText(pin.product_name || '')}</p>` +
        priceLine +
      '</div>' +
    '</a>'
  )
}

/**
 * `#root` 에 넣을 첫 화면 HTML. 만들 수 없으면 `''` → 호출부가 기존 로더로 폴백(무회귀).
 *
 * @param ssrPayload `__SSR_INITIAL_CURATOR__` 원문
 * @param loaderHtml 기존 URDEAL 로더(첫 화면 **아래**에 붙는다 — 아직 오는 중이라는 정직한 신호)
 */
export function buildCuratorFirstScreen(ssrPayload: string, loaderHtml: string, isMobile = true): string {
  try {
    const d = JSON.parse(ssrPayload) as CuratorSeed
    const c = d?.curator
    if (!d?.success || !c?.handle || !c?.name) return ''
    // 사업자 유어샵은 React 가 `SellerPublicPage` 를 그린다 — 레이아웃이 통째로 다르다.
    if (d.linked_seller) return ''
    const pins = Array.isArray(d.pins) ? d.pins : []
    // 빈 유어샵은 `EmptyUrShop`(주인/방문자 문구가 갈린다) → 그리지 않는다.
    if (pins.length === 0) return ''

    // 공유 = 빈 원 하나. 아이콘 path 는 옮기지 않는다(머리말 참조).
    // 🪑 2026-11-01: `관리` 자리 예약은 **없앴다**. 버튼이 이름 줄을 떠나(로고 줄로) 이름 칸 폭이
    //   주인/방문자에서 구조적으로 같아졌고, 줄 높이도 공유(h-9)와 관리(h-9)가 같아 안 바뀐다.
    //   ⇒ 서버가 공유 한 칸만 예약해도 주인 화면과 높이가 같다(`CuratorHeader` 의 🪑 주석과 쌍).
    const cluster = `<div class="${CURATOR_FS_CLASS.cluster}"><span class="${CURATOR_FS_CLASS.iconBtn}"></span></div>`

    // 👤 얼굴(2026-10-14 대표 확정 유어샵 A) — `CuratorHeader` 와 같은 URL(cfImage 112·cover)·같은 유달이.
    const photo = (c.profile_image || '').trim()
    const photoSrc = photo ? cfImage(photo, { width: 80, height: 80, fit: 'cover' }) || photo : ''
    const avatar =
      `<div class="${CURATOR_FS_CLASS.avatar}">` +
        (photoSrc
          ? `<img src="${escAttr(photoSrc)}" alt="" width="40" height="40" class="${CURATOR_FS_CLASS.avatarPhoto}">`
          : `<img src="${escAttr(SHARE_MASCOT_SRC)}" alt="" width="40" height="40" class="${CURATOR_FS_CLASS.avatarUdal}">`) +
      '</div>'

    // 📊 이름 아래 한 줄 — 숫자는 화면과 같은 함수(`curatorSoldTotal`)로. SNS 는 이름표 **자리만**(글자는 브랜드명 그대로).
    const sold = curatorSoldTotal(c)
    const num = (n: number) => `<b class="${CURATOR_FS_CLASS.statNum}">${escText(formatNumber(n))}</b>`
    const statsText =
      `<span>이용권 ${num(pins.length)}</span>` +
      (sold > 0 ? `<span> · </span><span>누적 구매 ${num(sold)}</span>` : '')
    // 🔒 화면(`CuratorHeader`)과 같은 판정 — 엉뚱한 주소면 이름표가 없고, 두 곳이 갈리면 마운트 때 줄이 바뀐다.
    // 📈 2026-11-03 유어샵 B + SNS: 연동 팔로워 수가 있으면 [로고 + 1.2만] — 화면(`snsPillText`)과 같은 글자.
    const fl = (p: 'youtube' | 'instagram' | 'tiktok', name: string) => { const n = c.sns_followers?.[p]; return n == null ? name : snsFollowerLabel(n) }
    const snsNames = [snsLinkStatus('youtube', c.youtube_url).kind === 'ok' && fl('youtube', 'YouTube'), snsLinkStatus('instagram', c.instagram_url).kind === 'ok' && fl('instagram', 'Instagram'), snsLinkStatus('tiktok', c.tiktok_url).kind === 'ok' && fl('tiktok', 'TikTok')].filter(Boolean) as string[]
    const snsHtml = snsNames.length
      ? `<div class="${CURATOR_FS_CLASS.snsGroup}">` +
          snsNames.map((n) => `<span class="${CURATOR_FS_CLASS.snsHit}"><span class="${CURATOR_FS_CLASS.snsPill}"><span style="display:inline-block;width:15px;height:15px"></span>${n}</span></span>`).join('') +
        '</div>'
      : ''
    const statsRow = `<div class="${CURATOR_FS_CLASS.statsRow}"><p class="${CURATOR_FS_CLASS.stats}">${statsText}</p>${snsHtml}</div>`

    // 🏷️ 2026-11-01 (대표 확정 2안): 이름 글자 크기는 화면(`CuratorHeader`)과 **같은 함수**로 정한다.
    //   글자만 보고 정하므로 서버와 화면의 답이 같고, 그래서 마운트 때 머리 높이가 안 튄다.
    const nameSize = ushopNameSizePx(c.name)

    const header =
      `<header class="${CURATOR_FS_CLASS.header}"><div class="${CURATOR_FS_CLASS.headerInner}">` +
        // 맨 윗줄 — 로고(모바일만) + 버튼 묶음(항상, 오른쪽).
        // 🩸 `<a>` 를 빼면 **바가 5px 낮아진다**(실측 36 → 31). 로고 span 은 `inline-flex` 라
        //   직접 flex 아이템이 되면 19px 이지만, React 는 `<Link>` 로 감싸고 그 인라인 요소의
        //   줄박스가 24px 다. 감싸는 것 자체가 치수를 만든다.
        `<div class="${CURATOR_FS_CLASS.brandBar}">`+
          `<a href="/" aria-label="유어딜 홈" class="${CURATOR_FS_CLASS.brandLogo}">${logoHtml(CURATOR_LOGO_SIZE)}</a>` +
          cluster +
        '</div>' +
        `<div class="${CURATOR_FS_CLASS.headCard}">` +
        `<div class="${CURATOR_FS_CLASS.nameRow}">` +
          avatar +
          `<div class="${CURATOR_FS_CLASS.nameCol}">` +
            `<div class="${CURATOR_FS_CLASS.nameLine}"><h1 style="font-size:${nameSize}px" class="${CURATOR_FS_CLASS.h1}">${escText(c.name)}</h1></div>` +
            (c.bio ? `<p class="${CURATOR_FS_CLASS.bio}">${escText(c.bio)}</p>` : '') +
          '</div>' +
        '</div>' +
        // 핀이 1개 이상일 때만 첫 화면을 그리므로 숫자 줄은 늘 있다(화면도 pins>0 이면 그린다).
        statsRow +
        `<div class="${CURATOR_FS_CLASS.headerPad}"></div>` +
        '</div>' +
      '</div></header>'

    // 검색창은 핀 12개 이상일 때만 뜬다 — 자리 **높이만** 예약(입력칸 내용은 안 그린다).
    const search = pins.length >= CURATOR_SEARCH_MIN_PINS
      ? `<div class="${CURATOR_FS_CLASS.searchWrap}"><div class="${CURATOR_FS_CLASS.searchBox}"></div></div>`
      : ''

    // 칩·정렬 줄 — `empty:hidden` 이라 빈 div 로는 접힌다 ⇒ invisible 칩 하나로 높이를 만든다.
    // 🩸 칩만 넣으면 줄이 **1px 낮다**(실측 44 vs 45). 칩은 `-mb-px` 로 1px 올라앉고, 줄의 높이를
    //   정하는 것은 그 옆 **정렬 버튼 칸**(`ml-auto shrink-0`, 음수 마진 없음 → 36px)이다.
    // 🔴 2026-11-01: 둘 다 **화면이 그릴 때만** 예약한다. 종전엔 무조건 예약해서, 분류가 하나뿐이거나
    //   (`PinCategoryChips` 가 null) 진열이 적어 정렬이 안 뜨는 유어샵에서는 서버가 그린 줄을
    //   마운트가 **통째로 접었다**(라이브 `/u/jiwon1228` 이 그 경우다 — 이용권 1개). 판정은 화면과
    //   **같은 함수**(`showUShopChips`/`showUShopSort`)라 갈릴 수 없다. 둘 다 거짓이면 빈 div 를
    //   내보내고 `empty:hidden` 이 여백까지 접는다 — React 도 같은 모양이 된다.
    const chips =
      `<div class="${CURATOR_FS_CLASS.chipsRow}">` +
        (showUShopChips(pins) ? `<span class="${CURATOR_FS_CLASS.chip} invisible">&nbsp;</span>` : '') +
        (showUShopSort(pins) ? `<div class="${CURATOR_FS_CLASS.sortSlot}"><span class="${CURATOR_FS_CLASS.sortBtn} invisible">&nbsp;</span></div>` : '') +
      '</div>'

    const ordered = curatorHomePins(pins)
    const rows = ordered
      .slice(0, CURATOR_FS_ROWS)
      .map((p, i) => rowHtml(p, c.handle!, i + 1))
      .join('')

    // 로더는 첫 화면 **아래**로 — `min-height:100dvh` 그대로면 문서가 화면보다 길어진다.
    const shortLoader = loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')

    // 🧷 `id="ur-first-screen"` — 클라(`lib/boot-first-screen.ts`)가 이 **노드 자체**를 들고 있다가
    //   Suspense 폴백에 도로 붙인다. 그 장치는 경로를 안 가리므로 id 만 같으면 그대로 적용된다.
    return (
      `<div id="ur-first-screen" class="${CURATOR_FS_CLASS.root}">` +
        // 🖥️ 2026-11-09 PC: 전역 상단 네비 높이 예약(홈·상세와 같은 상수). 폰·크롤러엔 없다(폰은 네비를 마운트하지 않는다).
        (isMobile ? '' : `<div class="${PC_HOME_FS.topnav}"><div class="${PC_HOME_FS.topnavRow1}"></div><div class="${PC_HOME_FS.topnavRow2}"></div></div>`) +
        `<div class="${CURATOR_FS_CLASS.pcGrid}">` +
          `<div class="${CURATOR_FS_CLASS.side}">${header}</div>` +
          `<div class="${CURATOR_FS_CLASS.main}">${search}${chips}` +
            `<div class="${CURATOR_FS_CLASS.rowsCard}"><div class="${CURATOR_FS_CLASS.rows}">${rows}</div></div>` +
          '</div>' +
        '</div>' +
        // 📰 2026-10-11: 첫 화면은 진열 **줄 4개**만 그린다 — 유어샵은 공유로 퍼지는 표면이라
        //   담긴 것이 무엇인지 크롤러가 알아야 그 가게 이름으로 검색될 때 잡힌다. 사람에겐 안 보인다.
        buildCuratorNoscript(d) +
      '</div>' + shortLoader
    )
  } catch {
    return '' // seed 파싱 실패 — 로더로 폴백(치명 아님)
  }
}
