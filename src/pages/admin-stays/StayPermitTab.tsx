/** 🏨 어드민 숙소 운영 › 영업신고 (2026-12-23). 서류를 눈으로 보고 확인하거나 판매를 멈춘다. */
import { useState } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog'
import { DashboardLoading, DashboardLoadError } from '@/components/dashboard'
import { safeHttpHref } from '@/utils/safe-external-url'
import { stayPermitKindLabel, type StayPermitStatus } from '@/shared/stay-permit'

export interface PermitRow {
  id: number; name: string; seller_name: string | null; business_name: string | null; address: string | null
  status: StayPermitStatus; kind: string | null; permit_no: string | null; url: string | null; reason: string | null; on_sale: boolean
}
const LABEL: Record<StayPermitStatus, string> = { pending: '확인 필요', none: '서류 없음', rejected: '반려', verified: '확인 완료' }

export function useStayPermits() {
  return useApiQuery<PermitRow[]>(['admin', 'stay-permits'], '/api/admin/stays/permits', {
    select: (raw) => { const r = raw as { success?: boolean; data?: PermitRow[] } | null; return r?.success ? r.data || [] : [] },
  })
}

export default function StayPermitTab() {
  const q = useStayPermits()
  const [busy, setBusy] = useState(0)

  async function act(row: PermitRow, action: 'verify' | 'reject') {
    let reason = ''
    if (action === 'verify') {
      if (!(await confirmDialog(`${row.name}\n${stayPermitKindLabel(row.kind)} ${row.permit_no}\n주소와 이름이 서류와 같은가요? 확인하면 판매가 시작돼요.`))) return
    } else {
      reason = ((await promptDialog({ message: '이유를 적어 주세요. 사장님에게 보이고 판매가 멈춰요:', prompt: {} })) || '').trim()
      if (!reason) return
    }
    setBusy(row.id)
    try {
      await api.patch(`/api/admin/stays/${row.id}/permit`, { action, reason }, { headers: { Authorization: `Bearer ${localStorage.getItem('admin_token')}` } })
      toast.success(action === 'verify' ? '확인 완료' : '판매를 멈췄어요')
      q.refetch()
    } catch (e) {
      toast.error((e as { response?: { data?: { error?: string } } }).response?.data?.error || '처리하지 못했어요')
    } finally { setBusy(0) }
  }

  if (q.isLoading) return <DashboardLoading />
  if (q.isError) return <DashboardLoadError error={q.error} onRetry={() => q.refetch()} loginPath="/admin/login" label="숙소 서류" />
  const rows = q.data ?? []
  if (!rows.length) return <p className="py-10 text-center text-sm text-gray-500">입점한 숙소가 없어요</p>
  return (
    <ul className="divide-y divide-rule rounded-[var(--dash-radius,16px)] border border-rule bg-white">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row" data-permit-row={r.status}>
          {r.url ? (
            <a href={safeHttpHref(r.url)} target="_blank" rel="noopener noreferrer" className="block h-32 w-full shrink-0 overflow-hidden rounded-lg bg-gray-100 sm:w-28">
              <img src={r.url} alt={`${r.name} 영업신고 서류`} className="h-full w-full object-contain" />
            </a>
          ) : <div className="flex h-32 w-full shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xs text-gray-500 sm:w-28">서류 없음</div>}
          <div className="min-w-0 flex-1 text-sm text-gray-700">
            <p className="font-semibold text-gray-900">{r.name}</p>
            <p>{LABEL[r.status]}, {r.on_sale ? '판매 중' : '판매 멈춤'}</p>
            <p className="text-gray-500">{r.business_name || r.seller_name || '매장 이름 없음'}</p>
            <p className="text-gray-500">{r.address || '주소 없음'}</p>
            {r.permit_no && <p className="text-gray-500">{stayPermitKindLabel(r.kind)} {r.permit_no}</p>}
            {r.status === 'rejected' && r.reason && <p className="text-tone-bad">{r.reason}</p>}
          </div>
          <div className="flex shrink-0 gap-2 sm:flex-col">
            {r.status !== 'verified' && r.url && <button type="button" disabled={busy === r.id} onClick={() => act(r, 'verify')} className="ur-btn ur-btn-sm ur-btn-primary">확인 완료</button>}
            {r.status !== 'rejected' && <button type="button" disabled={busy === r.id} onClick={() => act(r, 'reject')} className="ur-btn ur-btn-sm ur-btn-secondary">{r.url ? '반려' : '판매 멈추기'}</button>}
          </div>
        </li>
      ))}
    </ul>
  )
}
