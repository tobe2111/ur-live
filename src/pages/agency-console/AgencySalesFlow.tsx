/**
 * 🎬 판매 내역 머리 — 판 이용권이 지금 어디까지 갔나 (2026-12-24 대표 *"모션그래픽 제대로 넣고"*).
 * 막대 하나가 판 장수를 [사용 · 미사용 · 환불] 로 나눈다. 기간을 바꾸면 같은 막대가 새 비율로 **옮겨 간다** — 숫자 세 칸을 다시 읽지 않아도 달라진 것이 보인다.
 * 한 장도 안 팔렸으면 막대와 0 셋을 그리지 않는다(아래 '이 기간에 팔린 것이 없어요' 가 이미 말한다).
 */
import { formatNumber } from '@/utils/format'
import TodayRevenueCount from '@/pages/user-profile/seller-section/TodayRevenueCount'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-agflow', `@keyframes ur-ag-grow { from { transform: scaleX(0); } to { transform: none; } }.ur-ag-grow { transform-origin: left; animation: ur-ag-grow .7s cubic-bezier(.2,.8,.2,1) .1s both; }.ur-ag-part { transition: flex-grow .55s cubic-bezier(.2,.8,.2,1); }@media (prefers-reduced-motion: reduce) { .ur-ag-grow { animation: none; } .ur-ag-part { transition: none; } }`)

export interface AgencySalesSummary { sold: number; revenue: number; used: number; refunded: number }

export default function AgencySalesFlow({ summary, period }: { summary: AgencySalesSummary; period: string }) {
  const { sold, used, refunded } = summary
  const parts = [
    { label: '사용', n: used, color: 'bg-brand' },
    { label: '미사용', n: Math.max(0, sold - used), color: 'bg-[#A9C7FA] dark:bg-[#34527F]' },
    { label: '환불', n: refunded, color: 'bg-gray-400 dark:bg-gray-500' },
  ]
  return (
    <div className="px-4 pt-5" data-testid="agency-sales-summary">
      <p className="text-[13px] text-gray-500 dark:text-gray-400">우리 이용권 매출{sold > 0 && ` · ${formatNumber(sold)}장`}</p>
      <p className="mt-1 text-[28px] font-bold leading-tight tabular-nums text-gray-900 dark:text-white">
        <TodayRevenueCount value={summary.revenue} resetKey={PERIOD_KEY[period] ?? 0} />원
      </p>
      {sold + refunded > 0 && (
        <>
          <div className="mt-5 overflow-hidden rounded-lg" aria-hidden="true">
            <div className="ur-ag-grow flex h-8">
              {parts.map((p) => <span key={p.label} className={`ur-ag-part block h-full ${p.color}`} style={{ flexGrow: p.n, flexBasis: 0 }} />)}
            </div>
          </div>
          <dl className="mt-3 flex gap-5">
            {parts.map((p) => (
              <div key={p.label} className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${p.color}`} aria-hidden="true" />
                <dt className="text-[13px] text-gray-500 dark:text-gray-400">{p.label}</dt>
                <dd className="text-[13px] font-medium tabular-nums text-gray-900 dark:text-white">{formatNumber(p.n)}장</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  )
}

/** 기간이 바뀌면 큰 숫자가 다시 올라간다 — `useCountUp` 의 다시 세기 열쇠는 숫자다. */
const PERIOD_KEY: Record<string, number> = { month: 1, '30d': 2, all: 3 }
