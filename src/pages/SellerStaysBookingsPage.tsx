/**
 * 🛡️ 2026-05-18: 셀러 숙소 예약 관리 + KPI 대시보드 (PR 4/6).
 *
 * - 상단: 예약 · 매출 · 방이 찬 비율 한 줄 (2026-12-21 — 영어 지표 카드 4칸에서 줄임)
 * - 예약 목록 (필터: 상태/기간) + 체크인/체크아웃/노쇼 처리
 */
import { useEffect, useState } from 'react'
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog'
import { useNavigate } from 'react-router-dom'
import { toast } from '@/hooks/useToast'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import SellerLayout from '@/components/SellerLayout'
import { EmbeddedFrame } from './seller-bookings/EmbeddedFrame'
import { DashboardPageHeader, DashboardLoading } from '@/components/dashboard'
import { Building2, Calendar, AlertTriangle, CheckCircle, XCircle, LogIn, LogOut as LogOutIcon, Phone } from 'lucide-react'
import { formatNumber } from '@/utils/format'
import { Select } from '@/components/ui/select'

interface KPI {
  period_days: number
  total_rooms: number
  available_room_nights: number
  bookings: number
  room_nights: number
  revenue: number
  occupancy_rate: number
  adr: number
  revpar: number
  no_show_count: number
  cancelled_count: number
  refunded_count: number
  dispute_count: number
  avg_rating: number | null
  review_count: number
}

interface Booking {
  id: number
  product_id: number
  product_name: string
  room_id: number
  room_name: string
  check_in_date: string
  check_out_date: string
  nights: number
  guest_count: number
  guest_name: string
  guest_phone: string
  guest_email: string | null
  special_request: string | null
  total_amount: number
  status: string
  check_in_code: string | null
  created_at: string
  checked_in_at: string | null
  checked_out_at: string | null
  // 🛡️ 2026-05-18: voucher 모드 필드.
  sale_mode?: 'date' | 'voucher'
  voucher_type?: 'weekday' | 'weekend' | null
  voucher_expires_at?: string | null
  voucher_used_at?: string | null
}

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: '결제 대기', color: 'bg-gray-100 text-gray-700' },
  confirmed: { label: '결제 완료', color: 'bg-tone-info-bg text-tone-info' },
  checked_in: { label: '체크인 완료', color: 'bg-tone-ok-bg text-tone-ok' },
  checked_out: { label: '체크아웃 완료', color: 'bg-tone-info-bg text-tone-info' },
  cancelled: { label: '취소됨', color: 'bg-gray-100 text-gray-500' },
  no_show: { label: '노쇼', color: 'bg-tone-bad-bg text-tone-bad' },
  refunded: { label: '환불됨', color: 'bg-tone-warn-bg text-tone-warn' },
  dispute: { label: '분쟁 중', color: 'bg-tone-warn-bg text-tone-warn' },
}

