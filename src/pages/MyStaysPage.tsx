/**
 * 🛡️ 2026-05-18 (PR 6/6): 사용자 본인 숙소 예약 목록 + 취소 + 리뷰 작성.
 * 🎨 2026-07-02: 다크 전용 하드코딩 → 라이트 기본 + dark: variant (마이 위성 페이지 테마 규칙 정합).
 *   native prompt → promptDialog, refund_rate NaN 가드, isError 분기, 핑크 액센트 → B&W.
 */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from '@/hooks/useToast'
import { promptDialog } from '@/components/ui/confirm-dialog'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import { ListLoadError } from '@/components/ui/list-load-error'
import Udal from '@/components/mascot/Udal'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { formatNumber } from '@/utils/format'
import { safeDate } from '@/utils/safe-date'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { useMyStays, type MyBooking } from '@/hooks/queries/useMyStays'
import BrandLoader from '@/components/brand/BrandLoader'
import { cancelQuoteLine } from './my-stays/cancel-quote'
import StayArrival, { splitStays } from './my-stays/StayArrival'
import StayReviewSheet from './my-stays/StayReviewSheet'
import { stayDateText } from '@/shared/stay-day-prices'
import { stayYmd } from '@/shared/stays-early'
import StayVoucherContact, { stayVoucherExpired, StayBookingContact, stayBookingContactOpen } from './my-stays/StayVoucherContact'
const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: '결제 대기', color: 'bg-gray-100 text-gray-600 dark:bg-[#1D1F29] dark:text-gray-300' },
  confirmed: { label: '예약 확정', color: 'bg-tone-info-bg text-tone-info' },
  checked_in: { label: '체크인 완료', color: 'bg-tone-ok-bg text-tone-ok' },
  checked_out: { label: '이용 완료', color: 'bg-tone-info-bg text-tone-info' },
  cancelled: { label: '취소됨', color: 'bg-gray-100 text-gray-500 dark:bg-[#1D1F29] dark:text-gray-400' },
  expired: { label: '결제 안 함', color: 'bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-gray-400' }, // 🩸 결제 없이 시간이 지난 예약(cron/stay-pending-expire). 이름표가 없어 'expired' 가 그대로 보였다
  no_show: { label: '이용 처리(미방문)', color: 'bg-tone-bad-bg text-tone-bad' },
  refunded: { label: '환불됨', color: 'bg-tone-warn-bg text-tone-warn' },
  dispute: { label: '분쟁 중', color: 'bg-tone-warn-bg text-tone-warn' },
}

const MAIN = 'ur-btn ur-btn-lg ur-btn-block ur-btn-primary mt-4'

