import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/hooks/useToast'
import { agencyCostBreakdown } from '@/shared/agency-store-invite'
import { agencyRequest } from './agency-api'

/**
 * 💰 에이전시 몫 % 정하기 — 2026-12-21 영입 링크 카드에서 '에이전시 정보'(관리자만)로 옮겼다.
 *   대표 *"이대로 시작"* (화면 정리 9번): 링크 카드는 **보내는 곳**, 몫은 **정해 두는 곳**에서.
 *   값·서버·검증은 그대로다 — `GET /store-invite` 로 읽고 `POST /store-invite/share` 로 저장한다(2026-11-11 결재).
 *   사장님은 링크 화면에서 이 % 를 보고 [맡기기] 하고, 그 순간 그 매장의 몫으로 저장된다.
 */
export function AgencyShareFields() {
  const [sharePct, setSharePct] = useState<number | null>(null)
  const [shareInput, setShareInput] = useState('')
  const [budgetPct, setBudgetPct] = useState(0)
  const [budgetInput, setBudgetInput] = useState('')
  // 🧮 2026-12-13 — 그 매장의 유어딜 수수료(서버가 준다). 못 받았으면 null → 그 줄을 숫자 없이 그린다.
  const [urdealFeePct, setUrdealFeePct] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    const r = await agencyRequest<{ sharePct?: number; budgetPct?: number; urdealFeePct?: number }>('/store-invite')
    if (!r.ok) { setError(r.data.error || '불러오지 못했어요.'); return }
    const pct = Number(r.data.sharePct) || 0
    setSharePct(pct); setShareInput(pct ? String(pct) : '')
    const bp = Number(r.data.budgetPct) || 0
    setBudgetPct(bp); setBudgetInput(bp ? String(bp) : '')
    setUrdealFeePct(Number.isFinite(Number(r.data.urdealFeePct)) && r.data.urdealFeePct != null ? Number(r.data.urdealFeePct) : null)
  }, [])
  useEffect(() => { void load() }, [load])

  async function saveShare() {
    const pct = shareInput.trim() === '' ? 0 : Number(shareInput)
    const budget = budgetInput.trim() === '' ? 0 : Number(budgetInput)
    setBusy(true)
    const r = await agencyRequest<{ sharePct: number; budgetPct: number; message?: string }>('/store-invite/share', { method: 'POST', body: { pct, budget_pct: budget } })
    setBusy(false)
    if (!r.ok) { toast.error(r.data.error || '저장하지 못했어요.'); return }
    setSharePct(Number(r.data.sharePct) || 0)
    setBudgetPct(Number(r.data.budgetPct) || 0)
    toast.success(r.data.message || '저장했어요.')
  }

  if (error) {
    return (
      <div className="mt-5 rounded-2xl bg-white dark:bg-[#1D1F29] p-6 shadow-lift">
        <p className="text-[13px] text-tone-bad">{error}</p>
        <button type="button" onClick={() => { void load() }} className="mt-3 h-10 rounded-xl bg-brand px-4 text-[13px] font-medium text-white">다시 시도</button>
      </div>
    )
  }
  if (sharePct === null) return null
  return (
    <div className="mt-5 rounded-2xl bg-white dark:bg-[#1D1F29] p-6 shadow-lift" data-testid="agency-share-fields">
      <p className="text-[15px] font-medium text-gray-900 dark:text-white">영입 링크에 붙는 수수료</p>
      <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">영입 링크를 받은 사장님이 이 %를 보고 맡겨요.</p>
      <div className="mt-3">
        {([
          // 🧭 2026-12-13 — "상한 = 인플루언서 몫" 으로 읽혔다. 상한이 **우리 수수료까지 합친** 값이라는 것을 라벨이 말한다.
          { id: 'agency-invite-share-pct', label: '우리 수수료', hint: '에이전시가 받는 몫이에요. 판매액의 %로, 사장님이 맡기면 그 매장에 그대로 적용돼요', value: shareInput, set: setShareInput },
          { id: 'agency-invite-budget-pct', label: '마케팅 비용 상한', hint: '우리 수수료와 인플루언서 소개비를 합친 최대치예요. 비워 두면 소개비를 걸 때마다 사장님 승인이 필요해요', value: budgetInput, set: setBudgetInput },
        ] as const).map((f) => (
          <div key={f.id} className="mt-2 flex items-center gap-3 first:mt-0">
            <label htmlFor={f.id} className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium text-gray-900 dark:text-white">{f.label}</span>
              <span className="block text-[12px] text-gray-500 dark:text-gray-400">{f.hint}</span>
            </label>
            <span className="relative">
              <input id={f.id} type="number" inputMode="decimal" min={0} max={90} step={0.5} value={f.value}
                onChange={(e) => f.set(e.target.value)} placeholder="0"
                className="h-10 w-20 rounded-xl bg-gray-50 dark:bg-white/5 pl-3 pr-7 text-right text-[15px] text-gray-900 dark:text-white tabular-nums outline-none" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-gray-400 dark:text-gray-500">%</span>
            </span>
          </div>
        ))}
      </div>
      <CostBreakdown urdealPct={urdealFeePct} feePct={Number(shareInput) || 0} budgetPct={Number(budgetInput) || 0} />
      <button type="button" disabled={busy || ((Number(shareInput) || 0) === sharePct && (Number(budgetInput) || 0) === budgetPct)} onClick={() => { void saveShare() }}
        className="mt-3 h-10 w-full rounded-xl bg-brand px-4 text-[13px] font-medium text-white disabled:opacity-50">{busy ? '저장하는 중…' : '저장'}</button>
    </div>
  )
}

