/**
 * 🔎 검색 화면(`/search`) 서버 첫 화면 (2026-11-10).
 *
 * 라이브 실측(폰 4G · CPU 4배): HTML 0.3~0.5s 에 다 왔는데 **첫 그림 2.25s** — 헤더(뒤로 · 검색창 · 가방)와 빈 검색 안내
 * (유달이 · 두 줄 문구)는 전부 고정 모양인데 앱 코드가 다 와야 그려졌다. 홈 머리의 돋보기를 누르면 바로 보는 화면이다.
 *
 * 그리는 것: [헤더(검색어가 있으면 입력창에 되돌려 넣는다)] + [검색어 없음: 유달이 + 안내 두 줄] + 그 아래 로더.
 *   검색어가 있으면 헤더만 그리고 결과 자리는 로더다(결과는 API 가 와야 안다 — 여기서 self-fetch 를 더하지 않는다: 새 캐시 키 0).
 * 그리지 않는 것: 최근 검색어(기기 저장값 — 바로 뒤 스크립트가 **있으면 안내 그림을 걷어낸다**, React 가 그 자리에 칩을 그린다) ·
 *   인기 검색어(API) · 아이콘 그림(뒤로·가방은 같은 크기의 빈 칸 — 두 벌 금지; 돋보기만 공유 path 로 그린다).
 *
 * 🖥️ PC(2026-12-24): 앱은 풀폭이고 검색창은 전역 네비 하나다 → [상단 네비] + [본문]. 결과는 홈과 같은 사진 카드 격자다.
 *   종전엔 옛 규칙(430 액자)으로 그려서 앱이 켜지는 순간 화면이 넓어졌다.
 */
import { SEARCH_CLS, searchCopyOf, SEARCH_LENS, SEARCH_HERO_MASCOT, RECENT_SEARCHES_KEY, searchQueryOf, SR_CLS, SR_COPY, SR_SERVER_ROWS, SR_LIST_MOTION_CSS, SR_LIST_MOTION_REDUCE_CSS, SR_PRICE_RANGE, SR_SERVER_ROWS_ATTR, type SearchScope } from '../../shared/search-page'
import { esc, escAttr, passRowHtml, type SeedRow } from './pass-row-html'
import { priceDisplay } from '../../shared/price-display'
import { searchRowVisible } from './search-thumb-preload'
import { UDAL_HELLO_SRC, UDAL_HELLO_ART } from '../../shared/mascot-art'
import { FEED_PC_GRID } from '../../shared/deal-card-grid'
import { cardHtml } from './deal-card-first-screen'
import { HOME_CARD_IMG_WIDTH_LG } from '../../shared/home-card-image'
import { pcTopNavBlockHtml } from './pc-topnav-first-screen'

export { searchQueryOf } // 2026-11-10 shared/search-page.ts 로 옮겼다(시드 경로도 같은 함수) — 워커·가드가 여기서도 읽는다

/** 헤더 — `SearchHeader` 쉬는 상태(포커스 전 · 제안 닫힘)와 같은 모양. 검색어가 있으면 `value` 로 되돌린다. */
function header(query: string, scope: SearchScope): string {
  const lens = `<svg viewBox="0 0 24 24" class="${SEARCH_CLS.lensSvg}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="ur-sm-lens" d="${SEARCH_LENS.lens}"></path><path class="ur-sm-arrow" d="${SEARCH_LENS.arrow}"></path></svg>`
  return `<div class="${SEARCH_CLS.header}"><div class="${SEARCH_CLS.headerRow}">` +
    `<span class="${SEARCH_CLS.iconBtn}" aria-hidden="true"><span class="${SEARCH_CLS.backIcon} block"></span></span>` +
    `<div class="${SEARCH_CLS.field}"><div class="${SEARCH_CLS.form}">` +
    `<span class="${SEARCH_CLS.lensBtn} ${SEARCH_CLS.lensIdle}" aria-hidden="true">${lens}</span>` +
    `<input type="text" readonly value="${escAttr(query)}" placeholder="${escAttr(searchCopyOf(scope).placeholder)}" class="${SEARCH_CLS.inputBase} ${SEARCH_CLS.inputIdle}">` +
    `</div></div>` +
    `<span class="${SEARCH_CLS.iconBtn}" aria-hidden="true"><span class="${SEARCH_CLS.bagIcon} block"></span></span>` +
    `</div></div>`
}

