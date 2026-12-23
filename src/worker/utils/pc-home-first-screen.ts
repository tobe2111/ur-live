/**
 * 🖥️ PC 홈(`/`)의 **서버가 그리는 첫 화면** (2026-11-09 처음 · 2026-12-24 대표 "시안 1" 로 새로 짬).
 *
 * 그리는 것 — 어긋날 수 없는 것만:
 *   1. 상단 네비(`pcTopNavRowsHtml`) — 홈 '전체' 에서는 종류 메뉴를 뺀다(바로 아래 종류 다섯과 같은 버튼).
 *   2. 지역 그림 · 찾기 판 · 종류 다섯 — `PcHomeFinder` 와 같은 상수. 자료가 필요 없어 언제나 그린다.
 *      지역 이름과 그림은 쿠키로 안다(그림 쿠키는 폰 홈과 같은 `ur_home_hero`). 없으면 전국.
 *   3. 첫 어드민 섹션 한 줄. 그 아래(숙소 칸 · 둘째 섹션 · 지역 · 유어쇼츠)는 로더.
 * 안 그리는 것: 유달이 · 종류 아이콘(같은 크기 빈칸) — 번들 그림이라 서버가 주소를 모른다. 자리는 안 밀린다.
 *
 * ## 못 보는 것
 *   - 프로모 바(`/api/promo-bar`, 어드민이 켜면 네비 위에 띠) — 켜지면 그 높이만큼 한 번 민다.
 *   - 가로 768 미만의 데스크톱 UA — `hidden md:block` 이라 아무것도 안 그린다. `HomeRoute` 의 분기와 같은 경계.
 */
import { PC_HOME_FS as F, PC_FINDER_COPY as T, PC_HOME_CATS, pcFinderTitle, PC_SECTION_CLS as SC, PC_SECTION_MAX_CARDS } from '../../shared/pc-home-first-screen'
import type { RegionHero } from '../../shared/home-region-hero'
import { escAttr, escText, cardHtml, type SectionsSeed } from './home-first-screen'
import { pcTopNavRowsHtml } from './pc-topnav-first-screen'
import { HOME_CARD_ABOVE_FOLD, HOME_CARD_IMG_WIDTH_LG } from '../../shared/home-card-image'
import { isHomeVisibleProduct } from '../../shared/deal-cats'
import { resolveSectionMoreHref, isDeadEndHref } from '../../components/home/section-more-href'

/** 지역 그림 + 찾기 판 + 종류 다섯. 누를 수 있는 것은 링크뿐이다(고르기 창은 앱이 켜진 뒤). */
export function pcFinderHtml(regionLabel: string, scene: RegionHero | null): string {
  const cell = (cls: string, label: string, value: string) =>
    `<div class="${cls}"><span class="${F.finderLabel}">${label}</span><span class="block ${F.finderValue}">${escText(value)}</span></div>`
  const cats = PC_HOME_CATS.map((c) => `<a href="${escAttr(c.to)}" class="${F.cat}"><span class="w-9 h-9" aria-hidden="true"></span>${c.label}</a>`).join('')
  const img = scene ? `<img src="${escAttr(scene.src)}" alt="" aria-hidden="true" fetchpriority="high" decoding="async" class="${F.sceneImg}">` : ''
  return `<div class="${F.top}"><div class="${F.scene}">${img}</div><div class="${F.topInner}"><div class="${F.finder}">` +
    `<p class="${F.finderTitle}">${escText(pcFinderTitle(scene?.label))}</p><p class="${F.finderSub}">${T.sub}</p>` +
    `<div class="${F.finderRow}">${cell(F.finderCell, T.region, regionLabel || '전국')}${cell(F.finderCell, T.cat, '전체')}${cell(F.finderCellLast, T.price, T.anyPrice)}` +
    `<span class="${F.finderBtn} inline-flex items-center">${T.submit}</span></div></div></div></div>` +
    `<div class="${F.container.replace(' pb-10', '')}"><nav aria-label="이용권 종류" class="${F.cats}">${cats}</nav></div>`
}

