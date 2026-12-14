/**
 * 🔑 2026-12-14 대표 *"키 회수 기능"* — 파트너 API 키 목록 · 개별 회수 (`/admin/partner-keys`).
 *
 * 종전엔 오남용이 보여도 끌 수 있는 것이 **전체 끄개**(`partner_api_disabled`)뿐이었다.
 * 여기서는 키 하나만 회수한다 — 다음 요청부터 401. 사유는 감사 기록(admin_audit_logs)에 남는다.
 * 원래 키는 어드민도 볼 수 없다(서버엔 해시뿐) — 앞 8자 접두로만 알아본다.
 * 회수 권한: super·ops(서버가 판정). 목록은 관리자 누구나.
 */
import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'
import AdminLayout from '@/components/AdminLayout'
import { DashboardPageHeader } from '@/components/dashboard'
import { toast } from '@/hooks/useToast'
import { formatKST } from '@/utils/date'

interface KeyRow {
  id: number
  user_id: number
  user_name: string | null
  handle: string | null
  name: string | null
  key_prefix: string
  created_at: string | null
  last_used_at: string | null
  revoked_at: string | null
}

const errText = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { error?: unknown } } })?.response?.data?.error as string || fallback

const when = (v: string | null) => (v ? formatKST(v) : '—')

export default function AdminPartnerKeysPage() {
  const [rows, setRows] = useState<KeyRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [apiDisabled, setApiDisabled] = useState(false)
  const [q, setQ] = useState('')
  const [showRevoked, setShowRevoked] = useState(false)
  const [revoking, setRevoking] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const h = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('admin_token')}` } })

  const load = useCallback(async (query: string, revoked: boolean) => {
    setLoading(true)
    setLoadError(false)
    try {
      const r = await api.get('/api/admin/partner-keys', { ...h(), params: { q: query || undefined, revoked: revoked ? '1' : undefined } })
      setRows(Array.isArray(r.data?.data) ? r.data.data : [])
      setApiDisabled(!!r.data?.api_disabled)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load('', false) }, [load])

  const revoke = async (id: number) => {
    if (!reason.trim()) { toast.error('회수 사유를 적어 주세요'); return }
    setBusy(true)
    try {
      await api.post(`/api/admin/partner-keys/${id}/revoke`, { reason: reason.trim() }, h())
      toast.success('키를 회수했습니다. 다음 요청부터 막힙니다')
      setRevoking(null)
      setReason('')
      await load(q, showRevoked)
    } catch (e) {
      toast.error(errText(e, '회수하지 못했습니다'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminLayout title="API 키">
      <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6 lg:p-8">
        <DashboardPageHeader title="파트너 API 키" subtitle="유저가 만든 API 키를 보고, 문제가 있는 키 하나만 회수합니다. 원래 키는 볼 수 없고 앞 8자로 알아봅니다." />

        {apiDisabled && (
          <p className="text-sm text-red-600">지금 파트너 API 전체가 꺼져 있습니다(끄개 open_api_disabled 또는 partner_api_disabled).</p>
        )}

        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => { e.preventDefault(); void load(q, showRevoked) }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="유저 id · 이름 · 핸들 · urk_ 앞자리"
            className="flex-1 min-w-[200px] px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-900 bg-white"
          />
          <label className="flex items-center gap-1 text-sm text-gray-600">
            <input type="checkbox" checked={showRevoked} onChange={(e) => { setShowRevoked(e.target.checked); void load(q, e.target.checked) }} />
            회수된 키도 보기
          </label>
          <button type="submit" className="ur-btn ur-btn-md ur-btn-primary">검색</button>
        </form>

        {loadError ? (
          <p className="text-sm text-gray-500">목록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>
        ) : loading ? (
          <p className="text-sm text-gray-500">불러오는 중…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">키가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto bg-white rounded-xl border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">유저</th>
                  <th className="px-3 py-2 text-left font-medium">키</th>
                  <th className="px-3 py-2 text-left font-medium">만든 때</th>
                  <th className="px-3 py-2 text-left font-medium">마지막 사용</th>
                  <th className="px-3 py-2 text-left font-medium">상태</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((k) => (
                  <tr key={k.id} className="border-t border-gray-100 align-top">
                    <td className="px-3 py-2 text-gray-900">
                      {k.user_name || '(이름 없음)'} <span className="text-gray-400">#{k.user_id}</span>
                      {k.handle && <div className="text-xs text-gray-500">@{k.handle}</div>}
                    </td>
                    <td className="px-3 py-2 text-gray-900">
                      <span className="font-mono">{k.key_prefix}…</span>
                      <div className="text-xs text-gray-500">{k.name || '이름 없음'}</div>
                    </td>
                    <td className="px-3 py-2 text-gray-600 tabular-nums">{when(k.created_at)}</td>
                    <td className="px-3 py-2 text-gray-600 tabular-nums">{when(k.last_used_at)}</td>
                    <td className="px-3 py-2">
                      {k.revoked_at ? (
                        <span className="text-gray-400">회수됨 {when(k.revoked_at)}</span>
                      ) : revoking === k.id ? (
                        <div className="flex flex-col gap-2 min-w-[220px]">
                          <input
                            autoFocus
                            value={reason}
                            maxLength={200}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="회수 사유(감사 기록에 남습니다)"
                            className="px-2 py-1 border border-gray-200 rounded text-sm text-gray-900 bg-white"
                          />
                          <div className="flex gap-2">
                            <button disabled={busy} onClick={() => void revoke(k.id)}
                              className="px-3 py-1 rounded bg-red-600 text-white text-xs font-medium disabled:opacity-50">회수</button>
                            <button disabled={busy} onClick={() => { setRevoking(null); setReason('') }}
                              className="px-3 py-1 rounded border border-gray-200 text-gray-600 text-xs">취소</button>
                          </div>
                        </div>
                      ) : (
                        <button onClick={() => { setRevoking(k.id); setReason('') }}
                          className="text-red-600 text-xs font-medium hover:underline">회수하기</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
