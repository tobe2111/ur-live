/**
 * 🤝 맡기면 무엇이 달라지나 — 하는 일 둘 · 내는 돈 하나 (2026-12-25).
 *   종전엔 "맡기는 것 · 사장님께 남는 것 · 비용 · 끊기" 네 문단이었고, 맡기는 것에 **주문 처리** 가 적혀 있었다.
 *   실제로는 에이전시 좌석이 주문·정산·QR 을 못 연다(`agency-product-scope`). 하는 일 목록은 에이전시 화면과 같은 것을 쓴다.
 */
import { AGENCY_DOES, OWNER_DOES, agencyCostBreakdown } from '@/shared/agency-store-invite'
import { LandingRow } from './LinkLanding'

export function InviteRoles() {
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-xl bg-brand p-3 text-white">
        <h2 className="text-[15px] font-medium">에이전시가 해요</h2>
        <ul className="mt-2">{AGENCY_DOES.map((t) => <li key={t} className="border-t border-white/25 py-2 text-[13px]">{t}</li>)}</ul>
      </div>
      <div className="rounded-xl bg-gray-100 p-3 dark:bg-white/5">
        <h2 className="text-[15px] font-medium text-ink">사장님이 해요</h2>
        <ul className="mt-2">{OWNER_DOES.map((t) => <li key={t} className="border-t border-rule py-2 text-[13px] text-ink">{t}</li>)}</ul>
      </div>
    </div>
  )
}

export function InviteCost({ urdealPct, feePct, budgetPct }: { urdealPct: number | null; feePct: number; budgetPct: number }) {
  const b = agencyCostBreakdown(urdealPct ?? 0, feePct, budgetPct)
  return (
    <section className="mt-8" data-testid="store-agency-invite-share" aria-label="사장님이 내는 돈">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-medium text-ink">판매액에서 내는 돈</h2>
        {urdealPct != null && <span className="text-[24px] font-bold tabular-nums text-ink">{b.influencerMax > 0 ? '최대 ' : ''}{b.totalMax}%</span>}
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-wash" aria-hidden="true">
        <div className="ur-ll-line flex h-full">
          <span className="bg-brand" style={{ width: `${b.fee}%` }} />
          <span className="bg-brand opacity-40" style={{ width: `${b.influencerMax}%` }} />
          <span className="bg-gray-400" style={{ width: `${b.urdeal}%` }} />
        </div>
      </div>
      <dl className="mt-5">
        {b.fee > 0 && <LandingRow label="에이전시 수수료" value={`${b.fee}%`} />}
        {b.influencerMax > 0 && <LandingRow label="인플루언서 소개비" value={`최대 ${b.influencerMax}%`} />}
        {urdealPct != null && <LandingRow label={<>유어딜 수수료 <span className="text-[12px]">부가세 별도</span></>} value={`${b.urdeal}%`} />}
      </dl>
    </section>
  )
}