/**
 * 첫 어드민 섹션 한 줄(제목 · 더보기 · 카드 가로 줄). 화면 `HomeSections`(rail) 와 같은 마크업.
 *   위치 정렬 섹션(`near`)이 첫째면 그리지 않는다 — 부제가 손님 위치에 달려 서버가 모른다.
 *   둘째 섹션부터는 안 그린다: 사이에 숙소 칸이 서는데 그 자료가 서버 시드에 없어, 그리면 앱이 켜질 때 밀린다.
 */
export function pcFirstSectionHtml(sectionsSeedJson: string | null | undefined): string {
  if (!sectionsSeedJson) return ''
  type Sec = { title?: string | null; subtitle?: string | null; near?: boolean; more_href?: string | null; products?: Parameters<typeof cardHtml>[0][] }
  let visible: Sec[]
  try {
    const parsed = JSON.parse(sectionsSeedJson) as SectionsSeed
    visible = (parsed?.data ?? [])
      .map((x) => (Array.isArray(x?.products) ? { ...x, products: x.products.filter(isHomeVisibleProduct) } : x))
      .filter((x) => Array.isArray(x?.products) && x.products.length > 0) as Sec[]
  } catch { return '' }
  return pcSectionHtml(visible[0], true)
}

function pcSectionHtml(sec: { title?: string | null; subtitle?: string | null; near?: boolean; more_href?: string | null; products?: Parameters<typeof cardHtml>[0][] } | undefined, isFirst: boolean): string {
  if (!sec || sec.near || !sec.title) return ''
  const products = (sec.products ?? []).filter((p) => p && p.id != null).slice(0, PC_SECTION_MAX_CARDS)
  if (products.length === 0) return ''
  const more = resolveSectionMoreHref(sec.more_href)
  const moreHtml = more && !isDeadEndHref(more) ? `<a href="${escAttr(more)}" class="${SC.more}">더보기</a>` : ''
  const head = `<div class="${SC.head}"><div class="${SC.headText}"><h3 class="${SC.title}">${escText(sec.title)}</h3>` +
    (sec.subtitle ? `<p class="${SC.sub}">${escText(sec.subtitle)}</p>` : '') + `</div>${moreHtml}</div>`
  // 첫 섹션만 앞 4장 eager(화면 `aboveFold={i < 4 && sIdx === 0}`) — 둘째부터는 lazy.
  const cards = products.map((p, i) => cardHtml(p, isFirst && i < HOME_CARD_ABOVE_FOLD, undefined, false, HOME_CARD_IMG_WIDTH_LG)).join('')
  return `<section class="${SC.panel}">${head}<div class="${SC.railWrap}"><div class="${SC.rail}">${cards}</div></div></section>`
}

/**
 * `#root` 에 넣을 첫 화면 HTML. 노드 id `ur-first-screen` 은 폰 홈·상세와 같다(`lib/boot-first-screen.ts` 가 이 노드를 들고 간다).
 */
export function buildPcHomeFirstScreen(loaderHtml: string, sectionsSeedJson?: string | null, regionLabel = '', scene: RegionHero | null = null): string {
  const [navRow1, navRow2] = pcTopNavRowsHtml('/').split('\u0000')
  const body = `<div class="hidden md:block">` +
    `<div class="${F.topnav}"><div class="${F.topnavRow1}">${navRow1}</div><div class="${F.topnavRow2}">${navRow2}</div></div>` +
    `<div class="${F.field}">${pcFinderHtml(regionLabel, scene)}<div class="${F.container} mt-12">${pcFirstSectionHtml(sectionsSeedJson)}${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}</div></div>` +
    '</div>'
  return `<div id="ur-first-screen">${body}</div>`
}
