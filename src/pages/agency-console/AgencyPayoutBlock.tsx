/**
 * 💸 에이전시가 받을 돈('매출과 수익' 화면의 위쪽) — 유어딜이 에이전시 몫을 지급하는 길 (결재 3단계, 2026-11-01)
 *   서버: `GET /api/agency-console/payouts` · `POST /payouts/request`(관리자만).
 *   로직 SSOT: `worker/utils/agency-share-payout.ts`. 게이트 `agency_share_payout_enabled` 기본 OFF.
 *
 * 꺼져 있으면 아무것도 그리지 않는다(판매와 설명만 남는다) — 쓰지 않는 길을 보여 주지 않는다.
 * 순서: 받을 돈과 신청 → 가운데 칸(`children` = 판매) → 가끔 보는 것(지급 내역 · 주민등록번호 · 규칙).
 * 금액은 전부 서버가 잰 값이다. 화면은 계산하지 않는다(정산 분기·원천징수는 서버 `planAgencyPayout`).
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/useToast'
import { formatNumber } from '@/utils/format'
import { formatKSTDate } from '@/utils/date'
import Fold from '@/pages/owner-kit/Fold'
import AgencyMoneyPath from './AgencyMoneyPath'
import type { AgencyPayoutsResponse } from './agency-payout-model'
import { agencyRequest } from './agency-api'
import TaxIdSheet from '@/pages/influencer-settlement/TaxIdSheet'
import { commissionPayoutDayLabel, resolveCommissionPayoutDay } from '@/shared/commission-payout-day'
// 🎬 2026-11-02 시안 7차 "정산 요청"(대표 "7차도 다 해주고") — 신청하면 '지금 받을 수 있어요' 금액이 새 값으로 올라와 바뀌고,
//   신청한 돈이 옮겨 간 '처리 중' 칸이 옅은 파랑으로 한 번 켜진다. 사장님 정산은 신청 버튼이 없어(매주 자동) 이 화면에만 있다.
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-payout', `@keyframes ur-po-flash { 0% { background-color: transparent; } 20%, 70% { background-color: var(--brand-tint); } 100% { background-color: transparent; } }@keyframes ur-po-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }.ur-po-flash { border-radius: 8px; animation: ur-po-flash 1.4s ease both; }.ur-po-in { display: inline-block; animation: ur-po-in .35s cubic-bezier(.2,1,.3,1) backwards; }@media (prefers-reduced-motion: reduce){.ur-po-flash,.ur-po-in{animation:none!important}}`)

const STATUS_LABEL: Record<string, string> = { requested: '처리 중', paid: '지급 완료', rejected: '반려' }

export default function AgencyPayoutBlock({ canManage, initial, onChanged, children, footer }: {
  canManage: boolean
  initial: AgencyPayoutsResponse | null
  onChanged: (r: AgencyPayoutsResponse) => void
  /** 받을 돈 아래 — 판매. */
  children?: ReactNode
  /** 맨 아래 접힌 설명. */
  footer?: ReactNode
}) {
  const [data, setData] = useState<AgencyPayoutsResponse | null>(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError('')
    const r = await agencyRequest<AgencyPayoutsResponse>('/payouts')
    if (!r.ok) { setError(r.data.error || '정산 내역을 불러오지 못했어요'); return }
    setData(r.data)
    onChanged(r.data)
  }, [onChanged])

  useEffect(() => { void load() }, [load])
  // 🪪 2026-11-25 개인 에이전시 — 3.3% 신고(간이지급명세서)에 주민등록번호가 필요하다. 사업자는 해당 없음.
  const [taxId, setTaxId] = useState<string | null>(null)
  const [taxSheet, setTaxSheet] = useState(false)
  useEffect(() => {
    void agencyRequest<{ data?: { registered?: boolean; masked?: string } }>('/tax-id').then((r) => { if (r.ok && r.data.data?.registered) setTaxId(r.data.data.masked || '등록됨') })
  }, [])

  const b = data?.balance
  const min = data?.minAmount ?? 10_000
  // 📅 2026-11-03 대표 *"에이전시도 같은 날로"* — 신청한 몫은 인플루언서와 같은 월 정산일에 보낸다.
  const payDay = commissionPayoutDayLabel(resolveCommissionPayoutDay(data?.payoutDay))
  const hasOpen = (data?.payouts || []).some((p) => p.status === 'requested')
  const canRequest = canManage && !!b && b.available >= min && !hasOpen

  const [sent, setSent] = useState(0) // 🎬 신청이 끝난 횟수 — 바뀔 때 금액·처리 중 칸이 한 번 움직인다
  async function request() {
    if (!b) return
    if (!(await confirmDialog(`${formatNumber(b.available)}원 지급을 신청할까요? ${payDay}에 유어딜이 보내 드려요.`))) return
    setBusy(true)
    const r = await agencyRequest<{ net?: number }>('/payouts/request', { method: 'POST' })
    setBusy(false)
    if (!r.ok) { toast.error(r.data.error || '신청하지 못했어요'); return }
    toast.success('지급을 신청했어요.')
    await load()
    setSent((n) => n + 1)
  }

  const on = !!data?.enabled && !!b
  return (
    <div className="px-5 py-5" data-testid="agency-payout">
      {error && !data && (
        <div className="mb-8">
          <p className="text-[15px] text-gray-700 dark:text-gray-200">{error}</p>
          <button type="button" onClick={() => { void load() }} className="mt-3 text-[15px] font-medium text-brand-text">다시 시도</button>
        </div>
      )}
      {on && (
        <div className="mb-12">
          <p className="text-[13px] text-gray-500 dark:text-gray-400">지금 받을 수 있어요</p>
          <p className="mt-1 text-[28px] font-bold tabular-nums tracking-[-0.01em] text-gray-900 dark:text-white">
            <span key={sent} className={sent ? 'ur-po-in' : undefined}>{formatNumber(b.available)}</span><span className="ml-1 text-[16px] font-bold">원</span>
          </p>
          <AgencyMoneyPath balance={b} payDay={payDay} sent={sent} />
          {canManage ? (
            <button type="button" disabled={!canRequest || busy} onClick={() => { void request() }}
              className="mt-5 h-12 w-full rounded-xl bg-brand text-[15px] font-bold text-white disabled:opacity-40">
              {hasOpen ? '처리 중인 신청이 있어요' : b.available < min ? `${formatNumber(min)}원부터 신청할 수 있어요` : '지급 신청'}
            </button>
          ) : (
            <p className="mt-5 text-[13px] text-gray-500 dark:text-gray-400">지급 신청은 관리자가 할 수 있어요.</p>
          )}
        </div>
      )}
      {children}
      <div className="mt-12 divide-y divide-rule border-t border-rule">
        {on && data.payouts.length > 0 && (
          <Fold title="지급 내역" hint={`${data.payouts.length}건`} testId="agency-payout-history">
            <ul className="divide-y divide-rule">
              {data.payouts.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium tabular-nums text-gray-900 dark:text-white">{formatNumber(p.net_amount)}원</span>
                    <span className="block text-[12px] text-gray-400 dark:text-gray-500">
                      {formatKSTDate(p.created_at)} 신청
                      {p.withholding_amount > 0 ? ` · 원천징수 ${formatNumber(p.withholding_amount)}원` : ''}
                    </span>
                  </span>
                  <span className={`shrink-0 text-[13px] font-medium ${p.status === 'paid' ? 'text-tone-ok' : 'text-gray-500 dark:text-gray-400'}`}>
                    {STATUS_LABEL[p.status] ?? p.status}
                  </span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
        {on && canManage && (
          <button type="button" onClick={() => setTaxSheet(true)} data-testid="agency-taxid-open"
            className="flex min-h-[48px] w-full items-center gap-2 text-left text-[15px] font-medium text-gray-900 dark:text-white active:opacity-70">
            <span className="flex-1">주민등록번호</span>
            <span className="text-[13px] font-normal text-gray-500 dark:text-gray-400">{taxId ?? '사업자가 아니면 필요해요'}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
          </button>
        )}
        {footer}
        {on && (
          <Fold title="지급일과 세금" testId="agency-payout-rules">
            <ul className="flex flex-col gap-2 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
              <li>{payDay}에 보내요. 신청하지 않아도 그날 {formatNumber(min)}원 이상이면 자동으로 신청돼요.</li>
              <li>환불되면 그만큼 빠져요.</li>
              <li>사업자는 세금계산서로 공제 없이, 개인은 3.3%를 떼고 받아요.</li>
            </ul>
          </Fold>
        )}
      </div>
      {taxSheet && (
        <TaxIdSheet onClose={() => setTaxSheet(false)} onSaved={(m) => setTaxId(m)}
          save={async (legal_name, rrn) => {
            const r = await agencyRequest<{ data?: { masked?: string }; error?: string }>('/tax-id', { method: 'PUT', body: { legal_name, rrn } })
            return r.ok ? { ok: true, masked: r.data.data?.masked } : { ok: false, error: r.data.error }
          }} />
      )}
    </div>
  )
}
