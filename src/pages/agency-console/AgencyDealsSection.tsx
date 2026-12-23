/**
 * 🤝💰 에이전시 — 이 매장의 **인플루언서 소개비 계약** (2026-11-11 결재 ⑤ · 스위치 OFF 면 안 그린다)
 *   서버: `GET/POST /api/agency-console/stores/:sellerId/influencer-deals` · `POST …/:id/end`
 *
 * 유어샵 아이디와 % 를 적으면 끝. 우리 수수료 + 소개비가 사장님이 동의한 **총 마케팅 비용 상한** 안이면 바로 발효,
 * 넘으면 사장님께 승인 요청이 간다(사장님이 승인하기 전엔 붙지 않는다). 계약은 **우리가 맡은 이용권에만** 붙는다.
 *
 * 🧭 2026-12-14 대표 *"그 안으로 전부 진행해줘"* — 에이전시가 *"5% 걸면 사장님 수락 없이 빠지나요?"* 를 물었다.
 *   답이 화면에 없었기 때문이다. 이제 **입력 전에** "N% 까지 바로 적용" 을 보이고, 그 선을 넘게 적으면
 *   칸 색과 버튼 글자('걸기' → '사장님께 승인 요청')가 바뀐다. 판정은 여전히 서버(POST)가 한다 — 화면 값은 안내다.
 */
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/hooks/useToast'
import { agencyRequest } from './agency-api'

interface Deal { id: number; pct: number; status: 'active' | 'pending_owner'; handle: string | null; influencer_name: string | null }
export interface AgencyDealsSummary { count: number; maxActivePct: number; pending: number }

/** 바로 적용되는 최대 소개비 % — 서버 `fitsBudget`(수수료 + 소개비 ≤ 상한)과 같은 식. 상한이 없으면 0. */
export function instantHeadroom(fee: number, budget: number): number {
  const h = Math.round((budget - fee) * 100) / 100
  return h > 0 ? h : 0
}

export function summarizeDeals(deals: Deal[]): AgencyDealsSummary {
  const active = deals.filter((d) => d.status === 'active')
  return {
    count: deals.length,
    maxActivePct: active.reduce((mx, d) => Math.max(mx, Number(d.pct) || 0), 0),
    pending: deals.length - active.length,
  }
}

