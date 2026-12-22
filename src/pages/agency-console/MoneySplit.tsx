/**
 * 💸 판매액이 나뉘는 막대 (2026-12-23 시안 3번, 대표 *"네 곳 다 실제 화면으로"*). 종전 숫자 표를 대신한다.
 * 금액은 `agencyMoneyExample` 이 준 것을 그대로 그린다 — 여기서 계산하지 않는다.
 */
import { useState } from 'react'
import { formatWonKr, type AgencyMoneySplit } from '@/shared/agency-money-explainer'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-moneysplit', `@keyframes ur-split-in { from { transform: translateY(-14px); opacity: 0; } to { transform: none; opacity: 1; } }.ur-split-in { animation: ur-split-in .5s cubic-bezier(.2,.8,.2,1) both; }.ur-split-w { transition: flex-grow .5s cubic-bezier(.2,.8,.2,1), opacity .3s; }@media (prefers-reduced-motion: reduce) { .ur-split-in { animation: none; } .ur-split-w { transition: none; } }`)

type Part = 'store' | 'influencer' | 'agency' | 'urdeal'
const PARTS: { key: Part; color: string; note?: string }[] = [
  { key: 'store', color: 'bg-[#C6DAFB] dark:bg-[#34527F]' },
  { key: 'influencer', color: 'bg-[#7FABF6]', note: '링크로 팔린 건에만' },
  { key: 'agency', color: 'bg-brand', note: '맡은 이용권이 팔릴 때마다' },
  { key: 'urdeal', color: 'bg-gray-500', note: '카드 수수료 포함' },
]

export default function MoneySplit({ price, cases, labels }: {
  price: number
  cases: { label: string; split: AgencyMoneySplit }[]
  labels: Record<Part, string>
}) {
  const [at, setAt] = useState(0)
  const split = cases[at].split
  return (
    <div data-testid="money-split">
      <p className="text-[13px] text-gray-500 dark:text-gray-400">이용권 하나가 팔리면</p>
      <p className="mt-1 text-[24px] font-bold leading-none tabular-nums text-gray-900 dark:text-white">{formatWonKr(price)}</p>
      <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 dark:bg-white/5 p-1">
        {cases.map((c, i) => (
          <button key={c.label} type="button" aria-pressed={at === i} onClick={() => setAt(i)}
            className={`h-11 rounded-lg text-[13px] font-medium ${at === i ? 'bg-brand text-white' : 'text-gray-600 dark:text-gray-300'}`}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="mt-4 flex h-14 gap-[3px]" aria-hidden="true">
        {PARTS.map((p, i) => (
          <span key={p.key} className="ur-split-w block h-full" style={{ flex: `${split[p.key]} 1 0`, opacity: split[p.key] > 0 ? 1 : 0 }}>
            <span className={`ur-split-in block h-full rounded-lg ${p.color}`} style={{ animationDelay: `${0.15 + i * 0.18}s` }} />
          </span>
        ))}
      </div>
      <dl className="mt-3">
        {PARTS.map((p) => (
          <div key={p.key} className="flex items-center gap-3 border-t border-rule py-3">
            <span className={`h-3 w-3 shrink-0 rounded ${p.color}`} aria-hidden="true" />
            <dt className={`min-w-0 flex-1 text-[15px] text-gray-900 dark:text-white ${p.key === 'agency' ? 'font-bold' : ''}`}>
              {labels[p.key]}
              {p.note && <span className="block text-[12px] font-normal text-gray-500 dark:text-gray-400">{p.note}</span>}
            </dt>
            <dd className={`shrink-0 text-[15px] font-bold tabular-nums ${split[p.key] > 0 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}`}>{formatWonKr(split[p.key])}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
