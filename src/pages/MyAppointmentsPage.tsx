/**
 * 🛡️ 2026-05-21: 유저 — 내 예약 (뷰티/액티비티/건강/펫 시간 슬롯 기반).
 *   URL: /my-appointments
 *   숙소 예약은 별도 /my-stays 페이지.
 * 🛡️ 2026-06-12 (전수조사 4차 B-5): 예약 생성 플로우 추가 — 결제한 booking_required 상품의
 *   예약 가능 목록(/api/appointments/bookable) → 날짜별 슬롯(/api/products/:id/available-slots)
 *   → POST /api/appointments/book. ?from_payment=<orderId|order_number> 진입 시 해당 주문 자동 선택.
 */
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import Udal from '@/components/mascot/Udal'
import BrandLoader from '@/components/brand/BrandLoader'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { ListLoadError } from '@/components/ui/list-load-error'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { promptDialog } from '@/components/ui/confirm-dialog'
import SEO from '@/components/SEO'
import { useMyAppointments } from '@/hooks/queries/useMyData'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber } from '@/utils/format'
import { stayDateText } from '@/shared/stay-day-prices'
import { REFUND_POLICY } from '@/shared/constants/policy'
import BookingSheet from './my-appointments/BookingSheet'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-03 15차 ④ — 방금 취소한 예약은 상태 표시가 위아래로 뒤집히며 '취소'로 바뀌고, 카드가 한 번 흐려졌다 돌아온다(어느 줄이 바뀌었는지 보이게).
injectMotionCss('ur-m-appt', `@keyframes ur-ap-flip { 0% { opacity: 0; transform: translateY(-60%) scaleY(.4); } 100% { opacity: 1; transform: none; } }@keyframes ur-ap-dim { 40% { opacity: .45; } 100% { opacity: 1; } }.ur-ap-flip { animation: ur-ap-flip .4s cubic-bezier(.3,1.3,.5,1); }.ur-ap-dim { animation: ur-ap-dim .6s ease; }@media (prefers-reduced-motion: reduce){.ur-ap-flip,.ur-ap-dim{animation:none!important}}`)

interface Appointment {
  id: number
  product_id: number
  product_name: string
  image_url: string | null
  restaurant_name: string | null
  restaurant_address: string | null
  restaurant_phone: string | null
  booking_date: string
  start_time: string
  end_time: string
  status: 'confirmed' | 'cancelled' | 'no_show' | 'completed'
  notes: string | null
  created_at: string
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  confirmed: { label: '예약 확정', cls: 'bg-tone-ok-bg text-tone-ok' },
  cancelled: { label: '취소', cls: 'bg-gray-100 dark:bg-[#1D1F29] text-gray-600 dark:text-gray-300' },
  no_show: { label: '노쇼', cls: 'bg-tone-bad-bg text-tone-bad' },
  completed: { label: '이용 완료', cls: 'bg-tone-info-bg text-tone-info' },
}
// 🛡️ 2026-07-02: 정의 밖 status 방어 — meta undefined 렌더 크래시 방지.
const STATUS_LABEL_FALLBACK = { label: '처리 중', cls: 'bg-gray-100 dark:bg-[#1D1F29] text-gray-600 dark:text-gray-300' } as const

// 🛡️ 2026-06-12 (B-5): 예약 가능(결제 완료 + booking_required + 미예약) 구매 항목.
interface BookableItem {
  order_id: number
  order_number: string | null
  order_date: string | null
  product_id: number
  product_name: string
  image_url: string | null
  restaurant_name: string | null
  booking_duration_min: number | null
}

const ACT = 'min-h-[44px] px-4 inline-flex items-center rounded-full bg-gray-100 dark:bg-white/[0.06] text-gray-900 dark:text-white text-[13px] font-medium'

function Photo({ url, name }: { url: string | null; name: string }) {
  return (
    <div className="w-16 h-16 shrink-0 overflow-hidden rounded-xl bg-gray-100 dark:bg-[#1D1F29]">
      {url && <img src={cfImage(url, { width: 200, quality: 82, format: 'auto' }) || url} alt={name} className="w-full h-full object-cover" loading="lazy" onError={(e) => cfImageOnError(e.currentTarget, url)} />}
    </div>
  )
}

