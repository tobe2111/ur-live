/**
 * 🏪 매장 운영자 관리 — 소유자 전용 (2026-08-19)
 *   설계 SSOT: `docs/design/store-operator-model.md` 2단계
 *
 * 여기서 부여하는 것은 **운영 권한**이지 소유권이 아니다. 사업자정보·정산계좌는 매장에 남고,
 * 소유자는 언제든 조건 없이 회수할 수 있다(§4.3 불변원칙 #2). 회수해도 그 사람이 만든
 * 상품·주문·리뷰는 매장에 그대로 남는다.
 */
import { useEffect, useState, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import SellerLayout from '@/components/SellerLayout'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import { Loader2 } from 'lucide-react'
import SegmentedTabs from '@/components/ui/segmented-tabs'
import Fold from './owner-kit/Fold'
import ReachPicture, { type Helper } from './seller-operators/ReachPicture'
import { formatKSTDate } from '@/utils/date'
import AgencyLinkCard from './seller-operators/AgencyLinkCard'
import { alertDialog, confirmDialog } from '@/components/ui/confirm-dialog'

interface OperatorRow {
  user_id: number
  role: string
  granted_at: string | null
  revoked_at: string | null
  user_name: string | null
  user_handle: string | null
  user_email: string | null
}

export default function SellerOperatorsPage() {
  const [rows, setRows] = useState<OperatorRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [handle, setHandle] = useState('')
  const [busy, setBusy] = useState(false)
  // 에이전시 알림·초대에서 오면 그쪽이 열려 있다(`?who=agency`).
  const [params] = useSearchParams()
  const [who, setWho] = useState<Helper>(params.get('who') === 'agency' ? 'agency' : 'staff')
  const [agencies, setAgencies] = useState(0)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const r = await api.get('/api/seller/operators')
      if (!r.data?.success) throw new Error(r.data?.error || '불러오지 못했습니다')
      setRows(r.data.data || [])
    } catch (e: any) {
      // 에러를 '운영자 0명'으로 삼키면 소유자가 남의 접근을 못 본다 — 반드시 드러낸다.
      setError(e?.response?.data?.error || '운영자 목록을 불러오지 못했습니다')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function grant(e: React.FormEvent) {
    e.preventDefault()
    const v = handle.trim()
    if (!v || busy) return
    setBusy(true)
    try {
      const body = v.includes('@') && v.includes('.') ? { email: v } : { handle: v }
      const r = await api.post('/api/seller/operators', body)
      if (!r.data?.success) throw new Error(r.data?.error || '추가 실패')
      setHandle('')
      await load()
    } catch (e: any) {
      void alertDialog(e?.response?.data?.error || '직원을 추가하지 못했어요')
    } finally {
      setBusy(false)
    }
  }

  async function revoke(userId: number, label: string) {
    if (!(await confirmDialog({ message: `${label} 님이 더는 관리하지 못하게 할까요?\n\n그동안 올린 이용권과 주문 기록은 그대로 남아요.`, danger: true }))) return
    try {
      const r = await api.post(`/api/seller/operators/${userId}/revoke`)
      if (!r.data?.success) throw new Error(r.data?.error || '회수 실패')
      await load()
    } catch (e: any) {
      void alertDialog(e?.response?.data?.error || '끊지 못했어요')
    }
  }

  const active = rows.filter(r => !r.revoked_at)
  const past = rows.filter(r => r.revoked_at)

  return (
    <SellerLayout title="직원·에이전시 맡기기">
      <SEO title="직원·에이전시 맡기기 - 유어딜" description="매장 운영 권한 관리" url="/seller/operators" />

      <div className="mx-auto max-w-xl space-y-5">
        <SegmentedTabs<Helper> ariaLabel="누구에게 맡길까요" value={who} onChange={setWho}
          items={[
            { id: 'staff', label: '직원', count: active.length || undefined },
            { id: 'agency', label: '에이전시', count: agencies || undefined },
          ]} />
        <ReachPicture who={who} />

        {/* 둘 다 불러 두고 고른 쪽만 보인다 — 탭 숫자를 처음부터 알고, 오가도 다시 안 받는다. */}
        <div hidden={who !== 'agency'}><AgencyLinkCard onCount={setAgencies} /></div>

        <div hidden={who !== 'staff'}>
          <form onSubmit={grant} className="flex gap-2">
            <input
              value={handle}
              onChange={e => setHandle(e.target.value)}
              aria-label="직원 이메일이나 아이디"
              placeholder="직원 이메일이나 아이디"
              className="h-12 min-w-0 flex-1 rounded-xl border border-gray-200 px-4 text-[15px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10"
              maxLength={255}
            />
            <button type="submit" disabled={busy || !handle.trim()} className="ur-btn ur-btn-lg ur-btn-primary shrink-0 whitespace-nowrap disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="추가하는 중" /> : '추가'}
            </button>
          </form>

          {error ? (
            <div className="mt-5">
              <p className="text-[13px] text-tone-bad">{error}</p>
              <button type="button" onClick={load} className="mt-1 min-h-[40px] text-[13px] font-medium text-brand-text">다시 시도</button>
            </div>
          ) : loading ? (
            <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>
          ) : active.length > 0 && (
            <ul className="mt-3 divide-y divide-rule">
              {active.map(r => {
                const label = r.user_name || r.user_handle || `사용자 #${r.user_id}`
                return (
                  <li key={r.user_id} className="flex min-h-[64px] items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium text-gray-900">{label}</p>
                      <p className="truncate text-[13px] text-gray-500">{r.user_handle ? `@${r.user_handle}` : r.user_email}</p>
                    </div>
                    <button type="button" onClick={() => revoke(r.user_id, label)} className="h-10 shrink-0 rounded-lg px-3 text-[13px] font-medium text-gray-600 hover:bg-gray-100">끊기</button>
                  </li>
                )
              })}
            </ul>
          )}

          {past.length > 0 && (
            <Fold title="그만둔 직원" hint={`${past.length}명`} className="mt-3 border-t border-rule">
              <ul className="divide-y divide-rule">
                {past.map(r => (
                  <li key={r.user_id} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="min-w-0 truncate text-[13px] text-gray-700">{r.user_name || r.user_handle || `사용자 #${r.user_id}`}</span>
                    <span className="shrink-0 text-[12px] text-gray-500">{r.granted_at && formatKSTDate(r.granted_at)} ~ {r.revoked_at && formatKSTDate(r.revoked_at)}</span>
                  </li>
                ))}
              </ul>
            </Fold>
          )}
        </div>
      </div>
    </SellerLayout>
  )
}