export default function SellerStaysBookingsPage({ embedded = false }: { embedded?: boolean } = {}) {
  // 🗓️ 2026-11-04 (대표 "합쳐"): 사장님 예약 화면 하나(`SellerBookingsPage`)에 들어갈 때는 바깥 틀을 그 화면이 한 번만 그린다.
  const Frame = embedded ? EmbeddedFrame : SellerLayout
  const navigate = useNavigate()
  const [statusFilter, setStatusFilter] = useState('')
  const [days, setDays] = useState(30)
  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery (days/status별 캐시).
  const kpiQ = useApiQuery<KPI | null>(
    ['seller', 'stays-kpi', days], '/api/seller/stays-kpi',
    { params: { days }, select: (r: any) => (r?.success ? r.data as KPI : null) },
  )
  const kpi = kpiQ.data ?? null
  const loadKpi = () => kpiQ.refetch()
  const { data: bookings = [], isLoading: loading, refetch } = useApiQuery<Booking[]>(
    ['seller', 'stays-bookings', statusFilter], '/api/seller/stays-bookings',
    { params: statusFilter ? { status: statusFilter } : {}, select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const loadBookings = () => refetch()

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 🛡️ 2026-05-18: voucher 사용 처리 — 매장에서 게스트가 voucher 코드 제시 시 호출.
  async function useVoucher(b: Booking) {
    const checkIn = (await promptDialog({ message: `실제 체크인 날짜 (YYYY-MM-DD)\n게스트: ${b.guest_name}\nvoucher: ${b.check_in_code}`, prompt: {} }))
    if (!checkIn || !/^\d{4}-\d{2}-\d{2}$/.test(checkIn)) { toast.error('YYYY-MM-DD 형식 필요'); return }
    const checkOut = (await promptDialog({ message: `실제 체크아웃 날짜 (YYYY-MM-DD, ${b.nights}박 기준 ${addDays(checkIn, b.nights)})`, prompt: { defaultValue: addDays(checkIn, b.nights) } }))
    if (!checkOut || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) { toast.error('YYYY-MM-DD 형식 필요'); return }
    if (!(await confirmDialog(`voucher 사용 처리\n· ${checkIn} → ${checkOut}\n게스트와 협의 완료 후 진행`))) return
    try {
      const token = localStorage.getItem('seller_token')
      const r = await api.patch(`/api/seller/stays/bookings/${b.id}/use-voucher`,
        { check_in_date: checkIn, check_out_date: checkOut },
        { headers: { Authorization: `Bearer ${token}` } })
      if (r.data?.success) { toast.success('voucher 사용 처리됨'); loadBookings(); loadKpi() }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '처리 실패')
    }
  }

  async function transition(bookingId: number, action: 'check-in' | 'check-out' | 'no-show') {
    const labels = { 'check-in': '체크인', 'check-out': '체크아웃', 'no-show': '노쇼' } as const
    if (!(await confirmDialog(`이 예약을 ${labels[action]} 처리하시겠습니까?`))) return
    try {
      const token = localStorage.getItem('seller_token')
      const r = await api.patch(`/api/seller/stays/bookings/${bookingId}/${action}`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (r.data?.success) { toast.success(`${labels[action]} 처리됨`); loadBookings(); loadKpi() }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '처리 실패')
    }
  }

  // 🏡 2026-12-21 사장님 취소(매장 사정) — 손님에게 **전액 환불**. 체크인 전(확정·대기)만.
  async function cancelBooking(b: Booking) {
    const reason = (await promptDialog({ message: `이 예약을 취소하고 손님에게 전액(₩${formatNumber(b.total_amount)}) 환불할까요?\n게스트: ${b.guest_name}\n취소 사유를 적어 주세요 (손님에게 안내돼요)`, prompt: {} }))
    if (!reason || reason.trim().length < 2) { if (reason !== null && reason !== undefined) toast.error('취소 사유를 두 글자 이상 적어 주세요'); return }
    try {
      const token = localStorage.getItem('seller_token')
      const r = await api.patch(`/api/seller/stays/bookings/${b.id}/cancel`, { reason: reason.trim() }, { headers: { Authorization: `Bearer ${token}` } })
      if (r.data?.success) {
        toast.success(r.data?.data?.refund_done ? '취소하고 전액 환불했어요' : '취소했어요 · 환불은 운영팀이 확인해 처리해요')
        loadBookings(); loadKpi()
      }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '취소 실패')
    }
  }

  return (
    <Frame title="숙소 예약 관리">
      <div className="mx-auto max-w-5xl space-y-6">
        <DashboardPageHeader
          title="숙소 예약 관리"
          icon={<Building2 className="h-5 w-5" />}
          actions={
            <Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="text-xs px-2 py-1.5 border border-gray-200 rounded-lg">
              <option value={7}>최근 7일</option>
              <option value={30}>최근 30일</option>
              <option value={90}>최근 90일</option>
            </Select>
          }
        />

        {/* 📊 2026-12-21 — 영어 지표 카드 4칸(OCC·ADR·RevPAR·매출)을 **쉬운 말 한 줄**로 줄였다.
            펜션 사장님에게 필요한 건 "몇 건 · 얼마 · 방이 얼마나 찼나" 셋이다(대표 *"쓸데없는 건 없애고"*).
            숫자가 아닌 값(응답 누락)은 그 칸을 그리지 않는다 — 'undefined%' 를 보이지 않는다(미리보기 실측). */}
        {kpi && Number.isFinite(kpi.bookings) && (
          <div className="flex items-baseline gap-x-5 gap-y-1 flex-wrap rounded-xl bg-white border border-rule px-4 py-3" data-testid="stay-kpi-summary">
            <span className="text-[13px] text-gray-500">예약 <b className="text-[16px] font-bold text-gray-900 tabular-nums">{formatNumber(kpi.bookings)}</b>건</span>
            {Number.isFinite(kpi.revenue) && (
              <span className="text-[13px] text-gray-500">매출 <b className="text-[16px] font-bold text-gray-900 tabular-nums">{formatNumber(kpi.revenue)}</b>원</span>
            )}
            {Number.isFinite(kpi.occupancy_rate) && (
              <span className="text-[13px] text-gray-500">방이 찬 비율 <b className="text-[16px] font-bold text-gray-900 tabular-nums">{kpi.occupancy_rate}</b>%</span>
            )}
          </div>
        )}

        {kpi && (kpi.no_show_count > 0 || kpi.dispute_count > 0) && (
          <div className="bg-white border border-rule rounded-xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-tone-warn shrink-0 mt-0.5" />
            <div className="flex-1 text-xs">
              <p className="font-bold text-tone-warn">주의 — 운영 이슈</p>
              <div className="flex gap-4 mt-1 text-tone-warn">
                {kpi.no_show_count > 0 && <span>노쇼 {kpi.no_show_count}건</span>}
                {kpi.dispute_count > 0 && <span>분쟁 {kpi.dispute_count}건</span>}
                {kpi.cancelled_count > 0 && <span>취소 {kpi.cancelled_count}건</span>}
                {kpi.refunded_count > 0 && <span>환불 {kpi.refunded_count}건</span>}
              </div>
            </div>
          </div>
        )}

        {/* Filter */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            { v: '', l: '전체' },
            { v: 'confirmed', l: '결제 완료' },
            { v: 'checked_in', l: '체크인 완료' },
            { v: 'checked_out', l: '체크아웃 완료' },
            { v: 'cancelled', l: '취소' },
            { v: 'no_show', l: '노쇼' },
            { v: 'dispute', l: '분쟁' },
          ].map((s) => (
            <button
              key={s.v}
              onClick={() => setStatusFilter(s.v)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                statusFilter === s.v ? 'bg-brand-tint text-brand-text' : 'bg-white text-gray-700 border border-gray-200'
              }`}
            >{s.l}</button>
          ))}
        </div>

        {/* Bookings table */}
        {loading ? (
          <DashboardLoading />
        ) : bookings.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <Calendar className="w-10 h-10 text-gray-200 mx-auto mb-3" />
            <p className="text-sm text-gray-500">예약이 없습니다</p>
          </div>
        ) : (
          <div className="rounded-[var(--dash-radius,16px)] border border-rule bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px]">
                <thead>
                  <tr className="bg-gray-50 text-xs font-medium text-gray-500">
                    {['숙소', '객실', '체크인-체크아웃', '게스트', '인원', '금액', '상태', '액션'].map((h) => (
                      <th key={h} className="px-3 py-3 text-left">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {bookings.map((b) => {
                    const status = STATUS_LABELS[b.status] || { label: b.status, color: 'bg-gray-100' }
                    return (
                      <tr key={b.id} className="hover:bg-gray-50 text-xs">
                        <td className="px-3 py-3 font-medium text-gray-900 max-w-[140px] truncate">{b.product_name}</td>
                        <td className="px-3 py-3 text-gray-700">{b.room_name}</td>
                        <td className="px-3 py-3 text-gray-700">
                          {/* 먼저 판매 숙박권은 날짜가 없다(빈 값) — 사용 처리할 때 사장님이 날짜를 적는다 */}
                          {b.check_in_date ? `${b.check_in_date} ~ ${b.check_out_date}` : '날짜 미정 · 숙박권'}
                          <span className="text-gray-400 ml-1">({b.nights}박)</span>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-gray-900">{b.guest_name}</p>
                          <p className="text-[10px] text-gray-500 flex items-center gap-1 mt-0.5">
                            <Phone className="w-2.5 h-2.5" />{b.guest_phone}
                          </p>
                          {b.check_in_code && (
                            <p className="text-[10px] text-gray-700 font-mono mt-0.5">{b.check_in_code}</p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-gray-700 text-center">{b.guest_count}명</td>
                        <td className="px-3 py-3 font-bold text-gray-900">₩{formatNumber(b.total_amount)}</td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex px-2 py-0.5 text-[10px] font-semibold rounded-full ${status.color}`}>
                            {status.label}
                          </span>
                          {b.special_request && (
                            <p className="text-[10px] text-tone-warn mt-1 max-w-[200px] truncate" title={b.special_request}>
                              {b.special_request}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex gap-1 flex-wrap">
                            {/* 🛡️ 2026-05-18: voucher 모드 — 사용 처리 별도 버튼 (확정 상태에서만). */}
                            {b.sale_mode === 'voucher' && b.status === 'confirmed' && !b.voucher_used_at && (
                              <button onClick={() => useVoucher(b)} className="ur-btn ur-btn-sm ur-btn-primary" title="voucher 사용 처리 (날짜 협의 후)">
                                사용 처리
                              </button>
                            )}
                            {b.sale_mode === 'voucher' && b.voucher_used_at && (
                              <span className="text-[10px] text-gray-700 font-semibold">사용 완료</span>
                            )}
                            {/* date 모드 또는 voucher 사용 전 — 일반 체크인/체크아웃/노쇼 */}
                            {b.sale_mode !== 'voucher' && b.status === 'confirmed' && (
                              <>
                                <button onClick={() => transition(b.id, 'check-in')} className="p-1.5 rounded text-tone-ok hover:bg-gray-100" title="체크인">
                                  <LogIn className="w-4 h-4" />
                                </button>
                                <button onClick={() => transition(b.id, 'no-show')} className="p-1.5 rounded text-tone-bad hover:bg-gray-100" title="노쇼">
                                  <XCircle className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {b.sale_mode !== 'voucher' && b.status === 'checked_in' && (
                              <button onClick={() => transition(b.id, 'check-out')} className="p-1.5 rounded text-gray-700 hover:bg-gray-100" title="체크아웃">
                                <LogOutIcon className="w-4 h-4" />
                              </button>
                            )}
                            {b.sale_mode !== 'voucher' && b.status === 'checked_out' && (
                              <span className="text-[10px] text-gray-700 font-semibold">완료</span>
                            )}
                            {(b.status === 'confirmed' || b.status === 'pending') && !b.voucher_used_at && (
                              <button onClick={() => cancelBooking(b)} data-stay-seller-cancel className="px-2 py-1 rounded text-[11px] text-tone-bad hover:bg-gray-100" title="매장 사정으로 취소 (손님 전액 환불)">
                                취소
                              </button>
                            )}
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

        {/* 평점 카드 */}
        {kpi?.avg_rating && (
          <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3">
            <CheckCircle className="w-5 h-5 text-tone-ok" />
            <div className="flex-1">
              <p className="text-xs font-bold text-gray-900">평균 평점</p>
              <p className="text-[11px] text-gray-500">{kpi.review_count}개 리뷰</p>
            </div>
            <p className="text-xl font-extrabold text-tone-warn">{kpi.avg_rating.toFixed(1)}<span className="text-xs">/5.0</span></p>
          </div>
        )}
      </div>
    </Frame>
  )
}


function addDays(yyyymmdd: string, n: number): string {
  const d = new Date(yyyymmdd)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}