/** 시작 12시간 전부터는 서버가 취소를 받지 않는다 — 눌러야 실패하는 버튼을 안 그린다(전화 버튼은 남는다). */
export const canCancel = (a: Pick<Appointment, 'booking_date' | 'start_time'>, now = Date.now()) => {
  const at = Date.parse(`${a.booking_date}T${a.start_time}:00+09:00`)
  return !Number.isFinite(at) || at - now >= REFUND_POLICY.APPOINTMENT_CANCEL_DEADLINE_HOURS * 3600_000
}

export default function MyAppointmentsPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  // 🛡️ 2026-06-01 Tier2: 수동 페칭 → 기존 useMyAppointments 재사용(/api/appointments/my 동일).
  // 🛡️ 2026-07-02: isError 분기 — 훅이 캐시 없는 실패를 throw 하게 바뀜(빈 예약 위장 방지).
  const { data: appts = [], isLoading: loading, isError, refetch } = useMyAppointments()
  const items = appts as unknown as Appointment[]

  // 🛡️ 2026-06-12 (B-5): 예약 생성 플로우 — bookable 목록 + 생성 모달.
  const [bookable, setBookable] = useState<BookableItem[]>([])
  const [bookableReady, setBookableReady] = useState(false) // 받기 전에 '예약이 없어요' 를 먼저 보여 주지 않는다
  const [bookingTarget, setBookingTarget] = useState<BookableItem | null>(null)
  const [autoSelected, setAutoSelected] = useState(false)

  async function loadBookable(): Promise<BookableItem[]> {
    try {
      const res = await api.get('/api/appointments/bookable')
      const list: BookableItem[] = res.data?.success ? (res.data.data || []) : []
      setBookable(list)
      return list
    } catch { return [] } finally { setBookableReady(true) }
  }

  useEffect(() => {
    loadBookable().then((list) => {
      // ?from_payment=<orderId|order_number> — 결제 직후 진입 시 해당 주문 자동 선택.
      const fp = searchParams.get('from_payment')
      if (!fp || autoSelected) return
      const match = list.find((b) => String(b.order_id) === fp || b.order_number === fp)
      if (match) {
        setBookingTarget(match)
        setAutoSelected(true)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 🎬 15차 ④ — 이 화면에서 방금 취소한 예약(그 카드만 움직인다). */
  const [justCancelled, setJustCancelled] = useState<Set<Appointment['id']>>(() => new Set())
  async function cancel(a: Appointment) {
    // 🛡️ 2026-07-02: native window.prompt → 통일 디자인 promptDialog (confirm-dialog 인프라).
    const reason = await promptDialog({
      title: '예약을 취소할까요?',
      message: `${stayDateText(a.booking_date)} ${a.start_time}\n${a.product_name}`,
      prompt: { multiline: true, placeholder: '취소하는 이유 (선택)' },
      confirmText: '예약 취소',
      cancelText: '돌아가기',
      danger: true,
    })
    if (reason === null) return
    try {
      const res = await api.patch(`/api/appointments/${a.id}/cancel`, { cancel_reason: reason })
      if (res.data?.success) {
        const f = res.data.data?.refund as { status?: string; amount?: number } | undefined
        toast.success(f?.status === 'refunded' && f.amount ? `예약을 취소했어요. ${formatNumber(f.amount)}원을 돌려드려요`
          : f?.status === 'kept' ? '예약을 취소했어요. 환불되는 이용권은 아니에요' : '예약을 취소했어요')
        setJustCancelled((s) => new Set(s).add(a.id)); refetch(); loadBookable()
      } else toast.error(res.data?.error || '취소하지 못했어요. 다시 눌러 주세요')
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '취소하지 못했어요. 다시 눌러 주세요')
    }
  }

  return (
    <div className={SUB_PAGE_CLS}>
      <SEO title="내 예약 - 유어딜" description="뷰티/액티비티 예약 관리" url="/my-appointments" noindex />
      <SubPageHeader title="내 예약" />

      <main className="ur-content-narrow px-5 lg:px-8 pb-20 pt-4">
        {/* 🛡️ 2026-06-12 (B-5): 예약 가능한 구매 — 예약 생성 입구 (기존엔 백엔드만 있고 UI 0). */}
        {bookable.length > 0 && (
          <section className="mb-5">
            <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">{t('myAppointments.bookableTitle', { defaultValue: '아직 날짜를 안 잡았어요' })}</h2>
            <div className="divide-y divide-rule">
              {bookable.map((b) => (
                <div key={`${b.order_id}-${b.product_id}`} className="flex items-center gap-3 py-3">
                  <Photo url={b.image_url} name={b.product_name} />
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-medium text-gray-900 dark:text-white line-clamp-1">{b.product_name}</p>
                    {b.restaurant_name && <p className="text-[13px] text-gray-500 dark:text-gray-400">{b.restaurant_name}</p>}
                  </div>
                  <button type="button" onClick={() => setBookingTarget(b)} className="shrink-0 min-h-[44px] rounded-xl bg-brand px-4 text-[15px] font-medium text-white">
                    {t('myAppointments.bookCta', { defaultValue: '날짜 잡기' })}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {loading || !bookableReady ? (
          <BrandLoader />
        ) : isError ? (
          <ListLoadError title="예약을 불러오지 못했어요" onRetry={() => refetch()} className="py-20" />
        ) : items.length === 0 ? bookable.length === 0 && (
          <div className="rounded-2xl px-5 py-12 text-center">
            <Udal mood="empty" size={96} className="block mx-auto mb-5" />
            <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">예약이 없어요</h2>
            <Link to="/my-vouchers" className="mt-5 inline-flex h-11 items-center rounded-full bg-brand px-5 text-[15px] font-medium text-white active:opacity-90">내 이용권 보기</Link>
          </div>
        ) : (
          <div className="divide-y divide-rule">
            {items.map(a => {
              const meta = STATUS_LABEL[a.status] ?? STATUS_LABEL_FALLBACK
              const flipped = justCancelled.has(a.id) && a.status === 'cancelled'
              return (
                <div key={a.id} className={`py-5${flipped ? ' ur-ap-dim' : ''}`}>
                  <div className="flex items-start gap-3">
                    <Photo url={a.image_url} name={a.product_name} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[16px] font-semibold text-gray-900 dark:text-white">{stayDateText(a.booking_date)} {a.start_time}</p>
                        <span key={a.status} className={`shrink-0 inline-block px-2 py-1 rounded-full text-[12px] font-medium ${meta.cls}${flipped ? ' ur-ap-flip' : ''}`}>{meta.label}</span>
                      </div>
                      <p className="mt-1 text-[15px] text-gray-900 dark:text-white line-clamp-1">{a.product_name}</p>
                      {(a.restaurant_name || a.restaurant_address) && (
                        <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">{[a.restaurant_name, a.restaurant_address].filter(Boolean).join(', ')}</p>
                      )}
                    </div>
                  </div>
                  {a.status === 'confirmed' && (
                    <div className="mt-3 flex gap-2">
                      {a.restaurant_phone && <a href={`tel:${a.restaurant_phone.replace(/[^0-9+]/g, '')}`} className={ACT}>전화하기</a>}
                      {a.restaurant_address && <a href={`https://map.kakao.com/link/search/${encodeURIComponent(a.restaurant_address)}`} target="_blank" rel="noopener noreferrer" className={ACT}>길 찾기</a>}
                      {canCancel(a) && <button type="button" onClick={() => cancel(a)} className="ml-auto min-h-[44px] pl-4 text-[13px] font-medium text-gray-500 dark:text-gray-400">예약 취소</button>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </main>

      {bookingTarget && (
        <BookingSheet
          item={bookingTarget}
          onClose={() => setBookingTarget(null)}
          onBooked={() => {
            setBookingTarget(null)
            refetch()
            loadBookable()
          }}
        />
      )}
    </div>
  )
}