/**
 * 🧮 사장님이 판매액에서 내는 돈 — 2026-12-13 에이전시 질문 *"회사는 별도로 가져가는 건가요? 여기엔 표시가 안 되는 거죠?"*.
 *   유어딜 수수료가 이 화면에 아예 없어서 생긴 질문이다. 입력하는 대로 바로 다시 센다(저장 전에도).
 */
function CostBreakdown({ urdealPct, feePct, budgetPct }: { urdealPct: number | null; feePct: number; budgetPct: number }) {
  const b = agencyCostBreakdown(urdealPct ?? 0, feePct, budgetPct)
  const row = (label: string, value: string, note?: string) => (
    <div className="flex items-baseline gap-3 py-2">
      <span className="min-w-0 flex-1 text-[13px] text-gray-600 dark:text-gray-300">{label}{note ? <span className="block text-[12px] text-gray-400 dark:text-gray-500">{note}</span> : null}</span>
      <span className="text-[13px] font-medium text-gray-900 dark:text-white tabular-nums">{value}</span>
    </div>
  )
  return (
    <div className="mt-3 border-t border-rule pt-2" data-testid="agency-invite-cost-breakdown">
      <p className="py-1 text-[12px] text-gray-500 dark:text-gray-400">사장님이 판매액에서 내는 돈</p>
      {row('유어딜 수수료', urdealPct == null ? '별도' : `${b.urdeal}%`, '우리 수수료와 따로 빠져요. 부가세 별도')}
      {row('우리 수수료', `${b.fee}%`)}
      {row('인플루언서 소개비', b.hasBudget ? `최대 ${b.influencerMax}%` : '상한 미정', b.hasBudget ? '상한에서 우리 수수료를 뺀 만큼' : '건별로 사장님 승인')}
      <div className="flex items-baseline gap-3 border-t border-rule pt-2">
        <span className="min-w-0 flex-1 text-[13px] font-medium text-gray-900 dark:text-white">합계</span>
        <span className="text-[15px] font-bold text-gray-900 dark:text-white tabular-nums">{urdealPct == null ? '—' : `${b.hasBudget ? '최대 ' : ''}${b.totalMax}%`}</span>
      </div>
    </div>
  )
}
