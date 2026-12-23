/**
 * 🎬 일이 흘러가는 순서 그림 (2026-12-23 대표 *"모션그래픽은 넣어주면 좋겠고"*) — 설명 문단 대신 쓴다.
 *   칸이 차례로 켜지고 점 하나가 끝까지 간다. 한 번만 움직이고 멈춘다. 뜻은 `label` 한 문장으로 화면 읽기에 준다.
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-path', `@keyframes ur-path-in { from { transform: scale(0); opacity: 0; } to { transform: none; opacity: 1; } }@keyframes ur-path-dot { 0% { transform: translateX(0); opacity: 0; } 15% { opacity: 1; } 85% { opacity: 1; } 100% { transform: translateX(100%); opacity: 0; } }.ur-path-in { animation: ur-path-in .4s cubic-bezier(.2,.8,.2,1) both; }.ur-path-dot { animation: ur-path-dot 1.5s cubic-bezier(.5,0,.3,1) .1s both; }@media (prefers-reduced-motion: reduce){.ur-path-in{animation:none!important}.ur-path-dot{animation:none!important;opacity:0}}`)

export interface PathStop { name: string; sub?: string; d: string }

export default function PathPicture({ stops, label }: { stops: PathStop[]; label: string }) {
  const edge = `${50 / stops.length}%`
  return (
    <div className="relative py-2" role="img" aria-label={label} data-testid="path-picture">
      <div className="absolute top-[30px] h-1 rounded-full bg-brand-tint" style={{ left: edge, right: edge }}>
        <span className="ur-path-dot absolute -top-1 left-0 block w-full"><span className="-ml-1.5 block h-3 w-3 rounded-full bg-brand" /></span>
      </div>
      <ol className="relative grid text-center" style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {stops.map((s, i) => (
          <li key={s.name}>
            <span className="ur-path-in mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white" style={{ animationDelay: `${0.1 + i * 0.6}s` }}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={s.d} /></svg>
            </span>
            <span className="mt-2 block text-[13px] font-medium text-ink">{s.name}</span>
            {s.sub && <span className="block text-[12px] text-ink-soft">{s.sub}</span>}
          </li>
        ))}
      </ol>
    </div>
  )
}
