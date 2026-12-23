/**
 * 💸 에이전시 돈이 지나가는 길 — 기다리는 중 → 신청 → 처리 중 → 받은 돈 (2026-12-23 대표 *"심플해야하고"* · *"모션그래픽도"*)
 *   종전엔 숫자 세 칸과 네 줄 설명이 따로 있었다. 어디에 얼마가 있는지와 다음에 무슨 일이 일어나는지를 한 줄로 합쳤다.
 *   🔴 금액은 서버가 준 값만 그린다. 채워진 칸 = 돈이 실제로 있는 칸.
 */
import { formatNumber } from '@/utils/format'
import type { AgencyShareBalance } from './agency-payout-model'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-agencypath', `@keyframes ur-ap-in { from { transform: scale(0); opacity: 0; } to { transform: none; opacity: 1; } }@keyframes ur-ap-coin { 0% { transform: translateX(0); opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { transform: translateX(100%); opacity: 0; } }.ur-ap-in { animation: ur-ap-in .35s cubic-bezier(.2,.8,.2,1) both; }.ur-ap-coin { animation: ur-ap-coin 2.2s .3s cubic-bezier(.4,0,.3,1) both; }@media (prefers-reduced-motion: reduce) { .ur-ap-in { animation: none; } .ur-ap-coin { animation: none; opacity: 0; } }`)

export default function AgencyMoneyPath({ balance: b, payDay, sent }: { balance: AgencyShareBalance; payDay: string; sent: number }) {
  const stops = [
    { name: '기다리는 중', sub: '환불 기간', amount: b.pending, d: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z' },
    { name: '신청', sub: '지금', amount: null, on: b.available > 0, d: 'M12 19V5M6 11l6-6 6 6' },
    { name: '처리 중', sub: payDay, amount: b.requested, d: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5' },
    { name: '받은 돈', sub: '', amount: b.paid, d: 'M5 12l5 5 9-10' },
  ]
  return (
    <div className="relative mt-5" data-testid="agency-money-path">
      <div className="absolute left-[12.5%] right-[12.5%] top-[13px] h-1 rounded-full bg-gray-200 dark:bg-white/10" aria-hidden="true">
        <span key={sent} className="ur-ap-coin absolute -top-1 left-0 block w-full"><span className="-ml-1 block h-3 w-3 rounded-full bg-brand" /></span>
      </div>
      <ol className="relative grid grid-cols-4 text-center">
        {stops.map((s, i) => {
          const on = s.on ?? Number(s.amount) > 0
          return (
            <li key={`${s.name}-${s.name === '처리 중' ? sent : 0}`} className={`min-w-0 rounded-lg pb-1${sent && s.name === '처리 중' ? ' ur-po-flash' : ''}`}>
              <span className="mx-auto flex h-[30px] w-[30px] items-center justify-center rounded-full bg-white dark:bg-[#1D1F29]" aria-hidden="true">
                <span className={`ur-ap-in flex h-[30px] w-[30px] items-center justify-center rounded-full ${on ? 'bg-brand text-white' : 'bg-gray-200 text-gray-500 dark:bg-[#2A2F3C] dark:text-gray-300'}`} style={{ animationDelay: `${0.15 + i * 0.4}s` }}>
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={s.d} /></svg>
                </span>
              </span>
              <span className={`mt-2 block text-[13px] font-medium ${on ? 'text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>{s.name}</span>
              {s.amount !== null && <span className={`block truncate text-[13px] tabular-nums ${on ? 'font-medium text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>{formatNumber(s.amount)}원</span>}
              {s.sub && <span className="block text-[12px] text-gray-500 dark:text-gray-400">{s.sub}</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
