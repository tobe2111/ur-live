import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { formatPrice } from '@/utils/format'
import { monthCells, shiftMonth, type SalesDay } from '@/shared/sales-month'

/**
 * 📅 매출 달력 (2026-12-23 대표 *"매출 분석이랑 운영 요약도 합쳐줘 · 모션그래픽들도 넣어서"* · *"AI가 만든 티가 안나야 해"*)
 *
 * 장부처럼 읽는다 — 팔린 날에 색이 차고 그 아래 금액이 적힌다. 막대그래프는 판매가 드문 가게에서 빈 화면이 됐다(라이브 최다 매장이 넉 달에 3건).
 * 🎬 움직임은 한 번: 팔린 날이 1일부터 차례로 차고, **찬 날까지의 합**이 위 숫자로 올라간다(장식이 아니라 합계의 내역이다).
 *   동작 줄이기면 처음부터 다 찬 달력과 끝 숫자. 숫자는 이 부품만 다시 그린다.
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-salescal', `@keyframes ur-cal-fill { 0% { transform: scale(0); } 60% { transform: scale(1.12); } 100% { transform: none; } }@keyframes ur-cal-amt { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }@keyframes ur-cal-next { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: none; } }@keyframes ur-cal-prev { from { opacity: 0; transform: translateX(-20px); } to { opacity: 1; transform: none; } }.ur-cal-fill { animation: ur-cal-fill .36s cubic-bezier(.2,.9,.3,1) both; }.ur-cal-amt { animation: ur-cal-amt .28s ease-out both; }.ur-cal-next { animation: ur-cal-next .26s cubic-bezier(.2,.8,.2,1) both; }.ur-cal-prev { animation: ur-cal-prev .26s cubic-bezier(.2,.8,.2,1) both; }.ur-cal-day { transition: background-color .18s ease, color .18s ease; }@media (prefers-reduced-motion: reduce) { .ur-cal-fill, .ur-cal-amt, .ur-cal-next, .ur-cal-prev { animation: none; } .ur-cal-day { transition: none; } }`)

const DOW = ['일', '월', '화', '수', '목', '금', '토']
/** 하루가 차는 간격 — 판 날이 많아도 0.9초 안에 끝난다. */
const stepMs = (n: number) => (n <= 1 ? 0 : Math.min(140, 900 / n))
const START_MS = 180

/** 달력 칸에 들어가는 짧은 금액 — 28,000 → 2.8만 · 7,500 → 7,500 · 120,000 → 12만 */
export function cellAmount(v: number): string {
  if (v < 10_000) return v.toLocaleString('ko-KR')
  const [n, unit] = v >= 100_000_000 ? [v / 100_000_000, '억'] : [v / 10_000, '만']
  return `${n >= 100 ? Math.floor(n).toLocaleString('ko-KR') : String(Math.floor(n * 10) / 10)}${unit}`
}
export const dayLabel = (ymd: string) => `${Number(ymd.slice(8))}일 ${DOW[new Date(`${ymd}T00:00:00Z`).getUTCDay()]}요일`

const still = () => { try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false } }