export default function AgencyDealsSection({ sellerId, onChanged }: { sellerId: number; onChanged?: (s: AgencyDealsSummary) => void }) {
  /** null = 아직 모른다. 화면을 다 쓰므로 비워 두면 고장으로 보인다 */
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)
  const [deals, setDeals] = useState<Deal[]>([])
  const [terms, setTerms] = useState<{ fee: number; budget: number } | null>(null)
  const [handle, setHandle] = useState('')
  const [pct, setPct] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await agencyRequest<{ enabled?: boolean; deals?: Deal[]; fee?: number; budget?: number }>(`/stores/${sellerId}/influencer-deals`)
    if (!r.ok) { setFailed(true); return }
    setFailed(false)
    const list = r.data.deals || []
    setEnabled(!!r.data.enabled)
    setDeals(list)
    setTerms(typeof r.data.fee === 'number' && typeof r.data.budget === 'number' ? { fee: r.data.fee, budget: r.data.budget } : null)
    onChanged?.(summarizeDeals(list))
  }, [sellerId, onChanged])
  useEffect(() => { void load() }, [load])

  if (enabled === null) {
    return (
      <p className="px-4 py-10 text-center text-[13px] text-gray-500 dark:text-gray-400">
        {failed ? <>불러오지 못했어요. <button type="button" onClick={() => { void load() }} className="font-medium text-brand-text">다시 불러오기</button></> : '불러오는 중…'}
      </p>
    )
  }
  if (!enabled) return null

  const headroom = terms ? instantHeadroom(terms.fee, terms.budget) : null
  const typed = Number(pct)
  const needsOwner = headroom !== null && pct !== '' && Number.isFinite(typed) && typed > headroom

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const r = await agencyRequest<{ message?: string }>(`/stores/${sellerId}/influencer-deals`, { method: 'POST', body: { handle, pct } })
    setBusy(false)
    if (!r.ok) { toast.error(r.data.error || '걸지 못했어요.'); return }
    toast.success(r.data.message || '걸었어요.')
    setHandle(''); setPct('')
    void load()
  }

  async function end(id: number) {
    setBusy(true)
    const r = await agencyRequest(`/stores/${sellerId}/influencer-deals/${id}/end`, { method: 'POST' })
    setBusy(false)
    if (!r.ok) { toast.error(r.data.error || '끝내지 못했어요.'); return }
    void load()
  }

  return (
    <section className="mx-5 mt-5" data-testid="agency-deals">
      {/* 🧭 2026-12-23 — 문장 하나로 뭉쳐 있던 것을 '바로 되는 만큼' 과 '아이디가 무엇인지' 둘로. */}
      <p className="text-[15px] font-medium text-gray-900 dark:text-white" data-testid="agency-deals-headroom">
        {headroom === null ? '정한 한도 안이면 바로 적용돼요' : headroom > 0 ? `${headroom}%까지는 바로 적용돼요` : '모두 사장님 승인 뒤에 적용돼요'}
      </p>
      <p className="mt-1 text-[12px] leading-[1.55] text-gray-500 dark:text-gray-400">
        {headroom !== null && headroom > 0 ? '더 높으면 사장님 승인 뒤에 적용돼요. ' : ''}우리가 맡은 이용권에만 붙어요.
      </p>
      <form onSubmit={add} className="mt-3 flex gap-2">
        <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="유어샵 아이디" aria-label="유어샵 아이디" autoCapitalize="none" autoCorrect="off" aria-describedby="agency-handle-help"
          className="h-10 min-w-0 flex-1 rounded-xl bg-gray-50 dark:bg-white/5 px-3 text-[15px] text-gray-900 dark:text-white outline-none" />
        <span className="relative">
          <input value={pct} onChange={(e) => setPct(e.target.value)} type="number" inputMode="decimal" min={0} max={90} step={0.5} placeholder="0" aria-label="소개비 %"
            aria-invalid={needsOwner || undefined}
            className={`h-10 w-20 rounded-xl pl-3 pr-7 text-right text-[15px] tabular-nums outline-none ${needsOwner
              ? 'bg-gray-50 text-tone-warn ring-1 ring-tone-warn dark:bg-white/5'
              : 'bg-gray-50 text-gray-900 dark:bg-white/5 dark:text-white'}`} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-gray-400 dark:text-gray-500">%</span>
        </span>
        <button type="submit" disabled={busy || !handle.trim() || !pct} data-testid="agency-deals-submit"
          className="h-10 shrink-0 rounded-xl bg-brand px-4 text-[13px] font-medium text-white disabled:opacity-50">
          {needsOwner ? '사장님께 승인 요청' : '걸기'}
        </button>
      </form>
      <p id="agency-handle-help" className="mt-2 text-[12px] text-gray-500 dark:text-gray-400">유어샵 주소 urdeal.kr/u/ 뒤의 글자예요</p>
      {needsOwner && (
        <p className="mt-2 text-[12px] leading-[1.55] text-tone-warn" data-testid="agency-deals-over">
          {headroom}%를 넘어서 사장님이 승인해야 붙어요. 승인 전 판매에는 소개비가 나가지 않아요.
        </p>
      )}
      {deals.length > 0 && (
        <ul className="mt-3 divide-y divide-rule">
          {deals.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-gray-900 dark:text-white">{d.influencer_name || `@${d.handle}`}</span>
                <span className="block text-[12px] text-gray-500 dark:text-gray-400">
                  소개비 {d.pct}% · {d.status === 'active' ? '적용 중' : '사장님 승인 기다리는 중'}
                </span>
              </span>
              <button type="button" disabled={busy} onClick={() => { void end(d.id) }}
                className="h-9 shrink-0 rounded-lg px-3 text-[13px] font-medium text-gray-600 dark:text-gray-300 disabled:opacity-50">끝내기</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
