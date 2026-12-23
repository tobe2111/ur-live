/**
 * 🛡️ 2026-05-21: 셀러 — 받은 예약 관리 (뷰티/액티비티/건강/펫).
 *   URL: /seller/appointments
 *   완료 / 노쇼 처리 가능.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import SellerLayout from '@/components/SellerLayout'
import NextStep from '@/pages/owner-kit/NextStep'
import { EmbeddedFrame } from './seller-bookings/EmbeddedFrame'
import { DashboardPageHeader } from '@/components/dashboard'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { CalendarCheck, CheckCircle, XCircle, Phone } from 'lucide-react'

interface Appointment {
  id: number
  product_id: number
  product_name: string
  restaurant_name: string | null
  user_id: string
  user_name: string | null
  user_phone: string | null
  booking_date: string
  start_time: string
  end_time: string
  status: 'confirmed' | 'cancelled' | 'no_show' | 'completed'
  notes: string | null
  created_at: string
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  confirmed: { label: '예약 확정', cls: 'bg-tone-ok-bg text-tone-ok' },
  cancelled: { label: '취소', cls: 'bg-gray-100 text-gray-600' },
  no_show: { label: '노쇼', cls: 'bg-tone-bad-bg text-tone-bad' },
  completed: { label: '이용 완료', cls: 'bg-tone-info-bg text-tone-info' },
}

export default function SellerAppointmentsPage({ embedded = false }: { embedded?: boolean } = {}) {
  // 🗓️ 2026-11-04 (대표 "합쳐"): 사장님 예약 화면 하나(`SellerBookingsPage`)에 들어갈 때는 바깥 틀을 그 화면이 한 번만 그린다.
  const Frame = embedded ? EmbeddedFrame : SellerLayout
  const navigate = useNavigate()
  const [filter, setFilter] = useState<'all' | 'confirmed' | 'completed' | 'no_show' | 'cancelled'>('confirmed')
  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery (filter별 캐시).
  const { data: items = [], isLoading: loading, refetch } = useApiQuery<Appointment[]>(
    ['seller', 'appointments', filter], '/api/seller/appointments',
    { params: filter === 'all' ? {} : { status: filter }, select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const load = () => refetch()

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function markComplete(a: Appointment) {
    if (!(await confirmDialog(`${a.user_name || a.user_id} 님, 이용을 마쳤나요?`))) return
    try {
      const res = await api.patch(`/api/seller/appointments/${a.id}/complete`)
      if (res.data?.success) { toast.success('이용 완료로 바꿨어요'); load() }
      else toast.error(res.data?.error || '바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요')
    } catch { toast.error('바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요') }
  }

  async function markNoShow(a: Appointment) {
    if (!(await confirmDialog({ message: `${a.user_name || a.user_id} 님이 오지 않았나요? 노쇼로 바꾸면 되돌릴 수 없어요.`, danger: true }))) return
    try {
      const res = await api.patch(`/api/seller/appointments/${a.id}/no-show`)
      if (res.data?.success) { toast.success('노쇼로 바꿨어요'); load() }
      else toast.error(res.data?.error || '바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요')
    } catch { toast.error('바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요') }
  }

  return (
    <Frame title="예약 관리">
      <div className="mx-auto max-w-5xl space-y-6">
        <DashboardPageHeader
          icon={<CalendarCheck className="h-5 w-5" />}
          title="예약 관리"
          subtitle="고객이 잡은 예약을 확인하고 완료 / 노쇼 처리하세요."
        />

        {/* 필터 */}
        <div className="bg-white rounded-xl border border-gray-200 p-3 flex items-center gap-2 flex-wrap">
          {(['confirmed', 'completed', 'no_show', 'cancelled', 'all'] as const).map(s => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${filter === s ? 'bg-brand-tint text-brand-text' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
            >
              {s === 'confirmed' ? '확정' : s === 'completed' ? '완료' : s === 'no_show' ? '노쇼' : s === 'cancelled' ? '취소' : '전체'}
            </button>
          ))}
        </div>

        {/* 목록 */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loading ? (
            <p className="p-12 text-center text-sm text-gray-400">불러오는 중...</p>
          ) : items.length === 0 ? (
            filter === 'all' || filter === 'confirmed'
              ? <NextStep title={filter === 'all' ? '아직 예약이 없어요' : '다가오는 예약이 없어요'} desc="예약 받을 시간은 이용권마다 정해요. 이용권에서 [예약 시간]을 누르세요."
                  action={{ label: '내 이용권 보기', onClick: () => navigate('/seller/group-buy') }} />
              : <NextStep title="여기에는 예약이 없어요" action={{ label: '전체 예약 보기', onClick: () => setFilter('all') }} />
          ) : (
            <>
            {/* 📱 2026-09-27 폰: 표 대신 카드 한 장에 한 건.
                실측(366px 시트 폭): 5열 표는 잘리지는 않지만 폭의 **44%가 칸 패딩**(5열×px-4=160px)이라
                각 칸이 55~68px 로 눌리고 한 행이 91px 로 부풀었다. 열을 줄이거나 가로 스크롤을 붙이는
                대신 `SellerProductsPage` 가 이미 쓰는 방식(표=PC / 카드=폰)을 따른다. 데이터·동작 동일. */}
            <div className="lg:hidden divide-y divide-gray-100">
              {items.map(a => {
                const meta = STATUS_LABEL[a.status]
                return (
                  <div key={a.id} className="p-3.5">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-gray-900 truncate">{a.product_name}</p>
                        <p className="font-mono text-xs text-gray-600 mt-1">{a.booking_date} {a.start_time}~{a.end_time}</p>
                      </div>
                      <span className={`shrink-0 inline-block px-2 py-0.5 rounded-full text-[10px] font-medium ${meta.cls}`}>{meta.label}</span>
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-xs text-gray-700">
                      <span className="truncate">{a.user_name || a.user_id}</span>
                      {a.user_phone && (
                        <a href={`tel:${a.user_phone}`} className="flex items-center gap-1 shrink-0">
                          <Phone className="w-3 h-3" aria-hidden="true" /> {a.user_phone}
                        </a>
                      )}
                    </div>
                    {a.status === 'confirmed' && (
                      <div className="mt-3 flex items-center gap-2">
                        <button onClick={() => markComplete(a)} className="ur-btn ur-btn-sm ur-btn-primary flex-1 gap-1">
                          <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" /> 완료
                        </button>
                        <button onClick={() => markNoShow(a)} className="ur-btn ur-btn-sm ur-btn-danger flex-1 gap-1">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> 노쇼
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <table className="hidden lg:table w-full text-sm">
              <thead className="bg-gray-50">
                <tr className="text-xs text-gray-500">
                  <th className="px-4 py-3 text-left font-medium">일시</th>
                  <th className="px-4 py-3 text-left font-medium">상품</th>
                  <th className="px-4 py-3 text-left font-medium">고객</th>
                  <th className="px-4 py-3 text-center font-medium">상태</th>
                  <th className="px-4 py-3 text-center font-medium">처리</th>
                </tr>
              </thead>
              <tbody>
                {items.map(a => {
                  const meta = STATUS_LABEL[a.status]
                  return (
                    <tr key={a.id} className="border-t border-gray-100 text-xs">
                      <td className="px-4 py-3 font-mono text-gray-700">
                        {a.booking_date}<br />
                        <span className="text-gray-500">{a.start_time}~{a.end_time}</span>
                      </td>
                      <td className="px-4 py-3 text-gray-900">{a.product_name}</td>
                      <td className="px-4 py-3 text-gray-700">
                        {a.user_name || a.user_id}
                        {a.user_phone && (
                          <a href={`tel:${a.user_phone}`} className="flex items-center gap-1 text-gray-700 mt-0.5">
                            <Phone className="w-3 h-3" /> {a.user_phone}
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-medium ${meta.cls}`}>{meta.label}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {a.status === 'confirmed' && (
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => markComplete(a)} className="ur-btn ur-btn-sm ur-btn-primary rounded text-[10px] flex items-center gap-1">
                              <CheckCircle className="w-3 h-3" /> 완료
                            </button>
                            <button onClick={() => markNoShow(a)} className="ur-btn ur-btn-sm ur-btn-danger gap-1">
                              <XCircle className="w-3 h-3" /> 노쇼
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </>
          )}
        </div>
      </div>
    </Frame>
  )
}
