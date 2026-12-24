import { useEffect, useState } from 'react'
import { agencyCostBreakdown } from '@/shared/agency-store-invite'

/**
 * 🤝 이 링크의 조건 — 우리 수수료와 소개비를 정하면, 사장님이 내는 돈이 막대로 바로 자란다 (2026-12-25).
 *   대표 *"매장영입 수수료 퍼센트도 매번 다르게 해서 카톡 공유링크 보낼 수 있어?"* — 정하는 자리가 곧 보내는 자리다.
 *   유어딜 수수료 · 우리 · 소개비 · 합계가 한 표에 한 번씩만 나온다(종전: 입력 두 칸 + 같은 숫자를 다시 적은 표).
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-invite-terms', `@keyframes ur-terms-pop { from { opacity: .4; transform: translateY(6px); } to { opacity: 1; transform: none; } }.ur-terms-sum { display: inline-block; animation: ur-terms-pop .24s cubic-bezier(.2,.8,.2,1) both; }.ur-terms-bar > span { transition: width .32s cubic-bezier(.2,.8,.2,1); }@media (prefers-reduced-motion: reduce) { .ur-terms-sum { animation: none; } .ur-terms-bar > span { transition: none; } }`)

/** 수수료와 소개비를 더해 이만큼까지(서버 `AGENCY_SHARE_PCT_MAX` 와 같다). */
export const INVITE_PCT_MAX = 90
const r1 = (v: number) => Math.round(v * 10) / 10

/** 서버가 받는 '합친 상한' — 소개비를 정하지 않았으면 0(걸 때마다 사장님께 묻는다). */
export const inviteBudget = (fee: number, intro: number): number => (intro > 0 ? r1(fee + intro) : 0)
/** 저장된 '합친 상한' → 소개비 몫. */
export const inviteIntro = (fee: number, budget: number): number => (budget > fee ? r1(budget - fee) : 0)

export default function AgencyInviteTerms({ urdealPct, fee, intro, onChange, readOnly = false }: {
  /** 못 받았으면 null — 숫자를 지어내지 않는다. */
  urdealPct: number | null
  fee: number; intro: number
  onChange: (next: { fee: number; intro: number }) => void
  /** 직원은 관리자가 보낸 조건을 보기만 한다. */
  readOnly?: boolean
}) {
  const b = agencyCostBreakdown(urdealPct ?? 0, fee, inviteBudget(fee, intro))
  const line = 'flex min-h-[60px] items-center gap-3'
  const label = 'min-w-0 flex-1 text-[15px] font-medium text-ink'
  return (
    <div data-testid="agency-invite-terms">
      <div className={line}>
        <span className={label}>우리 수수료</span>
        {readOnly ? <Value text={`${fee}%`} /> : <PctStepper label="우리 수수료" value={fee} max={r1(INVITE_PCT_MAX - intro)} onChange={(v) => onChange({ fee: v, intro })} />}
      </div>
      <div className={line}>
        <span className={label}>인플루언서 소개비
          <span className="mt-1 block text-[12px] font-normal text-ink-soft">{intro > 0 ? '최대 이만큼까지' : '걸 때마다 사장님이 승인'}</span>
        </span>
        {readOnly ? <Value text={intro > 0 ? `${intro}%` : '정하지 않음'} /> : <PctStepper label="인플루언서 소개비" value={intro} max={r1(INVITE_PCT_MAX - fee)} onChange={(v) => onChange({ fee, intro: v })} />}
      </div>
      <div className={line}>
        <span className={label}>유어딜 수수료 <span className="ml-1 text-[12px] font-normal text-ink-soft">부가세 별도</span></span>
        <Value text={urdealPct == null ? '별도' : `${b.urdeal}%`} />
      </div>

      <div className="mt-2 border-t border-rule pt-4" data-testid="agency-invite-cost-breakdown">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] text-ink-soft">사장님이 판매액에서 내는 돈</span>
          <span className="text-[20px] font-bold tabular-nums text-ink">
            {urdealPct == null ? '—' : <span key={b.totalMax} className="ur-terms-sum">{b.hasBudget ? '최대 ' : ''}{b.totalMax}%</span>}
          </span>
        </div>
        {/* 세 몫의 크기 — 판매액 전체가 회색 바탕이다. 숫자는 위 줄들이 말하므로 여기는 그림만. */}
        <div className="ur-terms-bar mt-3 flex h-2 overflow-hidden rounded-full bg-wash" aria-hidden="true">
          <span className="bg-brand" style={{ width: `${b.fee}%` }} />
          <span className="bg-brand opacity-40" style={{ width: `${b.influencerMax}%` }} />
          <span className="bg-gray-400" style={{ width: `${urdealPct == null ? 0 : b.urdeal}%` }} />
        </div>
      </div>
    </div>
  )
}

function Value({ text }: { text: string }) {
  return <span className="text-[15px] font-medium tabular-nums text-ink">{text}</span>
}

/** −  3%  + — 한 번에 1씩, 0.5 같은 값은 숫자를 눌러 적는다. */
function PctStepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  // 밖에서 바뀌었을 때만 맞춘다 — '3.' 을 적는 도중에 '3' 으로 되돌리지 않는다.
  useEffect(() => { setText((t) => (Number(t) === value && t !== '' ? t : String(value))) }, [value])
  const set = (v: number) => onChange(r1(Math.min(max, Math.max(0, v))))
  const btn = 'flex h-11 w-11 items-center justify-center rounded-full text-ink active:scale-90 transition-transform disabled:opacity-30'
  const icon = (d: string) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
  return (
    <span className="flex shrink-0 items-center rounded-full bg-wash">
      <button type="button" aria-label={`${label} 1% 내리기`} disabled={value <= 0} onClick={() => set(value - 1)} className={btn}>{icon('M6 12h12')}</button>
      <label className="flex items-baseline">
        <input aria-label={label} inputMode="decimal" value={text} onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d.]/g, '').slice(0, 4)
            const n = Number(t)
            if (!Number.isFinite(n)) return
            setText(n > max ? String(max) : t); set(n)
          }}
          onBlur={() => setText(String(value))}
          className="w-9 bg-transparent text-right text-[16px] font-bold tabular-nums text-ink outline-none" />
        <span className="w-5 text-[15px] text-ink-soft">%</span>
      </label>
      <button type="button" aria-label={`${label} 1% 올리기`} disabled={value >= max} onClick={() => set(value + 1)} className={btn}>{icon('M6 12h12M12 6v12')}</button>
    </span>
  )
}
