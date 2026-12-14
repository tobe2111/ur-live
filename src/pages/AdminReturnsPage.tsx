/**
 * 🛡️ 2026-05-25: 어드민 반품 검수 페이지 (/admin/returns).
 *
 * 모든 반품 목록 + status 필터 + 검수 / 환불 액션.
 * tracker.delivery 기반 회수 송장 추적 모달 통합.
 */

import { useEffect, useState } from 'react'
import { Fragment } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import AdminLayout from '@/components/AdminLayout'
import { DashboardPageHeader, DashboardLoadError } from '@/components/dashboard'
import TrackingModal from '@/components/shipping/TrackingModal'
import { toast } from '@/hooks/useToast'
import { formatKST } from '@/utils/date'
import { formatNumber } from '@/utils/format'
import { ChevronDown, ChevronUp, Loader2, RefreshCw, RotateCw } from 'lucide-react'
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog'
import RefundAmountEditor from '@/components/admin/RefundAmountEditor'
import { requestTypeName } from '@/shared/return-request'

interface ReturnRecord {
  id: number
  order_id: number | null
  order_number: string | null
  status: string
  reason: string
  detail_reason: string | null
  return_shipping_company: string | null
  return_tracking_number: string | null
  inspection_result: string | null
  refund_amount: number | null
  requested_at: string
  approved_at: string | null
  shipped_at: string | null
  received_at: string | null
  inspected_at: string | null
  refunded_at: string | null
  user_name: string | null
  user_email: string | null
  user_phone: string | null
  seller_name: string | null
  order_total: number | null
  order_status: string | null
  request_type?: 'return' | 'exchange' | 'cancel' | null
  exchange_option?: string | null
  exchange_courier?: string | null
  exchange_tracking?: string | null
  exchanged_at?: string | null
}

const STATUS_OPTIONS: Array<{ key: string; label: string; color: string }> = [
  { key: '', label: '전체', color: 'bg-gray-100 text-gray-700' },
  { key: 'requested', label: '요청', color: 'bg-tone-info-bg text-tone-info' },
  { key: 'approved', label: '승인', color: 'bg-tone-info-bg text-tone-info' },
  { key: 'shipped', label: '회수 발송', color: 'bg-tone-info-bg text-tone-info' },
  { key: 'received', label: '수령', color: 'bg-tone-info-bg text-tone-info' },
  { key: 'inspected', label: '검수 완료', color: 'bg-tone-ok-bg text-tone-ok' },
  { key: 'refunded', label: '환불 완료', color: 'bg-tone-ok-bg text-tone-ok' },
  { key: 'rejected', label: '반려', color: 'bg-tone-bad-bg text-tone-bad' },
]

