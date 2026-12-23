/**
 * 🛡️ 2026-05-18 (PR 6/6): 사용자 본인 숙소 예약 목록 + 취소 + 리뷰 작성.
 * 🎨 2026-07-02: 다크 전용 하드코딩 → 라이트 기본 + dark: variant (마이 위성 페이지 테마 규칙 정합).
 *   native prompt → promptDialog, refund_rate NaN 가드, isError 분기, 핑크 액센트 → B&W.
 */
import { useState } from 'react'
import { StarIcon } from '@/components/icons/urdeal-icons'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from '@/hooks/useToast'
import { promptDialog } from '@/components/ui/confirm-dialog'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import { ListLoadError } from '@/components/ui/list-load-error'
import { Calendar, X as XIcon } from 'lucide-react'
import Udal from '@/components/mascot/Udal'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { formatNumber } from '@/utils/format'
import { safeDate } from '@/utils/safe-date'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { useMyStays, type MyBooking } from '@/hooks/queries/useMyStays'
import BrandLoader from '@/components/brand/BrandLoader'
import { cancelQuoteLine } from './my-stays/cancel-quote'
import StayArrival, { splitStays } from './my-stays/StayArrival'
import { stayDateText } from '@/shared/stay-day-prices'
import { stayYmd } from '@/shared/stays-early'
import StayVoucherContact, { stayVoucherExpired, StayBookingContact, stayBookingContactOpen } from './my-stays/StayVoucherContact'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-02 10차 ⑧ — 별을 고르면 그 별까지 하나씩 통통 튀며 채워진다(별 안쪽만 다시 그려 버튼 포커스는 그대로).
injectMotionCss('ur-m-starpick', `@keyframes ur-star-pick { 0% { transform: scale(.6); } 60% { transform: scale(1.25); } 100% { transform: none; } }.ur-star-pick { display: inline-block; animation: ur-star-pick .32s cubic-bezier(.3,1.4,.5,1) backwards; animation-delay: calc(var(--sn, 0) * 60ms); }@media (prefers-reduced-motion: reduce){.ur-star-pick{animation:none!important}}`)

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
      title: '예약 취소',
      message: [quoteLine, '취소 사유를 입력해주세요. (선택)'].filter(Boolean).join('\n\n'),
      prompt: { multiline: true, placeholder: '예: 일정 변경' },
      confirmText: '예약 취소',
      danger: true,
    })
    if (reason === null) return
    try {
      const r = await api.patch(`/api/group-buy/stays/bookings/${b.id}/cancel`, { reason: reason || '' }, { headers: { Authorization: `Bearer ${token()}` } })
      if (r.data?.success) {
        const { refund_amount, refund_rate } = r.data.data ?? {}
        // 🛡️ 2026-07-02: refund_rate 서버 누락 시 NaN% 노출 방지 — 유효할 때만 비율 표시.
        const ratePart = Number.isFinite(refund_rate) ? ` ${(refund_rate * 100).toFixed(0)}%` : ''
        toast.success(`취소됨 — 환불${ratePart} (₩${formatNumber(refund_amount)})`)
        refetch()
      }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '취소 실패')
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
                      <p className="text-[12px] text-gray-500 dark:text-gray-400">
                        {b.room_name}
                        {b.sale_mode === 'voucher' && (
                          <span className="ml-2 px-2 py-1 text-[12px] bg-gray-100 text-gray-700 dark:bg-white/15 dark:text-white rounded font-medium">숙소 이용권</span>
                        )}
                      </p>
                      {b.sale_mode === 'voucher' ? (
                        <>
                          <VoucherInfo booking={b} />
                          {b.status === 'confirmed' && !b.voucher_used_at && !stayVoucherExpired(b.voucher_expires_at) && <StayVoucherContact phone={b.store_phone} productName={b.product_name} code={b.check_in_code} kakao={b.store_kakao_chat} />}
                        </>
                      ) : (<>
                        <div className="flex items-center gap-1 text-[12px] text-gray-700 dark:text-gray-300 mt-1">
                          <Calendar className="w-3 h-3" />
                          <span>{stayDateText(b.check_in_date)} ~ {stayDateText(b.check_out_date)}</span>
                          <span className="text-gray-400 dark:text-gray-500">({b.nights}박 · {b.guest_count}명)</span>
                        </div>
                        {stayBookingContactOpen(b.status, b.check_out_date) && <StayBookingContact phone={b.store_phone} productName={b.product_name} checkIn={b.check_in_date} kakao={b.store_kakao_chat} />}
                      </>)}
                      {b.voucher_code && b.voucher_status === 'unused' && b.status === 'confirmed' ? (
                        <Link to="/my-vouchers" className="mt-2 inline-flex items-center gap-1 h-9 px-3 rounded-full bg-brand text-white text-[13px] font-medium">
                          체크인 QR 보기 ›
                        </Link>
                      ) : b.check_in_code && b.status === 'confirmed' && b.sale_mode !== 'voucher' && (
                        <div className="mt-2 inline-flex items-center gap-2 px-2 py-1 bg-blue-50 dark:bg-blue-500/20 rounded">
                          <span className="text-[12px] text-blue-700 dark:text-blue-300">체크인 코드</span>
                          <span className="text-[12px] tabular-nums font-medium text-blue-800 dark:text-blue-200">{b.check_in_code}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100 dark:border-[#2C2F35]">
                        <p className="text-[15px] font-bold text-gray-900 dark:text-white">{formatNumber(b.total_amount)}원</p>
                        <div className="flex gap-1 items-center">
                          {b.status === 'pending' && Number(b.order_id) > 0 && (b.check_in_date || '9') >= stayYmd(0) && (
                            <Link to={`/checkout?order_id=${b.order_id}&stay=1`} className="px-3 py-1 bg-brand text-white text-[12px] font-medium rounded">결제하기</Link>
                          )}
                          {b.status === 'checked_out' && !!Number(b.reviewed) && <span className="text-[12px] text-gray-500 dark:text-gray-400">리뷰를 남겼어요</span>}
                          {canCancel && (
                            <button onClick={() => cancel(b)} className="px-2 py-1 bg-gray-100 dark:bg-white/[0.06] text-gray-600 dark:text-gray-300 text-[12px] font-medium rounded hover:bg-gray-200 dark:hover:bg-white/[0.1]">
                              <XIcon className="w-3 h-3 inline mr-1" />취소
                            </button>
                          )}
                          {canReview && (
                            <button onClick={() => setReviewModalFor(b)} className="px-2 py-1 bg-brand text-white text-[12px] font-medium rounded active:opacity-80">
                              <StarIcon className="w-3 h-3 inline mr-1" />리뷰 작성
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  <StayArrival b={b} />
                </div>
              )
            })}
            </div></section>))}
          </div>
        )}
      </div>

      {reviewModalFor && (
        <ReviewModal
          booking={reviewModalFor}
          token={token()}
          onClose={() => setReviewModalFor(null)}
          onSubmitted={() => { setReviewModalFor(null); refetch() }}
        />
      )}
    </div>
  )
}

