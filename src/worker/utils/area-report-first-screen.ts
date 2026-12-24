/**
 * 📊 상권 리포트 첫 화면을 서버가 그린다 (2026-12-23 대표 "응 모두 해줘").
 *   라이브 실측(폰 4G · CPU 4배 3회): `/area-report/서울` 첫 글자 1.5~1.6초, 밀림 0.009.
 *   그리는 것: 제목 · 소개 · 지역 칩 · 새로 연 곳 수 · 업종별 수 · 최근 개업. 모양과 문구는 `shared/area-report-page.ts` 한 벌이고,
 *   같은 응답(`__SSR_INITIAL_AREA__`)으로 앱도 첫 렌더한다. 시드가 없으면(마감 초과) 제목·소개와 칩 자리만 그린다.
 */
import { AREA_CLS as C, AREA_COPY as T, AREA_KIND_LABEL, areaAsOf, areaNum, areaOf, areaRecentMeta, areaTitle, parseArea } from '../../shared/area-report-page'
import { openingName } from '../../shared/opening-kind'
import { pcTopNavBlockHtml } from './pc-topnav-first-screen'

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 상권 리포트 주소가 아니면 ''(호출부가 종전 로더). */
export function buildAreaReportFirstScreen(pathname: string, seedJson: string | null, loaderHtml: string, pcPath?: string): string {
  const region = areaOf(pathname)
  if (region === null) return ''
  const d = parseArea(seedJson, region)
  const chips = d && !region ? '' : !d ? `<div class="${C.chipsHold}" aria-hidden="true"></div>` : d.regions.length
    ? `<div class="${C.chips}">` + d.regions.map((r) => `<button type="button" class="${C.chip} ${region === r.k ? C.chipOn : C.chipOff}">${esc(r.k)}</button>`).join('') + `</div>` : ''
  let main = ''
  if (d && !region) main = d.regions.length ? `<h2 class="${C.pick}">${T.pick}</h2><div class="${C.pickList}">` + d.regions.map((r) => `<button type="button" class="${C.pickRow}"><span class="${C.dt}">${esc(r.k)}</span><span class="${C.dd}">${areaNum(r.n)}곳</span></button>`).join('') + `</div>` : ''
  else if (d?.byCategory?.length) {
    main = `<p class="${C.total}">${T.total}<span class="${C.totalNum}">${areaNum(d.totals?.opened_90d)}곳</span></p>${areaAsOf(d) ? `<p class="${C.asOf}">${areaAsOf(d)}</p>` : ''}<dl class="${C.dl}">` +
      d.byCategory.map((r) => `<div class="${C.row}"><dt class="${C.dt}">${esc(AREA_KIND_LABEL[r.k] ?? r.k)}</dt><dd class="${C.dd}">${areaNum(r.opened_90d)}곳</dd></div>`).join('') + `</dl>`
    if (d.recent?.length) main += `<div class="${C.recentBox}"><h2 class="${C.recentH2}">${T.recent}</h2><ul class="${C.recentUl}">` +
      d.recent.map((r) => `<li class="${C.recentLi}"><span class="${C.recentName}">${esc(openingName(r.biz_name))}</span><span class="${C.recentMeta}">${esc(areaRecentMeta(r))}</span></li>`).join('') + `</ul></div>`
  }
  const body = `<div class="${C.page.replace('min-h-[100dvh] ', '')}"><div class="${C.wrap}"><h1 class="${C.h1}">${esc(areaTitle(region))}</h1><p class="${C.sub}">${T.sub}</p>${chips}${main}</div></div>`
  return `<div id="ur-first-screen">${pcPath ? pcTopNavBlockHtml(pcPath) : ''}${body}</div>${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}