export default function AdminReturnsPage() {
  const { t } = useTranslation()
  const [statusFilter, setStatusFilter] = useState<string>('requested')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [trackingTarget, setTrackingTarget] = useState<{ carrier: string; number: string } | null>(null)
  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery (status별 캐시, returns+counts).
  const { data: rdata, isLoading: loading, isError, error, refetch } = useApiQuery<{ returns: ReturnRecord[]; counts: Record<string, number> }>(
    ['admin', 'returns', statusFilter], '/api/returns/admin',
    { params: statusFilter ? { status: statusFilter } : {}, select: (r: any) => (r?.success ? { returns: r.data || [], counts: r.counts || {} } : { returns: [], counts: {} }) },
  )
  const returns = rdata?.returns ?? []
  const counts = rdata?.counts ?? {}
  const loadReturns = () => refetch()
  const h = { headers: { Authorization: `Bearer ${localStorage.getItem('admin_token')}` } }

  async function handleApprove(id: number) {
    if (!(await confirmDialog('이 반품을 승인하시겠습니까? (사용자가 회수 송장 등록 가능 상태로 전환)'))) return
    try {
      await api.put(`/api/returns/${id}/approve`, {}, h)
      toast.success('승인되었습니다')
      loadReturns()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '승인 실패')
    }
  }

  // 📦 2026-12-14 준비중 취소 요청 승인 = 전액 환불(refundOrderFully) · 교환 상품 발송(돈 없음)
  async function handleApproveCancel(id: number) {
    if (!(await confirmDialog({ message: '취소를 승인하고 전액 환불할까요? (아직 발송 전인 주문만 됩니다)', danger: true }))) return
    try {
      await api.put(`/api/returns/${id}/approve-cancel`, {}, h)
      toast.success('취소 승인 · 환불 완료')
      loadReturns()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '취소 승인 실패')
    }
  }
  async function handleExchangeShip(id: number) {
    const courier = await promptDialog({ message: '교환 상품 택배사:', prompt: {} })
    if (!courier) return
    const tracking = await promptDialog({ message: '교환 상품 송장번호:', prompt: {} })
    if (!tracking) return
    try {
      await api.put(`/api/returns/${id}/exchange-ship`, { shipping_company: courier, tracking_number: tracking }, h)
      toast.success('교환 상품 발송을 등록했어요')
      loadReturns()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '교환 발송 등록 실패')
    }
  }

  async function handleReject(id: number) {
    const reason = (await promptDialog({ message: '반려 사유를 입력하세요:', prompt: {} }))
    if (!reason) return
    try {
      await api.put(`/api/returns/${id}/reject`, { reason }, h)
      toast.success('반려되었습니다')
      loadReturns()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '반려 실패')
    }
  }

  async function handleInspect(id: number, result: 'approved' | 'rejected') {
    const notes = (await promptDialog({ message: `검수 ${result === 'approved' ? '승인' : '반려'} — 메모 (선택):`, prompt: {} }))
    if (notes === null) return
    try {
      await api.put(`/api/returns/${id}/inspect`, { inspection_result: result, inspection_notes: notes }, h)
      toast.success('검수 처리되었습니다')
      loadReturns()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '검수 실패')
    }
  }

  async function handleRefund(id: number) {
    if (!(await confirmDialog({ message: '환불 처리하시겠습니까? (취소 불가)', danger: true }))) return
    try {
      const res = await api.put(`/api/returns/${id}/refund`, {}, h)
      // 🧾 2026-07-05 (운영 감사 Q12): 무엇이 역전됐는지 한 화면 확인 — 서버가 담아준 요약 표시.
      const reversal = (res.data?.data?.reversal || []) as Array<{ step: string; count?: number; amount?: number }>
      if (reversal.length > 0) {
        const lines = reversal.map(r =>
          `· ${r.step}${r.count != null ? ` ${r.count}건` : ''}${r.amount != null ? ` ₩${Number(r.amount).toLocaleString('ko-KR')}` : ''}`
        ).join('\n')
        toast.success(`환불 완료 — 역전 처리:\n${lines}`, { duration: 8000 })
      } else {
        toast.success(res.data?.message || '환불 처리되었습니다')
      }
      loadReturns()
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '환불 실패')
    }
  }

  function getStatusBadge(status: string) {
    const opt = STATUS_OPTIONS.find(o => o.key === status)
    return opt ? opt : { label: status, color: 'bg-gray-100 text-gray-700' }
  }

  return (
    <AdminLayout title="반품 검수">
      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
        <DashboardPageHeader
          title="반품 검수"
          subtitle={`총 ${formatNumber(Object.values(counts).reduce((a, b) => a + b, 0))}건 · 처리 대기 ${formatNumber((counts.requested || 0) + (counts.received || 0))}건`}
          icon={<RotateCw className="h-5 w-5" />}
          actions={
            <button onClick={loadReturns} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200">
              <RefreshCw className="w-3.5 h-3.5" /> 새로고침
            </button>
          }
        />

        {/* status 필터 탭 */}
        <div className="bg-white rounded-xl border border-gray-200 p-3 flex flex-wrap gap-2">
          {STATUS_OPTIONS.map(opt => (
            <button
              key={opt.key}
              onClick={() => setStatusFilter(opt.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                statusFilter === opt.key
                  ? 'bg-brand text-white'
                  : 'bg-gray-50 text-gray-700 hover:bg-gray-100'
              }`}
            >
              {opt.label}
              {opt.key && counts[opt.key] > 0 && (
                <span className="ml-1 opacity-80">({counts[opt.key]})</span>
              )}
            </button>
          ))}
        </div>

        {/* 목록 */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {isError ? (
          <DashboardLoadError error={error} onRetry={() => refetch()} loginPath="/admin/login" label="반품" />
        ) : loading ? (
            <div className="py-20 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : returns.length === 0 ? (
            <p className="py-20 text-center text-gray-500">해당 상태의 반품이 없습니다</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr className="text-left text-gray-700">
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">상태</th>
                  <th className="px-4 py-3 font-semibold">주문</th>
                  <th className="px-4 py-3 font-semibold">사용자</th>
                  <th className="px-4 py-3 font-semibold">셀러</th>
                  <th className="px-4 py-3 font-semibold">사유</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">요청일</th>
                  <th className="px-4 py-3 font-semibold text-center">액션</th>
                </tr>
              </thead>
              <tbody>
                {returns.map(r => {
                  const badge = getStatusBadge(r.status)
                  const isExpanded = expandedId === r.id
                  return (
                    <Fragment key={r.id}>
                      <tr className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="px-4 py-3 text-gray-700 font-mono">#{r.id}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${badge.color}`}>{badge.label}</span>
                          <div className="text-[10px] text-gray-500 mt-1">{requestTypeName(r.request_type)}{r.exchanged_at ? ' · 발송함' : ''}</div>
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {r.order_number || `#${r.order_id}`}
                          {r.order_total && <div className="text-[10px] text-gray-400">{formatNumber(r.order_total)}원</div>}
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {r.user_name || '-'}
                          {r.user_email && <div className="text-[10px] text-gray-400">{r.user_email}</div>}
                        </td>
                        <td className="px-4 py-3 text-gray-700">{r.seller_name || '-'}</td>
                        <td className="px-4 py-3 text-gray-700 max-w-[200px]">
                          <div className="truncate">{r.reason}</div>
                          {r.detail_reason && <div className="text-[10px] text-gray-500 truncate">{r.detail_reason}</div>}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatKST(r.requested_at)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => setExpandedId(isExpanded ? null : r.id)}
                              className="px-2 py-1 text-xs text-tone-info bg-tone-info-bg rounded hover:bg-gray-100"
                            >
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="border border-rule bg-white">
                          <td colSpan={8} className="px-4 py-4">
                            <div className="space-y-3">
                              {/* 회수 송장 */}
                              {r.return_tracking_number && (
                                <div className="bg-white rounded-lg p-3 border border-gray-200">
                                  <p className="text-xs font-bold text-gray-700 mb-1">회수 송장</p>
                                  <div className="flex items-center justify-between">
                                    <span className="text-sm font-mono">{r.return_shipping_company} · {r.return_tracking_number}</span>
                                    <button
                                      onClick={() => setTrackingTarget({ carrier: r.return_shipping_company!, number: r.return_tracking_number! })}
                                      className="text-xs text-brand-text font-bold"
                                    >
                                      추적 →
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* 검수 / 환불 결과 */}
                              {r.inspection_result && (
                                <div className="bg-white rounded-lg p-3 border border-gray-200 text-xs">
                                  <strong>검수 결과:</strong> {r.inspection_result === 'approved' ? '승인' : '반려'}
                                </div>
                              )}
                              {/* 🔴 2026-08-01 fix: `refund_amount` 는 **반품 신청 시점**에 주문 총액으로 채워진다.
                                  status 를 안 보고 그리면 신청하자마자 "환불 완료" 가 떠서, 아직 돈이 안 나갔는데
                                  나간 것처럼 보였다. 실제로 나간 뒤(`refunded`)에만 그린다. */}
                              {r.status === 'refunded' && r.refund_amount != null && (
                                <div className="bg-white rounded-lg p-3 border border-rule text-xs text-tone-ok">
                                  환불 완료: {formatNumber(r.refund_amount)}원
                                </div>
                              )}

                              {/* 액션 버튼들 */}
                              <div className="flex flex-wrap gap-2">
                                {r.exchange_option && <p className="w-full text-xs text-gray-700">받을 옵션: {r.exchange_option}</p>}
                                {r.exchange_tracking && <p className="w-full text-xs text-gray-700">교환 상품 송장: {r.exchange_courier} · {r.exchange_tracking}</p>}
                                {r.status === 'requested' && r.request_type === 'cancel' && (
                                  <>
                                    <button onClick={() => handleApproveCancel(r.id)} className="ur-btn ur-btn-sm ur-btn-primary rounded">
                                      취소 승인(환불)
                                    </button>
                                    <button onClick={() => handleReject(r.id)} className="ur-btn ur-btn-sm ur-btn-danger rounded">
                                      반려
                                    </button>
                                  </>
                                )}
                                {r.status === 'requested' && r.request_type !== 'cancel' && (
                                  <>
                                    <button onClick={() => handleApprove(r.id)} className="ur-btn ur-btn-sm ur-btn-primary rounded">
                                      승인
                                    </button>
                                    <button onClick={() => handleReject(r.id)} className="ur-btn ur-btn-sm ur-btn-danger rounded">
                                      반려
                                    </button>
                                  </>
                                )}
                                {/* 🏁 2026-06-12: 'received' 전이 endpoint 부재로 영구 공집합이던 탭 — shipped 에도 검수 노출 (서버 inspect 허용 확인) */}
                                {(r.status === 'received' || r.status === 'shipped') && (
                                  <>
                                    <button onClick={() => handleInspect(r.id, 'approved')} className="ur-btn ur-btn-sm ur-btn-primary rounded">
                                      검수 통과
                                    </button>
                                    <button onClick={() => handleInspect(r.id, 'rejected')} className="ur-btn ur-btn-sm ur-btn-danger rounded">
                                      검수 반려
                                    </button>
                                  </>
                                )}
                                {r.status === 'inspected' && r.request_type === 'exchange' && !r.exchanged_at && (
                                  <button onClick={() => handleExchangeShip(r.id)} className="ur-btn ur-btn-sm ur-btn-primary rounded">
                                    교환 상품 발송
                                  </button>
                                )}
                                {r.status === 'inspected' && r.inspection_result === 'approved' && (r.request_type || 'return') === 'return' && (
                                  <>
                                    {/* 💸 ④-c: 금액을 정하는 것과 돈을 내보내는 것은 다른 결정이라 버튼이 따로다.
                                        게이트(`partial_refund_enabled`)가 꺼져 있으면 저장이 403 으로 거부된다. */}
                                    <RefundAmountEditor
                                      returnId={r.id}
                                      current={r.refund_amount}
                                      onSaved={loadReturns}
                                      config={h}
                                    />
                                    <button onClick={() => handleRefund(r.id)} className="ur-btn ur-btn-sm ur-btn-primary rounded">
                                      환불 처리
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {trackingTarget && (
          <TrackingModal
            carrier={trackingTarget.carrier}
            trackingNumber={trackingTarget.number}
            title="반품 회수 추적"
            onClose={() => setTrackingTarget(null)}
          />
        )}
      </div>
    </AdminLayout>
  )
}