export default function MyStaysPage() {
  const navigate = useNavigate()
  // 🛡️ 2026-06-01 Tier2: 수동 페칭 → React Query (예약 목록 캐싱). cancel/review 후 refetch.
  // 🛡️ 2026-07-02: isError 분기 — 훅이 캐시 없는 실패를 throw 하게 바뀜(빈 예약 위장 방지).
  const { data: bookings = [], isLoading: loading, isError, refetch } = useMyStays()
  const { active, past } = splitStays(bookings)
  const [reviewModalFor, setReviewModalFor] = useState<MyBooking | null>(null)

  function token() {
    return localStorage.getItem('access_token') || localStorage.getItem('firebase_token') || ''
  }

  async function cancel(b: MyBooking) {
    // 🛡️ 2026-07-02: native prompt → 통일 디자인 promptDialog (사유는 선택 — 빈값 허용, 취소 시 null).
    // 💬 2026-12-21 누르는 순간의 금액 — 목록을 다시 받아 서버가 계산한 환불액을 보여 준다(페이지를 오래 열어 둬도 지금 기준).
    const fresh = (await refetch().catch(() => null))?.data?.find((x) => x.id === b.id) ?? b
    if (fresh.cancel_quote?.expired) { toast.error('유효기간이 지난 숙박권은 취소·환불할 수 없어요. 이용한 것으로 처리돼요.'); return }
    const quoteLine = cancelQuoteLine(fresh.cancel_quote)
    const reason = await promptDialog({
      title: '예약을 취소할까요?',
      message: [quoteLine, b.product_name].filter(Boolean).join('\n\n'),
      prompt: { multiline: true, placeholder: '취소하는 이유 (선택)' },
      confirmText: '예약 취소',
      cancelText: '돌아가기',
      danger: true,
    })
    if (reason === null) return
    try {
      const r = await api.patch(`/api/group-buy/stays/bookings/${b.id}/cancel`, { reason: reason || '' }, { headers: { Authorization: `Bearer ${token()}` } })
      if (r.data?.success) {
        const back = Number(r.data.data?.refund_amount) || 0
        toast.success(b.status !== 'pending' && back > 0 ? `예약을 취소했어요. ${formatNumber(back)}원을 돌려드려요` : '예약을 취소했어요')
        refetch()
      }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '취소하지 못했어요. 다시 눌러 주세요')
    }
  }

  return (
    <div className={`${SUB_PAGE_CLS} text-gray-900 dark:text-white pb-safe-nav`}>
      <SEO title="내 숙소 예약 - 유어딜" description="숙소 예약 내역" url="/my-stays" noindex />
      <SubPageHeader title="내 숙소 예약" backLabel="뒤로 가기" />

      <div className="ur-content-wide px-5 lg:px-8 py-4">
        {loading ? (
          /* 🚑 2026-07-10 로더 통일: 맨 텍스트 → BrandLoader */
          <BrandLoader />
        ) : isError ? (
          <ListLoadError title="예약 내역을 불러오지 못했어요" onRetry={() => refetch()} className="py-20" />
        ) : bookings.length === 0 ? (
          /* 🧹 2026-10-19: 다른 빈 화면과 같은 모양 — 유달이 + 들림 카드 + 브랜드 알약. 버튼 글자 안의 "→" 는 뺐다
             (화살표를 글자로 쓰면 아이콘 체계 밖이다). */
          <div className="rounded-2xl px-6 py-10 text-center">
            <Udal mood="empty" size={96} className="block mx-auto mb-5" />
            <p className="text-[16px] font-semibold text-gray-900 dark:text-white">예약 내역이 없어요</p>
            <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">숙소 이용권을 사면 여기서 예약을 확인할 수 있어요</p>
            <Link to="/stays" className="mt-5 inline-flex items-center h-11 px-6 rounded-full bg-brand text-white text-[15px] font-bold">
              숙소 둘러보기
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {[{ title: '다가오는 예약', list: active }, { title: '지난 예약', list: past }].filter((g) => g.list.length).map((g) => (<section key={g.title}>
            <h2 className="mb-2 text-[16px] font-semibold text-gray-900 dark:text-white">{g.title}</h2>
            <div className="divide-y divide-rule">
            {g.list.map((b) => {
              const st = STATUS_LABELS[b.status] || { label: b.status, color: 'bg-gray-100 text-gray-600 dark:bg-[#1D1F29] dark:text-gray-300' }
              const canCancel = ['confirmed', 'pending'].includes(b.status)
              const canReview = b.status === 'checked_out' && !Number(b.reviewed)
              return (
                <div key={b.id} className="py-5">
                  <div className="flex items-start gap-3">
                    <Link to={`/stays/${b.product_id}`} className="w-20 h-20 shrink-0 rounded-lg overflow-hidden bg-gray-100 dark:bg-[#1D1F29]">
                      {b.image_url ? <img src={cfImage(b.image_url, { width: 200, quality: 82, format: 'auto' }) || b.image_url} alt={b.product_name} className="w-full h-full object-cover" onError={(e) => cfImageOnError(e.currentTarget, b.image_url)} /> : null}
                    </Link>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <Link to={`/stays/${b.product_id}`} className="text-[15px] font-bold text-gray-900 dark:text-white line-clamp-1 hover:underline">{b.product_name}</Link>
                        <span className={`inline-flex px-2 py-1 text-[12px] font-medium rounded-full shrink-0 ${st.color}`}>{st.label}</span>
                      </div>
                      <p className="text-[13px] text-gray-500 dark:text-gray-400">{b.room_name}</p>
                      {b.sale_mode === 'voucher' ? <VoucherInfo booking={b} /> : (
                        <p className="mt-1 text-[13px] text-gray-900 dark:text-white">
                          {stayDateText(b.check_in_date)} ~ {stayDateText(b.check_out_date)}
                          <span className="ml-2 text-gray-500 dark:text-gray-400">{b.nights}박, {b.guest_count}명</span>
                        </p>
                      )}
                    </div>
                  </div>
                  {/* 👇 할 일은 하나 — 종전엔 24px 짜리 버튼들이 금액 옆에 몰려 있었다. */}
                  {b.status === 'pending' && Number(b.order_id) > 0 && (b.check_in_date || '9') >= stayYmd(0) && (
                    <Link to={`/checkout?order_id=${b.order_id}&stay=1`} className={MAIN}>결제하기</Link>
                  )}
                  {b.voucher_code && b.voucher_status === 'unused' && b.status === 'confirmed' ? (
                    <Link to="/my-vouchers" className={MAIN}>체크인 QR 보기</Link>
                  ) : b.check_in_code && b.status === 'confirmed' && b.sale_mode !== 'voucher' && (
                    <p className="mt-4 flex items-baseline justify-between text-[13px] text-gray-500 dark:text-gray-400">
                      체크인 코드 <span className="text-[20px] font-bold tabular-nums tracking-wider text-gray-900 dark:text-white">{b.check_in_code}</span>
                    </p>
                  )}
                  {canReview && <button type="button" onClick={() => setReviewModalFor(b)} className={MAIN}>리뷰 쓰기</button>}
                  {b.sale_mode === 'voucher'
                    ? b.status === 'confirmed' && !b.voucher_used_at && !stayVoucherExpired(b.voucher_expires_at) && <StayVoucherContact phone={b.store_phone} productName={b.product_name} code={b.check_in_code} kakao={b.store_kakao_chat} />
                    : <>{stayBookingContactOpen(b.status, b.check_out_date) && <StayBookingContact phone={b.store_phone} productName={b.product_name} checkIn={b.check_in_date} kakao={b.store_kakao_chat} />}</>}
                  <StayArrival b={b} />
                  <div className="mt-3 flex min-h-[44px] items-center justify-between">
                    <p className="text-[15px] font-bold text-gray-900 dark:text-white">{formatNumber(b.total_amount)}원</p>
                    {b.status === 'checked_out' && !!Number(b.reviewed) && <span className="text-[13px] text-gray-500 dark:text-gray-400">리뷰를 남겼어요</span>}
                    {canCancel && <button type="button" onClick={() => cancel(b)} className="min-h-[44px] pl-4 text-[13px] font-medium text-gray-500 dark:text-gray-400">예약 취소</button>}
                  </div>
                </div>
              )
            })}
            </div></section>))}
          </div>
        )}
      </div>

      {reviewModalFor && (
        <StayReviewSheet
          booking={reviewModalFor}
          token={token()}
          onClose={() => setReviewModalFor(null)}
          onSubmitted={() => { setReviewModalFor(null); refetch() }}
        />
      )}
    </div>
  )
}

