import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import { Plus, Trash2, Ticket, Copy, Send, X, Pencil } from 'lucide-react'
import AdminLayout from '@/components/AdminLayout'
import { DashboardPageHeader, DashboardLoadError } from '@/components/dashboard'
import { formatNumber } from '@/utils/format'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { formatKSTDate, parseUTCDate } from '@/utils/date'
import { Select } from '@/components/ui/select'
import { DateInput } from '@/components/ui/date-input'
import { copyText } from '@/lib/copy-text'

interface Coupon {
  id: number; code: string; name: string; type: string; value: number
  min_order_amount: number; max_discount: number | null
  total_count: number; used_count: number
  is_active: number; expires_at: string | null; created_at: string
}

type Segment = 'all' | 'vip' | 'new' | 'dormant' | 'active'

export default function AdminCouponsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery.
  const { data: coupons = [], isLoading: loading, isError, error, refetch } = useApiQuery<Coupon[]>(
    ['admin', 'coupons'], '/api/admin/coupons',
    { select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const loadCoupons = () => refetch()
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState({
    code: '', name: '', type: 'fixed' as 'fixed' | 'percent',
    value: 0, min_order_amount: 0, max_discount: 0, total_count: 0, expires_at: ''
  })
  const [submitting, setSubmitting] = useState(false)

  // 세그먼트 발송 상태
  const [segmentModalOpen, setSegmentModalOpen] = useState(false)
  const [segmentCouponId, setSegmentCouponId] = useState<number | null>(null)
  const [segment, setSegment] = useState<Segment>('all')
  const [sendingSegment, setSendingSegment] = useState(false)

  const headers = { Authorization: `Bearer ${localStorage.getItem('admin_token')}` }

  useEffect(() => {
    if (!localStorage.getItem('admin_token')) {
      navigate('/admin/login', { replace: true })
    }
  }, [navigate])

  function generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    let code = 'UR-'
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)]
    code += '-'
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)]
    setForm(f => ({ ...f, code }))
  }

  function resetForm() {
    setEditingId(null)
    setForm({ code: '', name: '', type: 'fixed', value: 0, min_order_amount: 0, max_discount: 0, total_count: 0, expires_at: '' })
  }

  function startEdit(c: Coupon) {
    setEditingId(c.id)
    setForm({
      code: c.code,
      name: c.name,
      type: (c.type === 'percent' ? 'percent' : 'fixed'),
      value: c.value ?? 0,
      min_order_amount: c.min_order_amount ?? 0,
      max_discount: c.max_discount ?? 0,
      total_count: c.total_count ?? 0,
      // datetime-local 은 'YYYY-MM-DDTHH:mm' 형식 필요 — DATETIME 공백 구분도 변환
      expires_at: c.expires_at ? c.expires_at.replace(' ', 'T').slice(0, 16) : '',
    })
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleCreate() {
    if (!form.code || !form.name || !form.value) {
      toast.error(t('admin.coupons.k002', { defaultValue: '코드, 이름, 할인값을 입력해주세요' }))
      return
    }
    setSubmitting(true)
    try {
      const res = editingId
        ? await api.patch(`/api/admin/coupons/${editingId}`, form, { headers })
        : await api.post('/api/admin/coupons', form, { headers })
      if (res.data.success) {
        toast.success(editingId
          ? t('admin.coupons.k048', { defaultValue: '쿠폰이 수정되었습니다' })
          : t('admin.coupons.k003', { defaultValue: '쿠폰이 생성되었습니다' }))
        setShowForm(false)
        resetForm()
        loadCoupons()
      } else {
        toast.error(res.data.error || (editingId
          ? t('admin.coupons.k049', { defaultValue: '수정 실패' })
          : t('admin.coupons.k004', { defaultValue: '생성 실패' })))
      }
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string; message?: string }; status?: number } }).response?.data?.error
        || (editingId
          ? t('admin.coupons.k050', { defaultValue: '쿠폰 수정 실패' })
          : t('admin.coupons.k005', { defaultValue: '쿠폰 생성 실패' })))
    }
    finally { setSubmitting(false) }
  }

  async function handleDelete(id: number) {
    if (!(await confirmDialog({ message: t('admin.coupons.k006', { defaultValue: '이 쿠폰을 삭제하시겠습니까?' }), danger: true }))) return
    try {
      await api.delete(`/api/admin/coupons/${id}`, { headers })
      toast.success(t('admin.coupons.k007', { defaultValue: '삭제되었습니다' }))
      refetch()
    } catch { toast.error(t('admin.coupons.k008', { defaultValue: '삭제 실패' })) }
  }

  function copyCode(code: string) {
    copyText(code).then(() => toast.success(`${code} 복사됨`), () => toast.error('복사하지 못했어요'))
  }

  function openSegmentModal(couponId: number) {
    setSegmentCouponId(couponId)
    setSegment('all')
    setSegmentModalOpen(true)
  }

  async function sendCouponToSegment() {
    if (!segmentCouponId) return
    setSendingSegment(true)
    try {
      const res = await api.post(`/api/admin/coupons/${segmentCouponId}/send-segment`, { segment }, { headers })
      if (res.data.success) {
        toast.success(res.data.message || `${res.data.data?.sent_count || 0}명에게 쿠폰이 발송되었습니다`)
        setSegmentModalOpen(false)
      } else {
        toast.error(res.data.error || t('admin.coupons.k009', { defaultValue: '발송 실패' }))
      }
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } }).response?.data?.error || t('admin.coupons.k010', { defaultValue: '세그먼트 발송 실패' }))
    } finally {
      setSendingSegment(false)
    }
  }

  return (
    <AdminLayout title={t('admin.pages.coupons')}>
      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
        <DashboardPageHeader
          title={t('admin.pages.coupons')}
          subtitle={t('admin.coupons.k011', { defaultValue: "할인 쿠폰 생성 및 관리" })}
          icon={<Ticket className="h-5 w-5" />}
          actions={
            <button
              onClick={() => { const opening = !showForm; setShowForm(opening); resetForm(); if (opening) generateCode() }}
              className="ur-btn ur-btn-md ur-btn-primary inline-flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              쿠폰 생성
            </button>
          }
        />

        {/* 쿠폰 생성 폼 */}
        {showForm && (
          <div className="bg-white border border-gray-200 rounded-xl p-6 mb-6">
            {editingId ? (
              <div className="flex items-center gap-2 mb-4">
                <h2 className="text-lg font-bold text-gray-900">
                  {t('admin.coupons.k051', { defaultValue: '쿠폰 수정 중' })}
                  <span className="ml-1.5 text-sm font-medium text-gray-500">#{editingId}</span>
                </h2>
                <button
                  onClick={() => { setShowForm(false); resetForm() }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-500 hover:text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md"
                >
                  <X className="w-3 h-3" />
                  취소
                </button>
              </div>
            ) : (
              <h2 className="text-lg font-bold text-gray-900 mb-4">{t('admin.coupons.k012', { defaultValue: '새 쿠폰 생성' })}</h2>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.coupons.k013', { defaultValue: '쿠폰 코드' })}</label>
                <div className="flex gap-2">
                  <input
                    value={form.code}
                    onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
                    placeholder="UR-XXXX-XXXX"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                  />
                  <button onClick={generateCode} className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm hover:bg-gray-200">
                    자동생성
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.coupons.k014', { defaultValue: '쿠폰 이름' })}</label>
                <input
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder={t('admin.coupons.k015', { defaultValue: "예: 신규가입 할인" })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.coupons.k016', { defaultValue: '할인 유형' })}</label>
                <Select
                  value={form.type}
                  onChange={e => setForm(f => ({ ...f, type: e.target.value as 'fixed' | 'percent' }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                >
                  <option value="fixed">{t('admin.coupons.k017', { defaultValue: '정액 (원)' })}</option>
                  <option value="percent">{t('admin.coupons.k018', { defaultValue: '정률 (%)' })}</option>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  할인값 {form.type === 'fixed' ? t('admin.coupons.k019', { defaultValue: '(원)' }) : '(%)'}
                </label>
                <input
                  type="number"
                  value={form.value || ''}
                  onChange={e => setForm(f => ({ ...f, value: Number(e.target.value) }))}
                  placeholder={form.type === 'fixed' ? '5000' : '10'}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.coupons.k020', { defaultValue: '최소 주문금액 (원)' })}</label>
                <input
                  type="number"
                  value={form.min_order_amount || ''}
                  onChange={e => setForm(f => ({ ...f, min_order_amount: Number(e.target.value) }))}
                  placeholder={t('admin.coupons.k021', { defaultValue: "0 (제한 없음)" })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.coupons.k022', { defaultValue: '최대 할인금액 (원)' })}</label>
                <input
                  type="number"
                  value={form.max_discount || ''}
                  onChange={e => setForm(f => ({ ...f, max_discount: Number(e.target.value) }))}
                  placeholder={t('admin.coupons.k021', { defaultValue: "0 (제한 없음)" })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.coupons.k023', { defaultValue: '발급 수량 (0 = 무제한)' })}</label>
                <input
                  type="number"
                  value={form.total_count || ''}
                  onChange={e => setForm(f => ({ ...f, total_count: Number(e.target.value) }))}
                  placeholder="100"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.coupons.k024', { defaultValue: '만료일' })}</label>
                <DateInput
                  type="datetime-local"
                  value={form.expires_at}
                  onChange={e => setForm(f => ({ ...f, expires_at: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
                />
              </div>
            </div>

            {/* 미리보기 */}
            <div className="mt-4 p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600">
                <strong>{form.name || t('admin.coupons.k025', { defaultValue: '쿠폰명' })}</strong> —
                {form.type === 'fixed' ? `${formatNumber(form.value)}원 할인` : `${form.value}% 할인`}
                {form.min_order_amount > 0 && ` (${formatNumber(form.min_order_amount)}원 이상)`}
                {form.max_discount > 0 && ` (최대 ${formatNumber(form.max_discount)}원)`}
              </p>
            </div>

            <div className="flex gap-2 mt-4">
              <button
                onClick={handleCreate}
                disabled={submitting}
                className="ur-btn ur-btn-md ur-btn-primary disabled:opacity-50"
              >
                {submitting
                  ? (editingId ? t('admin.coupons.k052', { defaultValue: '수정 중...' }) : t('admin.coupons.k026', { defaultValue: '생성 중...' }))
                  : (editingId ? t('admin.coupons.k053', { defaultValue: '수정' }) : t('admin.coupons.k027', { defaultValue: '생성' }))}
              </button>
              <button
                onClick={() => { setShowForm(false); resetForm() }}
                className="px-6 py-2.5 bg-gray-100 text-gray-700 rounded-lg font-medium hover:bg-gray-200"
              >
                취소
              </button>
            </div>
          </div>
        )}

        {/* 쿠폰 목록 */}
        {isError ? (
          <DashboardLoadError error={error} onRetry={() => refetch()} loginPath="/admin/login" label="쿠폰" />
        ) : loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-brand border-t-transparent rounded-full animate-spin" />
          </div>
        ) : coupons.length === 0 ? (
          <div className="text-center py-20">
            <Ticket className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500">{t('admin.coupons.k028', { defaultValue: '생성된 쿠폰이 없습니다' })}</p>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold text-gray-700">{t('admin.coupons.k029', { defaultValue: '코드' })}</th>
                    <th className="text-left px-4 py-3 font-semibold text-gray-700">{t('admin.coupons.k030', { defaultValue: '이름' })}</th>
                    <th className="text-left px-4 py-3 font-semibold text-gray-700">{t('admin.coupons.k031', { defaultValue: '할인' })}</th>
                    <th className="text-left px-4 py-3 font-semibold text-gray-700">{t('admin.coupons.k032', { defaultValue: '사용' })}</th>
                    <th className="text-left px-4 py-3 font-semibold text-gray-700">{t('admin.coupons.k033', { defaultValue: '만료' })}</th>
                    <th className="text-left px-4 py-3 font-semibold text-gray-700">{t('admin.coupons.k034', { defaultValue: '상태' })}</th>
                    <th className="text-right px-4 py-3 font-semibold text-gray-700">{t('admin.coupons.k035', { defaultValue: '관리' })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {coupons.map(c => {
                    const isExpired = c.expires_at && parseUTCDate(c.expires_at) < new Date()
                    const isSoldOut = c.total_count > 0 && c.used_count >= c.total_count
                    return (
                      <tr key={c.id} className={`${isExpired || isSoldOut ? 'opacity-50' : ''}`}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <code className="bg-gray-100 px-2 py-0.5 rounded text-xs font-mono">{c.code}</code>
                            <button onClick={() => copyCode(c.code)} className="text-gray-400 hover:text-gray-600">
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-900">{c.name}</td>
                        <td className="px-4 py-3">
                          <span className="text-gray-700 font-medium">
                            {c.type === 'fixed' ? `${formatNumber(c.value)}원` : `${c.value}%`}
                          </span>
                          {c.min_order_amount > 0 && (
                            <span className="text-gray-400 text-xs ml-1">({formatNumber(c.min_order_amount)}원↑)</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-gray-600">
                          {c.used_count}{c.total_count > 0 ? `/${c.total_count}` : ''}
                        </td>
                        <td className="px-4 py-3 text-gray-500 text-xs">
                          {c.expires_at ? formatKSTDate(c.expires_at) : t('admin.coupons.k036', { defaultValue: '무기한' })}
                        </td>
                        <td className="px-4 py-3">
                          {isExpired ? (
                            <span className="px-2 py-0.5 bg-gray-100 text-gray-500 text-xs rounded-full">{t('admin.coupons.k033', { defaultValue: '만료' })}</span>
                          ) : isSoldOut ? (
                            <span className="px-2 py-0.5 bg-tone-bad-bg text-tone-bad text-xs rounded-full">{t('admin.coupons.k037', { defaultValue: '소진' })}</span>
                          ) : (
                            <span className="px-2 py-0.5 bg-tone-ok-bg text-tone-ok text-xs rounded-full">{t('admin.coupons.k038', { defaultValue: '활성' })}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => startEdit(c)}
                              className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded"
                              title={t('admin.coupons.k054', { defaultValue: '수정' })}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => openSegmentModal(c.id)}
                              className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded"
                              title={t('admin.coupons.k039', { defaultValue: "세그먼트 발송" })}
                            >
                              <Send className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDelete(c.id)}
                              className="p-1.5 text-gray-400 hover:text-tone-bad hover:bg-gray-100 rounded"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 세그먼트 발송 모달 */}
      {segmentModalOpen && segmentCouponId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSegmentModalOpen(false)} />
          <div className="relative bg-white rounded-[var(--dash-radius,16px)] shadow-xl w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-gray-900">{t('admin.coupons.k040', { defaultValue: '쿠폰 타겟 발송' })}</h3>
              <button onClick={() => setSegmentModalOpen(false)} aria-label="닫기" className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-3">
              쿠폰 #{segmentCouponId}을(를) 선택한 세그먼트 유저에게 발송합니다.
            </p>
            <div className="space-y-3">
              <Select
                value={segment}
                onChange={e => setSegment(e.target.value as Segment)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm text-gray-900 focus:border-blue-400 focus:outline-none"
              >
                <option value="all">{t('admin.coupons.k041', { defaultValue: '전체 유저' })}</option>
                <option value="vip">{t('admin.coupons.k042', { defaultValue: 'VIP (골드+다이아)' })}</option>
                <option value="new">{t('admin.coupons.k043', { defaultValue: '신규 가입 (7일 이내)' })}</option>
                <option value="dormant">{t('admin.coupons.k044', { defaultValue: '휴면 유저 (30일 미접속)' })}</option>
                <option value="active">{t('admin.coupons.k045', { defaultValue: '활성 유저 (최근 7일 주문)' })}</option>
              </Select>
              <button
                onClick={sendCouponToSegment}
                disabled={sendingSegment}
                className="ur-btn ur-btn-md ur-btn-primary w-full disabled:opacity-50 transition-colors"
              >
                {sendingSegment ? t('admin.coupons.k046', { defaultValue: '발송 중...' }) : t('admin.coupons.k047', { defaultValue: '발송' })}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
