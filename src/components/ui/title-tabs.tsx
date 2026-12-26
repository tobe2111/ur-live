/**
 * 🧭 제목 자리의 탭 (2026-12-26) — 지금 화면 이름은 진하게, 형제 화면 이름은 옅게. 누르면 그 화면으로 간다.
 * 묶음·클래스는 `shared/title-tabs.ts`(서버 첫 화면과 같은 값).
 * 뒤로 가기가 탭을 하나씩 되짚지 않게 주소를 **바꿔 끼운다**(`replace`) — 뒤로는 늘 들어온 곳(마이)이다.
 */
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import { preloadRoute } from '@/lib/route-preload'
import { TITLE_TABS_CLS, type TitleTab } from '@/shared/title-tabs'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
// 🎬 옆 탭에서 건너왔을 때만 — 고른 이름이 누른 쪽에서 살짝 밀려와 선다. 처음 들어온 화면에서는 가만히 있는다.
injectMotionCss('ur-m-ttab', `@keyframes ur-ttab { from { opacity: .35; transform: translateX(var(--ur-ttab-x, 0)); } }.ur-ttab-in { animation: ur-ttab .28s cubic-bezier(.2,.9,.3,1) backwards; }@media (prefers-reduced-motion: reduce) { .ur-ttab-in { animation: none; } }`)

/** 방금 떠난 탭 — 같은 묶음 안에서 건너온 것인지, 어느 쪽에서 왔는지. */
let left: { path: string; at: number } | null = null

export default function TitleTabs({ tabs, current, heading = true }: {
  tabs: readonly TitleTab[]
  current: string
  /** 화면에 `h1` 이 따로 있으면(`SubPageHeader`) false. */
  heading?: boolean
}) {
  const { t } = useTranslation()
  const i = tabs.findIndex((x) => x.path === current)
  const from = left && Date.now() - left.at < 4000 ? tabs.findIndex((x) => x.path === left!.path) : -1
  const moved = from > -1 && from !== i
  useEffect(() => {
    // 옆 화면 코드를 미리 받는다 — 눌렀을 때 전체 화면 로딩이 끼어들지 않게.
    const id = window.setTimeout(() => tabs.forEach((x) => { if (x.path !== current) preloadRoute(x.route) }), 600)
    return () => window.clearTimeout(id)
  }, [tabs, current])
  const Tag = heading ? 'h1' : 'span'
  return (
    <div className={TITLE_TABS_CLS.list} data-testid="title-tabs">
      {tabs.map((x) => {
        const label = x.i18nKey ? t(x.i18nKey, { defaultValue: x.label }) : x.label
        return x.path === current ? (
          <Tag key={x.path} aria-current="page" className={moved ? `${TITLE_TABS_CLS.on} ur-ttab-in` : TITLE_TABS_CLS.on}
            style={moved ? { ['--ur-ttab-x' as string]: from < i ? '-10px' : '10px' } : undefined}>{label}</Tag>
        ) : (
          <Link key={x.path} to={x.path} replace onPointerDown={() => preloadRoute(x.route)} onClick={() => { left = { path: current, at: Date.now() } }}
            className={`${TITLE_TABS_CLS.off} active:opacity-60`}>{label}</Link>
        )
      })}
    </div>
  )
}
