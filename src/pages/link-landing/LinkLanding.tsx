/**
 * 📩 링크를 받아 여는 화면의 틀 (2026-12-25 대표 *"더 개선해줘"* — 영입 · 소개비 제안 · 협업 코드 · 판매 현황)
 *
 * 카톡·메일로 받은 링크를 연 사람은 유어딜을 처음 보는 경우가 많다. 그래서 하단 탭 없이
 * **로고 · 무슨 일인지 · 버튼 하나** 만 둔다. 네 화면이 제각각이던 모양(그림자 상자 · 회색 상자 · 화면 가운데 떠 있는 글)을
 * 한 틀로 모았다. 버튼은 늘 바닥에 있고, 막힌 링크에서도 나갈 버튼이 있다.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import UrDealLogo from '@/components/brand/UrDealLogo'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-linkland', `@keyframes ur-ll-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }@keyframes ur-ll-line { from { transform: scaleX(0); } to { transform: none; } }@keyframes ur-ll-tick { from { stroke-dashoffset: 18; } to { stroke-dashoffset: 0; } }@keyframes ur-ll-pop { 0% { transform: scale(0); } 70% { transform: scale(1.12); } 100% { transform: none; } }@keyframes ur-ll-trip { 0% { transform: translateX(-216px); } 35%, 50% { transform: translateX(-108px); } 100% { transform: none; } }.ur-ll-in { animation: ur-ll-in .4s cubic-bezier(.2,.8,.2,1) both; }.ur-ll-line { transform-origin: left; animation: ur-ll-line .5s cubic-bezier(.2,.8,.2,1) .1s both; }.ur-ll-pop { animation: ur-ll-pop .36s cubic-bezier(.2,.8,.2,1) .5s both; }.ur-ll-tick { stroke-dasharray: 18; animation: ur-ll-tick .28s ease-out .75s both; }.ur-ll-trip { animation: ur-ll-trip 1.8s cubic-bezier(.4,0,.2,1) .3s both; }@media (prefers-reduced-motion: reduce) { .ur-ll-in, .ur-ll-line, .ur-ll-pop, .ur-ll-tick, .ur-ll-trip { animation: none; stroke-dashoffset: 0; } }`)

export default function LinkLanding({ children, foot }: { children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-warm">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-[480px] flex-col px-5">
        <header className="py-5"><Link to="/" aria-label="유어딜 홈" className="inline-flex"><UrDealLogo size={20} /></Link></header>
        <main className="flex-1 pb-8 pt-5">{children}</main>
        {foot && <div className="sticky bottom-0 bg-warm pb-[calc(20px+env(safe-area-inset-bottom))] pt-3">{foot}</div>}
      </div>
    </div>
  )
}

/** 화면마다 같은 큰 버튼. `to` 가 있으면 이동, 없으면 누르는 버튼. */
export function LandingButton({ to, onClick, disabled, children }: { to?: string; onClick?: () => void; disabled?: boolean; children: ReactNode }) {
  const cls = 'ur-btn ur-btn-lg ur-btn-primary flex w-full min-w-0'
  return to
    ? <Link to={to} className={cls}>{children}</Link>
    : <button type="button" onClick={onClick} disabled={disabled} className={cls}>{children}</button>
}

/** 버튼 아래 글자 버튼. */
export function LandingTextLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="mt-1 flex h-11 items-center justify-center text-[15px] font-medium text-brand-text">{children}</Link>
}

/** 막힌 링크 · 지난 링크 — 이유 한 줄. 나갈 버튼은 `foot` 이 맡는다. */
export function LandingNotice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ur-ll-in">
      <h1 className="text-[24px] font-bold tracking-[-0.01em] text-ink">{title}</h1>
      {children && <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{children}</p>}
    </div>
  )
}

/** 이름과 값 한 줄. */
export function LandingRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-3 border-t border-rule py-3">
      <dt className="shrink-0 text-[15px] text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right text-[15px] font-medium tabular-nums text-ink">{value}</dd>
    </div>
  )
}

/** 🎬 이어지면 선이 차오르고 가운데 체크가 그려진다 — 두 쪽이 손을 잡는 순간. */
export function LandingPair({ left, right, joined }: { left: ReactNode; right: ReactNode; joined: boolean }) {
  return (
    <div className="flex items-center" aria-hidden="true" data-joined={joined || undefined}>
      {left}
      <span className="relative mx-2 flex h-6 w-[72px] items-center justify-center">
        <span className="absolute inset-x-0 h-[2px] rounded-full bg-gray-200 dark:bg-gray-700" />
        {joined && (
          <>
            <span className="ur-ll-line absolute inset-x-0 h-[2px] rounded-full bg-brand" />
            <span className="ur-ll-pop relative flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path className="ur-ll-tick" d="M6 12.5l4 4 8-9" /></svg>
            </span>
          </>
        )}
      </span>
      {right}
    </div>
  )
}

/** 🎬 이용권 한 장이 세 칸을 지나간다 — 돈이 언제 생기는지 글 대신 그림으로. */
export function TicketTrip({ steps, label }: { steps: [string, string, string]; label: string }) {
  return (
    <svg viewBox="0 0 340 84" className="block w-full" role="img" aria-label={label}>
      <g className="text-gray-300 dark:text-gray-600" stroke="currentColor" fill="currentColor">
        <path d="M62 30H278" strokeWidth="4" strokeLinecap="round" />
        <circle cx="62" cy="30" r="6" /><circle cx="170" cy="30" r="6" /><circle cx="278" cy="30" r="6" />
      </g>
      <g className="ur-ll-trip">
        <path d="M252 14h52a4 4 0 0 1 4 4v7a5 5 0 0 0 0 10v7a4 4 0 0 1-4 4h-52a4 4 0 0 1-4-4v-7a5 5 0 0 0 0-10v-7a4 4 0 0 1 4-4z" className="fill-brand" />
        <path d="M290 18v24" className="stroke-white" strokeWidth="2" strokeDasharray="3 4" />
        <path d="M258 26h20M258 34h13" className="stroke-white" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g textAnchor="middle" fontSize="13" fontWeight="500" fill="currentColor" className="text-ink">
        <text x="62" y="74">{steps[0]}</text><text x="170" y="74">{steps[1]}</text><text x="278" y="74">{steps[2]}</text>
      </g>
    </svg>
  )
}
