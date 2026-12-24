/**
 * 주문 취소 창 — 상태(이유·보내는 중)는 MyOrdersPage 가 갖는다.
 *
 * ✂️ 2026-12-24: '부분 취소' 를 뺐다. 배송 상품은 서버가 금액 취소를 받지 않고(`order-self-refund.ts`),
 *   이용권 장수 취소는 스위치가 꺼져 있어(`voucher_partial_refund_enabled`) **고르면 언제나 실패**했다.
 *   이용권은 한 장씩 '내 이용권' 에서 취소된다. 같은 말을 두 번 하던 안내 상자 둘도 한 줄로 줄였다.
 *   이유는 고르지 않아도 된다(서버도 필수가 아니다).
 */
import { Link } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import { formatNumber } from '@/utils/format'
import SheetShell, { ChipPick } from './SheetShell'

export interface CancelTarget {
  orderId: number | string
  name: string
  /** 돌려받을 돈. 아직 결제 전이면 0. */
  amount: number
  isProduct: boolean
  /** 이용권이 두 장 이상인가 — 한 장만 취소하는 길을 알려 준다. */
  manyVouchers: boolean
}

export default function CancelOrderModal({ target, reason, onReasonChange, processing, onClose, onConfirm }: {
  target: CancelTarget
  reason: string
  onReasonChange: (v: string) => void
  processing: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useTranslation()
  // 값(첫 칸)은 사장님 화면·알림에 그대로 남는 한국어다.
  const reasons = [
    ['단순 변심', t('orderSheet.reasonMind', { defaultValue: '마음이 바뀌었어요' })],
    ['주문 실수', t('orderSheet.reasonMistake', { defaultValue: '잘못 샀어요' })],
    ...(target.isProduct ? [['배송 지연', t('orderSheet.reasonDelay', { defaultValue: '배송이 늦어요' })]] : []),
    ['기타', t('orderSheet.reasonEtc', { defaultValue: '다른 이유' })],
  ] as [string, string][]
  return (
    <SheetShell
      title={t('orderSheet.cancelTitle', { defaultValue: '주문을 취소할까요?' })}
      sub={target.name}
      onClose={onClose}
      locked={processing}
      action={
        <button type="button" onClick={onConfirm} disabled={processing}
          className="ur-btn ur-btn-lg ur-btn-block bg-red-500 text-white disabled:opacity-60">
          {processing
            ? t('common.processing', { defaultValue: '처리중...' })
            : target.amount > 0
              ? t('orderSheet.cancelRefund', { defaultValue: '취소하고 환불받기' })
              : t('orderSheet.cancelOnly', { defaultValue: '주문 취소하기' })}
        </button>
      }
    >
      {target.amount > 0 && (
        <div className="mb-5">
          <p className="text-[24px] font-bold tabular-nums text-gray-900 dark:text-white">{formatNumber(target.amount)}{t('ordersTab.won', { defaultValue: '원' })}</p>
          <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">
            {t('orderSheet.refundWhen', { defaultValue: '결제한 방법으로 돌려드려요. 카드는 3~5영업일 걸려요.' })}
          </p>
        </div>
      )}
      <ChipPick label={t('orderSheet.reasonLabel', { defaultValue: '취소 이유' })} options={reasons} value={reason}
        onChange={(v) => onReasonChange(v === reason ? '' : v)} />
      {target.manyVouchers && (
        <Link to="/my-vouchers" replace className="mt-5 inline-flex min-h-[44px] items-center text-[13px] font-medium text-brand-text">
          {t('orderSheet.oneOnly', { defaultValue: '한 장만 취소하려면 내 이용권에서' })}
        </Link>
      )}
    </SheetShell>
  )
}
