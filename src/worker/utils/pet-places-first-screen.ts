/**
 * 🐶 부산 애견 동반 안내(`/pet/busan`) 첫 화면을 서버가 그린다 (2026-12-23 대표 "응 만들어줘").
 * 검색으로 들어오는 화면이라 앱 코드를 기다리지 않고 제목 · 살 수 있는 이용권 · 구 칩 · 처음 열두 곳을 그린다.
 * 모양과 문구는 `shared/pet-places-page.ts` 한 벌이고, 앱은 같은 응답(`__SSR_INITIAL_PETPLACES__`)으로 이어 받는다.
 */
import { PET_CLS as C, PET_COPY as T, parsePetPlaces, petConditions, petMapHref, petMeta, petNoPlaces, type PetPlace } from '../../shared/pet-places-page'
import { FEED_PC_GRID } from '../../shared/deal-card-grid'
import { cfImage } from '../../utils/cf-image'
import { cardHtml } from './deal-card-first-screen'
import { pcTopNavBlockHtml } from './pc-topnav-first-screen'

export const PET_FS_ROWS = 12
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function row(p: PetPlace): string {
  return `<div class="${C.row}"><div class="${C.rowBody}"><div class="${C.name}">${esc(p.name)}</div><div class="${C.meta}">${esc(petMeta(p))}</div>` +
    petConditions(p).map((x) => `<div class="${C.cond}">${esc(x)}</div>`).join('') +
    `<a href="${esc(petMapHref(p))}" target="_blank" rel="noopener noreferrer" class="${C.map}">${T.map}</a></div>` +
    (p.img ? `<img src="${esc(cfImage(p.img, { width: 160 }))}" alt="" width="80" height="80" loading="lazy" class="${C.img}">` : '') + `</div>`
}

export function buildPetPlacesFirstScreen(seedJson: string | null, loaderHtml: string, pcPath?: string): string {
  const d = parsePetPlaces(seedJson)
  const deals = d?.deals.length ? `<h2 class="${C.h2}">${T.deals}</h2><div class="${C.deals}"><div class="${FEED_PC_GRID}">${d.deals.map((p) => cardHtml(p as never, true)).join('')}</div></div>` : ''
  const none = petNoPlaces(d)
  const chips = d?.gus.length
    ? `<div class="${C.chips}"><button type="button" class="${C.chip} ${C.chipOn}">${T.all}</button>` + d.gus.map((g) => `<button type="button" class="${C.chip} ${C.chipOff}">${esc(g.k)} ${Number(g.n) || 0}</button>`).join('') + `</div>`
    : d ? '' : `<div class="${C.chipsHold}" aria-hidden="true"></div>`
  const list = d?.places.length ? `<div class="${C.list}">${d.places.slice(0, PET_FS_ROWS).map(row).join('')}</div>` : d ? `<p class="${C.empty}">${T.empty}</p>` : ''
  const body = `<div class="${C.page.replace('min-h-[100dvh] ', '')}"><div class="${C.wrap}"><h1 class="${C.h1}">${T.h1}</h1><p class="${C.sub}">${none ? T.subDealsOnly : T.sub}</p>${none ? '' : `<p class="${C.intro}">${T.intro}</p>`}${deals}${none ? '' : `<h2 class="${C.h2}">${T.places}</h2>${chips}${list}`}</div></div>`
  return `<div id="ur-first-screen">${pcPath ? pcTopNavBlockHtml(pcPath) : ''}${body}</div>${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}