function ReviewModal({ booking, token, onClose, onSubmitted }: {
  booking: MyBooking; token: string; onClose: () => void; onSubmitted: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [ratings, setRatings] = useState({
    overall: 0, cleanliness: 0, location: 0, service: 0, facility: 0, value: 0, // 처음부터 별 다섯을 채워 두지 않는다. 손님이 고른 점수만 보낸다
  })
  const [title, setTitle] = useState('')
  const [comment, setComment] = useState('')

  async function submit() {
    if (!ratings.overall) { toast.error('전체 평점을 골라 주세요'); return }
    if (comment.trim().length < 10) { toast.error('코멘트는 10자 이상 입력해주세요'); return }
    setSubmitting(true)
    try {
      const r = await api.post(`/api/group-buy/stays/bookings/${booking.id}/review`, {
        rating_overall: ratings.overall,
        rating_cleanliness: ratings.cleanliness,
        rating_location: ratings.location,
        rating_service: ratings.service,
        rating_facility: ratings.facility,
        rating_value: ratings.value,
        title: title.trim(),
        comment: comment.trim(),
      }, { headers: { Authorization: `Bearer ${token}` } })
      if (r.data?.success) { toast.success('리뷰가 등록되었습니다'); onSubmitted() }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '등록 실패')
    } finally { setSubmitting(false) }
  }

  function StarRow({ label, val, onChange }: { label: string; val: number; onChange: (n: number) => void }) {
    return (
      <div className="flex items-center justify-between py-1">
        <span className="text-[12px] text-gray-600 dark:text-gray-300">{label}</span>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => onChange(n)} type="button" aria-label={`${label.replace(' *', '')} ${n}점`} className="p-1">
              <span key={n <= val ? `on${val}` : 'off'} className={n <= val ? 'ur-star-pick' : 'inline-block'} style={{ '--sn': n - 1 } as React.CSSProperties}>
                <StarIcon filled={n <= val} className={`w-4 h-4 ${n <= val ? 'text-amber-400 fill-amber-400' : 'text-gray-300 dark:text-gray-600'}`} />
              </span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-[10600] flex items-end sm:items-center justify-center ur-veil p-2 sm:p-4" onClick={onClose}>
      <div className="ur-glass w-full sm:max-w-md ur-pop-card max-h-[90dvh] overflow-y-auto ur-dialog-in" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white dark:bg-[#11141C] px-5 py-4 border-b border-gray-100 dark:border-[#2C2F35]">
          <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">리뷰 작성</h3>
          <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">{booking.product_name}</p>
        </div>
        <div className="p-5 space-y-3">
          <div className="bg-gray-50 dark:bg-white/[0.04] rounded-lg p-3 space-y-1">
            <StarRow label="전체 평점 *" val={ratings.overall} onChange={(n) => setRatings({ ...ratings, overall: n })} />
            <p className="pt-2 text-[12px] text-gray-500 dark:text-gray-400">아래는 고르지 않아도 돼요</p>
            <StarRow label="청결도" val={ratings.cleanliness} onChange={(n) => setRatings({ ...ratings, cleanliness: n })} />
            <StarRow label="위치" val={ratings.location} onChange={(n) => setRatings({ ...ratings, location: n })} />
            <StarRow label="서비스" val={ratings.service} onChange={(n) => setRatings({ ...ratings, service: n })} />
            <StarRow label="시설" val={ratings.facility} onChange={(n) => setRatings({ ...ratings, facility: n })} />
            <StarRow label="가성비" val={ratings.value} onChange={(n) => setRatings({ ...ratings, value: n })} />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1">제목 (선택)</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="예) 깨끗하고 조용한 펜션" className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-[15px] text-gray-900 dark:text-white" />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1">코멘트 *</label>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={5} maxLength={5000} placeholder="이용 경험을 자세히 알려주세요 (10자 이상)" className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-[15px] text-gray-900 dark:text-white resize-none" />
            <p className="text-[12px] text-gray-400 dark:text-gray-500 mt-1">{comment.length}/5000</p>
          </div>
          <div className="flex gap-2 pt-2">
            <button onClick={onClose} disabled={submitting} className="flex-1 py-3 bg-gray-100 dark:bg-white/[0.06] text-gray-700 dark:text-gray-200 text-[15px] font-medium rounded-lg disabled:opacity-50">취소</button>
            <button onClick={submit} disabled={submitting} className="flex-1 py-3 bg-brand text-white text-[15px] font-bold rounded-lg active:opacity-80 disabled:opacity-50">
              {submitting ? '등록 중...' : '리뷰 등록'}
            </button>
          </div>
        </div>
      </div>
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
