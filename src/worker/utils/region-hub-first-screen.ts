/**
 * 🗺️ 지역 목록(`/region`) 첫 화면을 서버가 그린다 (2026-12-23 대표 "응 모두 해줘").
 *   라이브 실측(폰 4G · CPU 4배 3회): 첫 글자 1.6~1.8초, 밀림 0.019. 로더가 목록으로 바뀌며 밀렸다.
 *   그리는 것: 빵부스러기 · 제목 · 지역 전부. 모양과 문구는 `shared/region-hub-page.ts` 한 벌이고,
 *   같은 응답(`__SSR_INITIAL_REGIONS__`)으로 앱도 첫 렌더한다. 시드가 없으면 머리만 그리고 아래는 로더.
 */
import { REGION_HUB_CLS as C, REGION_HUB_COPY as T, splitRegions } from '../../shared/region-hub-page'
import { regionPath, type SidoStat } from '../../shared/constants/region-slugs'
import { pcTopNavBlockHtml } from './pc-topnav-first-screen'

const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function buildRegionHubFirstScreen(regionsJson: string | null, loaderHtml: string, pcPath?: string): string {
  let regions: SidoStat[] = []
  try {
    const r = regionsJson ? JSON.parse(regionsJson) as { success?: boolean; data?: SidoStat[] } : null
    if (r?.success && Array.isArray(r.data)) regions = r.data
  } catch { /* 시드 없음 */ }
  const { wide, small, total } = splitRegions(regions)
  const sub = total > 0 ? `전국 <b class="${C.subNum}">${total}개</b>${T.subTail}` : T.subEmpty
  const grid = wide.length ? `<div class="${C.grid}">` + wide.map((r) =>
    `<section><h2 class="${C.h2}"><a href="${esc(regionPath({ sido: r.sido }))}" class="${C.sido}">${esc(r.sido)}<span class="${C.sidoNum}">${r.count}</span></a></h2><ul class="${C.ul}">` +
    r.sigungu.filter((s) => s.indexable).map((s) => `<li><a href="${esc(regionPath({ sido: r.sido, sigungu: s.sigungu }))}" class="${C.gu}">${esc(s.sigungu)}<span class="${C.guNum}">${s.count}</span></a></li>`).join('') +
    `</ul></section>`).join('') + `</div>` : ''
  const rest = small.length ? `<div class="${C.small}"><h2 class="${C.smallH2}">${T.small}</h2>` + small.map((r) =>
    `<a href="${esc(regionPath({ sido: r.sido }))}" class="${C.smallLink}">${esc(r.sido)} <span class="${C.smallNum}">${r.count}</span></a>`).join('') + `</div>` : ''
  const body = `<div class="${C.page.replace(' min-h-[100dvh]', '')}"><div class="${C.wrap}"><nav aria-label="위치" class="${C.crumbs}"><a href="/" class="hover:underline">홈</a><span class="w-3 h-3" aria-hidden="true"></span><span class="${C.crumbLast}">지역</span></nav>` +
    `<header class="${C.header}"><h1 class="${C.h1}">${T.h1}</h1><p class="${C.sub}">${sub}</p><p class="${C.intro}">${T.intro}</p></header>${grid}${rest}</div></div>`
  return `<div id="ur-first-screen">${pcPath ? pcTopNavBlockHtml(pcPath) : ''}${body}</div>${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}
