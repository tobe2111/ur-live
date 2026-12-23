/**
 * 💬 숙소 결제 전 환불 안내 (2026-12-23 대표 "모두 고쳐서 배포까지").
 * 플레이가비는 이용 5일 전부터 환불이 안 되는데, 폰의 예약 창과 결제 화면은 그 말을 하지 않았다.
 * 비율은 **취소할 때와 같은 함수**(`stayCancelQuote`)로 센다 — 안내와 실제 환불이 갈리지 않게.
 */
import { stayCancelQuote } from '@/shared/stay-cancel-quote'
import { stayCancelPolicyLabel } from '@/shared/stay-cancel-policy'

export default function StayRefundNotice({ policy, checkIn, saleMode = 'date' }: { policy?: string | null; checkIn?: string | null; saleMode?: string | null }) {
  if (saleMode === 'voucher' || !checkIn) return null
  const { rate } = stayCancelQuote({ sale_mode: 'date', total_amount: 0, check_in_date: checkIn }, policy)
  return (
    <div data-stay-refund-notice>
      <p className={`text-[13px] font-medium ${rate > 0 ? 'text-gray-900 dark:text-white' : 'text-tone-bad'}`}>
        {rate >= 1 ? '오늘 취소하면 전액 환불돼요' : rate > 0 ? `오늘 취소해도 ${Math.round(rate * 100)}%만 환불돼요` : '지금 예약하면 취소해도 환불되지 않아요'}
      </p>
      <p className="mt-1 text-[12px] leading-[1.5] text-gray-500 dark:text-gray-400">{stayCancelPolicyLabel(policy)}</p>
    </div>
  )
}