// 🛡️ 2026-05-18: voucher 모드 예약의 만료일 + 사용 상태 표시.
function VoucherInfo({ booking }: { booking: MyBooking }) {
  if (booking.voucher_used_at) {
    return (
      <p className="text-[12px] text-emerald-600 dark:text-emerald-400 mt-1">
        사용 완료 · {safeDate(booking.voucher_used_at)?.toLocaleDateString('ko-KR')}
      </p>
    )
  }
  if (!booking.voucher_expires_at) {
    return <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">{booking.voucher_type === 'weekend' ? '주말권' : '평일권'} × {booking.nights}박</p>
  }
  const expiresAt = safeDate(booking.voucher_expires_at)
  if (!expiresAt) {
    return <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">{booking.voucher_type === 'weekend' ? '주말권' : '평일권'} × {booking.nights}박</p>
  }
  const daysLeft = Math.ceil((expiresAt.getTime() - Date.now()) / 86400000)
  const expired = daysLeft < 0
  const expiringSoon = !expired && daysLeft <= 30
  const colorClass = expired ? 'text-red-500 dark:text-red-400'
    : expiringSoon ? 'text-amber-600 dark:text-amber-400'
    : 'text-gray-600 dark:text-gray-300'

  return (
    <div className={`text-[12px] mt-1 ${colorClass}`}>
      {booking.voucher_type === 'weekend' ? '주말권' : '평일권'} × {booking.nights}박
      {' · '}
      {expired ? (
        <span className="font-bold">만료됨 ({expiresAt.toLocaleDateString('ko-KR')})</span>
      ) : expiringSoon ? (
        <span className="font-bold">{daysLeft}일 남음 — 매장 연락 권장</span>
      ) : (
        <span>유효기간: {expiresAt.toLocaleDateString('ko-KR')} ({daysLeft}일)</span>
      )}
    </div>
  )
}