/** 찬 날까지의 합. 끝은 언제나 정확한 합계다. */
export function RunningTotal({ days }: { days: SalesDay[] }) {
  const total = days.reduce((s, d) => s + d.revenue, 0)
  const [shown, setShown] = useState(() => (still() ? total : 0))
  const from = useRef(0)
  useEffect(() => {
    if (still() || days.length === 0) { setShown(total); from.current = total; return }
    let raf = 0, t0 = 0
    const step = stepMs(days.length), run = 320
    const frame = (now: number) => {
      if (!t0) t0 = now
      const t = now - t0 - START_MS
      let sum = 0
      days.forEach((d, i) => { const p = Math.max(0, Math.min(1, (t - i * step) / run)); sum += d.revenue * (1 - (1 - p) ** 3) })
      if (t >= (days.length - 1) * step + run) { setShown(total); from.current = total; return }
      setShown(Math.round(sum))
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [days, total])
  return <span aria-label={formatPrice(total)}>{formatPrice(shown)}</span>
}

export function MonthStepper({ month, thisMonth, firstMonth, onMonth }: { month: string; thisMonth: string; firstMonth: string | null; onMonth: (ym: string) => void }) {
  const [y, m] = month.split('-').map(Number)
  const canPrev = !!firstMonth && month > firstMonth
  const canNext = month < thisMonth
  const btn = 'flex h-11 w-11 items-center justify-center rounded-full text-ink active:bg-wash disabled:text-ink-faint disabled:opacity-40'
  return (
    <div className="flex items-center">
      <h2 className="flex-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">{String(y) === thisMonth.slice(0, 4) ? '' : `${y}년 `}{m}월</h2>
      <button type="button" aria-label="지난달" disabled={!canPrev} onClick={() => onMonth(shiftMonth(month, -1))} className={btn}><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
      <button type="button" aria-label="다음 달" disabled={!canNext} onClick={() => onMonth(shiftMonth(month, 1))} className={`${btn} -mr-3`}><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
    </div>
  )
}

export default function SalesCalendar({ month, days, today, dir = 0 }: { month: string; days: SalesDay[]; today: string; /** 달을 넘긴 방향 — 그쪽에서 들어온다 */ dir?: -1 | 0 | 1 }) {
  const by = new Map(days.map((d, i) => [d.date, { ...d, i }]))
  const best = days.reduce<SalesDay | null>((a, d) => (!a || d.revenue > a.revenue ? d : a), null)
  const single = days.filter((d) => d.revenue === best?.revenue).length === 1 // 같은 금액인 날이 둘이면 '가장 많이 판 날' 이라고 하지 않는다
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => { setPicked(null) }, [month])
  const at = picked ?? best?.date ?? null
  const sel = at ? by.get(at) : undefined
  const step = stepMs(days.length)

  return (
    <div data-testid="sales-calendar">
      <div className="grid grid-cols-7 text-center" aria-hidden="true">
        {DOW.map((d) => <span key={d} className="pb-1 text-[12px] text-ink-soft">{d}</span>)}
      </div>
      <div key={month} className={`grid grid-cols-7${dir > 0 ? ' ur-cal-next' : dir < 0 ? ' ur-cal-prev' : ''}`}>
        {monthCells(month).map((ymd, i) => {
          if (!ymd) return <span key={`x${i}`} />
          const s = by.get(ymd)
          const n = Number(ymd.slice(8))
          if (!s) {
            return (
              <span key={ymd} className="flex h-[52px] flex-col items-center pt-1">
                <span className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] tabular-nums ${ymd === today ? 'font-medium text-ink ring-1 ring-inset ring-rule-strong' : ymd > today ? 'text-ink-faint' : 'text-ink-soft'}`}>{n}</span>
              </span>
            )
          }
          const on = ymd === at
          const delay = { animationDelay: `${START_MS + s.i * step}ms` }
          return (
            <button key={ymd} type="button" onClick={() => setPicked(ymd)} aria-pressed={on} aria-label={`${dayLabel(ymd)} ${formatPrice(s.revenue)}`} className="flex h-[52px] flex-col items-center pt-1">
              {/* 숫자 위에 도장처럼 찍힌다 — 찍히기 전에도 날짜는 보인다 */}
              <span className="relative flex h-8 w-8 items-center justify-center text-[13px] tabular-nums text-ink-soft">
                {n}
                <span aria-hidden="true" style={delay} className="ur-cal-fill absolute inset-0"><span className={`ur-cal-day flex h-full w-full items-center justify-center rounded-full font-medium ${on ? 'bg-brand text-white' : 'bg-brand-tint text-brand-text dark:bg-brand/30'}`}>{n}</span></span>
              </span>
              <span style={delay} className={`ur-cal-amt text-[12px] leading-4 tabular-nums ${on ? 'font-medium text-ink' : 'text-ink-soft'}`}>{cellAmount(s.revenue)}</span>
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex min-h-[52px] items-center gap-3 border-t border-rule" aria-live="polite" data-testid="sales-day">
        {sel ? (
          <>
            <span className="text-[15px] text-ink">{dayLabel(sel.date)}</span>
            {days.length > 1 && single && sel.date === best?.date && <span className="text-[13px] text-ink-soft">가장 많이 판 날</span>}
            <span className="ml-auto text-[13px] text-ink-soft tabular-nums">{sel.orders}건</span>
            <span className="text-[15px] font-medium tabular-nums text-ink">{formatPrice(sel.revenue)}</span>
          </>
        ) : <span className="text-[13px] text-ink-soft">{month === today.slice(0, 7) ? '이번 달에는 아직 판매가 없어요' : '이 달에는 판매가 없었어요'}</span>}
      </div>
    </div>
  )
}
