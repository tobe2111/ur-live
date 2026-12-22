/**
 * 💰 돈이 지나가는 길 — 결제 → 사용 → 모으기 → 입금 (2026-12-23 시안 2번, 대표 *"네 곳 다 실제 화면으로"*)
 *
 * 사장님이 *"내 돈이 지금 어디 있지?"* 를 글로 읽지 않게 한다. 채워진 칸 = 지금 돈이 와 있는 곳까지.
 * 🔴 금액은 여기서 만들지 않는다 — 어디까지 왔는지(`reach`)만 받는다. 돈이 없으면 길만 옅게 보인다.
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-moneypath', `@keyframes ur-mp-in { from { transform: scale(0); opacity: 0; } to { transform: none; opacity: 1; } }@keyframes ur-mp-coin { 0% { transform: translateX(0); opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { transform: translateX(100%); opacity: 0; } }.ur-mp-in { animation: ur-mp-in .35s cubic-bezier(.2,.9,.3,1.4) both; }.ur-mp-coin { opacity: 0; animation: ur-mp-coin 1.9s cubic-bezier(.5,0,.2,1) .2s both; }@media (prefers-reduced-motion: reduce) { .ur-mp-in, .ur-mp-coin { animation: none; } }`)

const STOPS = [
  { name: '결제', sub: '손님', d: 'M3 7h18v10H3zM3 11h18' },
  { name: '사용', sub: 'QR 찍기', d: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5' },
  { name: '모으기', sub: '월요일', d: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5' },
  { name: '입금', sub: '목요일', d: 'M4 10l8-6 8 6M6 10v8M12 10v8M18 10v8M4 20h16' },
] as const

/** 어디까지 왔나 — 0 이면 아직 없음, 2 기다리는 중(사용), 3 모으는 중, 4 보내는 중. */
export type MoneyReach = 0 | 2 | 3 | 4

export function moneyReach(a: { held: number; nextRun: number; scheduled: number }): MoneyReach {
  if (a.scheduled > 0) return 4
  if (a.nextRun > 0) return 3
  if (a.held > 0) return 2
  return 0
}

export default function MoneyPath({ reach }: { reach: MoneyReach }) {
  return (
    <div className="relative mt-5" data-testid="money-path" data-reach={reach} role="img" aria-label="손님이 결제하고, 이용권을 쓰면, 월요일에 모아서, 목요일에 입금해요">
      <div className="absolute left-[12.5%] right-[12.5%] top-[13px] h-1 rounded-full bg-gray-200 dark:bg-white/10">
        {reach > 0 && <div className="h-full rounded-full bg-brand" style={{ width: `${((reach - 1) / 3) * 100}%` }} />}
        <span className="ur-mp-coin absolute -top-1 left-0 block w-full"><span className="-ml-1.5 block h-3 w-3 rounded-full bg-brand" /></span>
      </div>
      <ol className="relative grid grid-cols-4 text-center" aria-hidden="true">
        {STOPS.map((s, i) => {
          const on = i < reach
          return (
            <li key={s.name}>
              <span className="mx-auto flex h-[30px] w-[30px] items-center justify-center rounded-full bg-surface">
                <span className={`ur-mp-in flex h-[30px] w-[30px] items-center justify-center rounded-full ${on ? 'bg-brand text-white' : 'bg-gray-200 text-gray-500 dark:bg-[#2A2F3C] dark:text-gray-300'}`} style={{ animationDelay: `${0.2 + i * 0.45}s` }}>
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={s.d} /></svg>
                </span>
              </span>
              <span className={`mt-2 block text-[13px] font-medium ${on ? 'text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>{s.name}</span>
              <span className="block text-[12px] text-gray-500 dark:text-gray-400">{s.sub}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
