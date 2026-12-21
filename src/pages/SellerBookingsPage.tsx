/**
 * 🗓️ 사장님 예약 화면 하나 — 시간 예약(식당·뷰티 등) + 숙소 예약 (2026-11-04)
 *
 * 대표 *"사장님 예약 관리 화면 … 합칠지"* → *"응 다 해줘 합쳐"*.
 * 종전엔 주문 탭 옆에 [예약]·[숙소 예약] 두 칸이 따로 있었다(`/seller/appointments` · `/seller/stays/bookings`).
 * 사장님에겐 둘 다 "손님이 잡은 예약" 이라 한 화면에서 위 구분 두 개로 고른다. 옛 주소는 이리로 보낸다(링크·알림 무회귀).
 *
 * ## 왜 목록 하나로 섞지 않나
 * 두 예약은 처리 동작이 다르다 — 시간 예약은 [이용 완료 · 노쇼], 숙소는 [체크인 · 체크아웃 · 노쇼] + 기간 지표. 한 줄에
 * 섞으면 줄마다 버튼이 달라 읽기 어렵다. 그래서 **한 화면 · 구분 두 개**이고, 각 구분 안은 종전 화면 그대로(동작 무변경).
 * 정한 구분은 주소(`?tab=stay`)에 남아 새로 고침·뒤로 가기에도 그대로다.
 *
 * ## 2026-12-21 — 매장이 쓰는 종류만 그린다
 * 펜션은 숙소 예약뿐인데 [시간 · 숙소 · 전화] 셋이 늘 떴고, 첫 칸이 늘 빈 '시간 예약' 이었다. 이제 `GET /api/seller/booking-kinds`
 * (설정이 있거나 지난 예약이 있는 종류)만 그리고, 처음 칸은 그중 첫째다. 종류가 하나면 탭 줄이 없다.
 */
import { lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import SellerLayout from '@/components/SellerLayout'
import BrandLoader from '@/components/brand/BrandLoader'
import { useApiQuery } from '@/hooks/queries/useApiQuery'

const SellerAppointmentsPage = lazy(() => import('./SellerAppointmentsPage'))
const SellerStaysBookingsPage = lazy(() => import('./SellerStaysBookingsPage'))
const CallBookingsPanel = lazy(() => import('./seller-bookings/CallBookingsPanel')) // 📞 2026-11-23 전화 예약 손님

export type BookingsTab = 'time' | 'stay' | 'call'
export const BOOKING_TABS: readonly { key: BookingsTab; label: string }[] = [
  { key: 'time', label: '시간 예약' },
  { key: 'stay', label: '숙소 예약' },
  { key: 'call', label: '전화 예약' },
]

type BookingKinds = Partial<Record<BookingsTab, boolean | null>>

/**
 * 🗓️ 2026-12-21 그릴 탭 — 매장이 쓰는 종류만(대표 *"예약 탭도 정리"*). 순수 함수(시험용).
 *   - 서버가 `false` 라고 한 종류만 뺀다. `null`(모름)·조회 실패는 보인다 — 숨겨서 예약을 못 보는 쪽이 더 나쁘다.
 *   - 링크로 연 탭(`?tab=`)은 언제나 보인다(알림톡이 빈 화면으로 가지 않게).
 *   - 하나도 안 남으면 시간 예약 하나(빈 화면) — 탭 줄은 둘 이상일 때만 그린다.
 */
export function visibleBookingTabs(kinds: BookingKinds | null | undefined, requested: BookingsTab | null): BookingsTab[] {
  const keep = BOOKING_TABS.map((t) => t.key).filter((k) => !kinds || kinds[k] !== false || k === requested)
  return keep.length > 0 ? keep : ['time']
}

function readTab(q: string | null): BookingsTab | null {
  return q === 'stay' || q === 'call' || q === 'time' ? q : null
}

export default function SellerBookingsPage() {
  const [params, setParams] = useSearchParams()
  const requested = readTab(params.get('tab'))
  const kindsQ = useApiQuery<BookingKinds | null>(['seller', 'booking-kinds'], '/api/seller/booking-kinds', {
    select: (r: any) => (r?.success ? (r.data as BookingKinds) : null),
  })
  // 링크로 탭을 정해 왔으면 기다리지 않는다. 아니면 종류를 알 때까지 기다린다 — 탭이 셋 떴다 줄면 아래가 당겨진다.
  const waiting = !requested && kindsQ.isLoading
  const tabs = visibleBookingTabs(kindsQ.isError ? null : kindsQ.data, requested)
  const tab: BookingsTab = requested ?? tabs[0]
  return (
    <SellerLayout title="예약 관리">
      {waiting ? <BrandLoader /> : (
        <>
          {tabs.length > 1 && (
            <div className="mx-auto max-w-5xl mb-4 flex gap-2" role="tablist" aria-label="예약 종류">
              {BOOKING_TABS.filter((t) => tabs.includes(t.key)).map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
                  onClick={() => setParams(t.key === tabs[0] ? {} : { tab: t.key }, { replace: true })}
                  className={`px-4 py-2 rounded-full text-[13px] font-medium ${tab === t.key ? 'bg-brand text-white' : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'}`}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <Suspense fallback={<BrandLoader />}>
            {tab === 'stay' ? <SellerStaysBookingsPage embedded /> : tab === 'call' ? <CallBookingsPanel /> : <SellerAppointmentsPage embedded />}
          </Suspense>
        </>
      )}
    </SellerLayout>
  )
}
