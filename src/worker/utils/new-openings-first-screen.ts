/**
 * 🎉 새 가게(`/new-openings`) 첫 화면을 서버가 그린다 (2026-12-23 대표 "새 가게 화면도 서버가 먼저 그리게 고쳐줘").
 *
 * 라이브 실측(폰 4G · CPU 4배 3회): 첫 글자 1.5~2.0초. 앱 코드와 응답이 다 와야 그렸다.
 * 그리는 것: 제목 · 한 줄 · 지역 칩 · 처음 가게 열두 곳. 모양과 문구는 `shared/new-openings-page.ts` 한 벌이다.
 * 같은 응답을 `__SSR_INITIAL_OPENINGS__` 로 실어 앱도 그것으로 첫 렌더한다(요청을 또 안 한다).
 * 시드가 없으면(마감 초과) 제목·소개와 칩 자리만 그리고 아래는 로더. 앱의 첫 렌더와 같은 모양이다.
 */
import { OPENINGS_CLS as C, OPENINGS_COPY as T, openingDay, openingMeta, parseOpenings, type Opening } from '../../shared/new-openings-page'
import { openingName } from '../../shared/opening-kind'
import { pcTopNavBlockHtml } from './pc-topnav-first-screen'

/** 서버가 그리는 가게 수. 폰 첫 화면 다섯 · PC 세 열 네 줄. */
export const OPENINGS_FS_CARDS = 12
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function card(o: Opening): string {
  const d = openingDay(o.apv_perm_ymd)
  return `<div class="${C.card}"><div class="${C.row}"><div class="min-w-0"><div class="${C.name}">${esc(openingName(o.biz_name))}</div>` +
    `<div class="${C.meta}">${esc(openingMeta(o))}</div>${o.addr_road ? `<div class="${C.addr}">${esc(o.addr_road)}</div>` : ''}</div>` +
    `<span class="${C.day} ${d === '오늘' ? C.dayNew : C.dayOld}">${d}</span></div></div>`
}

export function buildNewOpeningsFirstScreen(seedJson: string | null, loaderHtml: string, pcPath?: string): string {
  const d = parseOpenings(seedJson)
  const chips = d?.regions.length
    ? `<div class="${C.chips}"><button type="button" class="${C.chip} ${C.chipOn}">${T.all}</button>` +
      d.regions.map((r) => `<button type="button" class="${C.chip} ${C.chipOff}">${esc(r.k)} ${Number(r.n) || 0}</button>`).join('') + `</div>`
    : `<div class="${C.chipsHold}" aria-hidden="true"></div>`
  const list = d?.openings.length ? `<div class="${C.list}">${d.openings.slice(0, OPENINGS_FS_CARDS).map(card).join('')}</div>` : ''
  // 바깥 판에서 높이만 뺀다(로더가 바로 아래 온다).
  const body = `<div class="${C.page.replace('min-h-[100dvh] ', '')}"><div class="${C.wrap}"><h1 class="${C.h1}">${T.h1}</h1><p class="${C.sub}">${T.sub}</p>${chips}${list}</div></div>`
  return `<div id="ur-first-screen">${pcPath ? pcTopNavBlockHtml(pcPath) : ''}${body}</div>${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}
