/** 🧭 제목 탭(`components/ui/title-tabs.tsx`)의 서버 HTML — 클래스·이름은 `shared/title-tabs.ts` 한 곳. */
import { TITLE_TABS_CLS, type TitleTab } from '../../shared/title-tabs'

/** @param heading 지금 화면 이름을 `h1` 로 그린다(머리줄에 h1 이 따로 있는 화면은 false). */
export function titleTabsHtml(tabs: readonly TitleTab[], current: string, heading: boolean): string {
  const tag = heading ? 'h1' : 'span'
  return `<div class="${TITLE_TABS_CLS.list}">${tabs.map((t) => (t.path === current
    ? `<${tag} class="${TITLE_TABS_CLS.on}">${t.label}</${tag}>`
    : `<a href="${t.path}" class="${TITLE_TABS_CLS.off}">${t.label}</a>`)).join('')}</div>`
}