/** 빈 검색 안내 — `SearchStates` 의 '검색어를 입력해주세요'(최근 검색어가 없을 때) 와 같은 모양. `Udal` 과 같은 `<img>`. */
function hero(scope: SearchScope): string {
  const w = SEARCH_HERO_MASCOT.width
  const h = Math.round((w * UDAL_HELLO_ART.h) / UDAL_HELLO_ART.w)
  const img = `<img src="${UDAL_HELLO_SRC}" alt="" aria-hidden="true" draggable="false" width="${w}" height="${h}" loading="eager" fetchpriority="high" decoding="async" data-udal="hello" class="select-none pointer-events-none ${SEARCH_CLS.heroMascot}" style="width:${w}px;height:auto">`
  return `<div class="${SEARCH_CLS.hero}" data-search-hero="">${img}<p class="${SEARCH_CLS.heroTitle}">${esc(searchCopyOf(scope).heroTitle)}</p><p class="${SEARCH_CLS.heroSub}">${esc(searchCopyOf(scope).heroSub)}</p></div>`
}

/** 최근 검색어가 기기에 있으면 안내 그림을 걷어낸다 — 그 사람은 마운트 때 그 자리에 최근 검색어 칩을 본다(`SearchStates`). */
export function searchFirstScreenGuardScript(nonce: string): string {
  const js = `(function(){try{var r=JSON.parse(localStorage.getItem('${RECENT_SEARCHES_KEY}')||'[]');if(Array.isArray(r)&&r.length){var n=document.querySelector('#ur-first-screen [data-search-hero]');if(n)n.remove()}}catch(e){}})()`
  return `<script nonce="${escAttr(nonce)}">${js}</script>`
}

/**
 * 결과 구역 — [총 N개 · 관련도순] + 앞 `SR_SERVER_ROWS` 줄. 시드가 없거나(마감 초과) 보일 줄이 0이면 '' (그땐 종전대로 로더).
 * 고르는 줄은 `SearchPage` 의 첫 렌더와 같다: 범위 필터(`searchRowVisible`) + 가격 기본 범위, 정렬은 관련도(응답 순서).
 */
export function searchResultsHtml(ssrPayload: string | null | undefined, scope: SearchScope, isMobile = true): string {
  try {
    if (!ssrPayload || scope === 'exchange') return '' // 교환권 카드는 앱이 그린다(`SearchResultList`)
    const parsed = JSON.parse(ssrPayload) as { data?: SeedRow[] }
    if (!Array.isArray(parsed?.data)) return ''
    const rows = parsed.data.filter((p) => { const price = priceDisplay(p).price; return price >= SR_PRICE_RANGE.min && price <= SR_PRICE_RANGE.max && searchRowVisible(p, scope) })
    if (rows.length === 0) return ''
    const chevron = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="${SR_CLS.sortChevron}" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>`
    const bar = `<div class="${SR_CLS.bar}"><div class="${SR_CLS.barRow}"><div class="${SR_CLS.countWrap}">` +
      `<span class="${SR_CLS.countText}">${SR_COPY.prefix}</span><span class="${SR_CLS.countNum}">${rows.length}</span><span class="${SR_CLS.countText}">${SR_COPY.suffix}</span></div>` +
      `<div class="${SR_CLS.sortWrap}"><span class="${SR_CLS.sortBtn} ${SR_CLS.sortBtnTail}"><span class="${SR_CLS.sortLabel}">${SR_COPY.sortRelevance}</span>${chevron}</span></div></div></div>`
    if (!isMobile) return `${bar}<div class="${FEED_PC_GRID}" ${SR_SERVER_ROWS_ATTR}="">${rows.slice(0, SR_SERVER_ROWS).map((p, i) => cardHtml(p as never, i < 4, undefined, false, HOME_CARD_IMG_WIDTH_LG)).join('')}</div>`
    const list = `<div class="${SR_CLS.list} ${SR_CLS.listMotion}" ${SR_SERVER_ROWS_ATTR}="">${rows.slice(0, SR_SERVER_ROWS).map((p, i) => passRowHtml(p, i < 4)).join('')}</div>`
    return `<style>${SR_LIST_MOTION_CSS}${SR_LIST_MOTION_REDUCE_CSS}</style>${bar}${list}`
  } catch { return '' }
}

/**
 * @param isMobile 폰·크롤러면 화면 그대로. PC 면 [상단 네비 + 본문](폰 검색 헤더는 CSS 로 숨는다 — `md:hidden`).
 */
export function buildSearchFirstScreen(query: string, loaderHtml: string, nonce: string, isMobile = true, resultsHtml = '', scope: SearchScope = 'voucher'): string {
  const body = query
    ? `<div class="${SEARCH_CLS.content}">${resultsHtml}</div>`
    : `<div class="${SEARCH_CLS.content}"><div class="${SEARCH_CLS.states}">${hero(scope)}</div></div>`
  const page = `<div class="${SEARCH_CLS.root}">${header(query, scope)}${body}</div>`
  // 🧷 노드 id 는 다른 첫 화면과 같다 — `lib/boot-first-screen.ts` 가 이 노드를 Suspense 폴백에 도로 붙인다.
  return `<div id="ur-first-screen">${isMobile ? '' : pcTopNavBlockHtml('/search')}${page}</div>${query ? '' : searchFirstScreenGuardScript(nonce)}${query && resultsHtml ? '' : loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}
