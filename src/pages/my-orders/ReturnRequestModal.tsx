/**
 * 🏁 2026-06-12 (전수조사 🔴 G6): 유저 반품 신청 모달.
 *   서버 POST /api/returns/request 는 완비돼 있었는데 프론트 호출자 0 — 구매자 입구가 없던 갭.
 *   서버 스펙: { order_id, reason(필수), detail_reason? } / 게이트: 본인 주문 + DELIVERED + 7일 이내.
 * 📦 2026-12-14: 한 모달이 세 가지를 받는다 — 배송완료 뒤 **반품 / 교환**(위 버튼으로 고른다),
 *   상품 준비중 주문의 **취소 요청**(`mode='cancel'`, POST /api/returns/cancel-request).
 */
import { useState } from 'react'
import { AlertIcon } from '@/components/icons/urdeal-icons'
import { X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { Select } from '@/components/ui/select'

interface Props {
  orderId: number | string
  orderNumber: string
  /** 'after' = 배송완료 뒤(반품·교환) · 'cancel' = 준비중 취소 요청 */
  mode?: 'after' | 'cancel'
  onClose: () => void
  onSubmitted: () => void
}

const AFTER_REASONS = [
  ['단순 변심', 'returnRequest.reason1', '단순 변심'],
  ['상품 불량/파손', 'returnRequest.reason2', '상품 불량/파손'],
  ['상품 정보 불일치', 'returnRequest.reason3', '상품 정보 불일치'],
  ['오배송', 'returnRequest.reason4', '오배송'],
  ['사이즈·옵션 변경', 'returnRequest.reasonOption', '사이즈·옵션 변경'],
  ['기타', 'returnRequest.reason5', '기타'],
] as const
const CANCEL_REASONS = [
  ['단순 변심', 'returnRequest.reason1', '단순 변심'],
  ['주문 실수', 'returnRequest.cancelReasonMistake', '주문 실수'],
  ['배송 지연', 'returnRequest.cancelReasonDelay', '배송 지연'],
  ['기타', 'returnRequest.reason5', '기타'],
] as const

export default function ReturnRequestModal({ orderId, orderNumber, mode = 'after', onClose, onSubmitted }: Props) {
  const { t } = useTranslation()
  const isCancel = mode === 'cancel'
  const [kind, setKind] = useState<'return' | 'exchange'>('return')
  const [reason, setReason] = useState('')
  const [detail, setDetail] = useState('')
  const [option, setOption] = useState('')
  const [processing, setProcessing] = useState(false)

  const title = isCancel
    ? t('returnRequest.cancelTitle', { defaultValue: '취소 요청' })
    : t('returnRequest.title', { defaultValue: '반품/교환 신청' })
  const submitLabel = isCancel
    ? t('returnRequest.cancelSubmit', { defaultValue: '취소 요청' })
    : kind === 'exchange'
      ? t('returnRequest.exchangeSubmit', { defaultValue: '교환 신청' })
      : t('returnRequest.submit', { defaultValue: '반품 신청' })

  async function submit() {
    if (!reason.trim()) {
      toast.error(t('returnRequest.reasonRequired', { defaultValue: '사유를 선택해주세요' }))
      return
    }
    setProcessing(true)
    try {
      const payload = {
        order_id: Number(orderId),
        reason: reason.trim(),
        ...(detail.trim() ? { detail_reason: detail.trim().slice(0, 1000) } : {}),
        ...(!isCancel && kind === 'exchange' ? { request_type: 'exchange', exchange_option: option.trim().slice(0, 200) } : {}),
      }
      const res = await api.post(isCancel ? '/api/returns/cancel-request' : '/api/returns/request', payload)
      if (res.data?.success) {
        toast.success(isCancel
          ? t('returnRequest.cancelSuccess', { defaultValue: '취소 요청을 보냈어요' })
          : t('returnRequest.success', { defaultValue: '신청이 접수되었습니다' }))
        onSubmitted()
      } else {
        toast.error(res.data?.error || t('returnRequest.fail', { defaultValue: '신청에 실패했습니다' }))
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || t('returnRequest.fail', { defaultValue: '신청에 실패했습니다' }))
    } finally {
      setProcessing(false)
    }
  }

  const reasons = isCancel ? CANCEL_REASONS : AFTER_REASONS

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 ur-veil">
      <div
        className="ur-glass ur-pop-card max-w-md w-full p-6 overflow-hidden ur-dialog-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-[16px] font-semibold text-gray-900 dark:text-white">{title}</h3>
          <button
            onClick={onClose}
            aria-label={t('common.close', { defaultValue: '닫기' })}
            className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="mb-4 p-4 bg-gray-50 dark:bg-[#1D1F29] rounded-xl">
          <p className="text-[15px] text-gray-500 dark:text-gray-400 mb-1">{t('cancelOrder.orderNumber', { defaultValue: '주문번호' })}</p>
          <p className="font-medium text-gray-900 dark:text-white">{orderNumber}</p>
        </div>

        {!isCancel && (
          <div className="mb-5 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('returnRequest.kindLabel', { defaultValue: '신청 종류' })}>
            {(['return', 'exchange'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`py-2 rounded-full text-[15px] font-medium transition-colors ${kind === k ? 'bg-brand text-white' : 'bg-gray-50 dark:bg-[#1D1F29] text-gray-600 dark:text-gray-300'}`}
              >
                {k === 'return' ? t('returnRequest.kindReturn', { defaultValue: '반품(환불)' }) : t('returnRequest.kindExchange', { defaultValue: '교환' })}
              </button>
            ))}
          </div>
        )}

        <div className="mb-5">
          <label className="block text-[15px] font-medium text-gray-600 dark:text-gray-300 mb-2">
            {isCancel ? t('returnRequest.cancelReasonLabel', { defaultValue: '취소 사유' }) : t('returnRequest.reasonLabel', { defaultValue: '반품 사유' })} <span className="text-red-500">*</span>
          </label>
          <Select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-4 py-3 border border-gray-300 dark:border-[#3A3A3A] rounded-xl text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
          >
            <option value="">{t('returnRequest.reasonPlaceholder', { defaultValue: '사유를 선택해주세요' })}</option>
            {reasons.map(([v, key, dv]) => <option key={v} value={v}>{t(key, { defaultValue: dv })}</option>)}
          </Select>
        </div>

        {!isCancel && kind === 'exchange' && (
          <div className="mb-5">
            <label className="block text-[15px] font-medium text-gray-600 dark:text-gray-300 mb-2">
              {t('returnRequest.exchangeOptionLabel', { defaultValue: '받고 싶은 옵션 (선택)' })}
            </label>
            <input
              value={option}
              onChange={(e) => setOption(e.target.value)}
              maxLength={200}
              placeholder={t('returnRequest.exchangeOptionPlaceholder', { defaultValue: '예: 사이즈 M · 같은 상품으로' })}
              className="w-full px-4 py-3 border border-gray-300 dark:border-[#3A3A3A] rounded-xl text-[15px] text-gray-900 dark:text-white bg-white dark:bg-[#11141C] focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
            />
          </div>
        )}

        <div className="mb-5">
          <label className="block text-[15px] font-medium text-gray-600 dark:text-gray-300 mb-2">
            {t('returnRequest.detailLabel', { defaultValue: '상세 사유 (선택)' })}
          </label>
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder={t('returnRequest.detailPlaceholder', { defaultValue: '상세한 사유를 입력하면 처리가 빨라져요' })}
            className="w-full px-4 py-3 border border-gray-300 dark:border-[#3A3A3A] rounded-xl text-[15px] text-gray-900 dark:text-white resize-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
          />
        </div>

        <div className="mb-8 p-4 bg-blue-50 rounded-xl">
          <div className="flex items-start gap-2">
            <AlertIcon className="h-5 w-5 text-blue-500 mt-1 flex-shrink-0" />
            <div className="text-[15px] text-blue-700">
              <p className="font-medium mb-1">{isCancel ? t('returnRequest.cancelNoticeTitle', { defaultValue: '취소 요청 안내' }) : t('returnRequest.noticeTitle', { defaultValue: '반품 안내' })}</p>
              {isCancel ? (
                <>
                  <p className="text-blue-600">• {t('returnRequest.cancelNotice1', { defaultValue: '판매자가 아직 보내지 않았다면 승인하는 즉시 결제 수단으로 환불돼요.' })}</p>
                  <p className="text-blue-600">• {t('returnRequest.cancelNotice2', { defaultValue: '이미 발송됐다면 요청이 거절될 수 있어요. 받으신 뒤 반품을 신청해 주세요.' })}</p>
                </>
              ) : (
                <>
                  <p className="text-blue-600">• {t('returnRequest.notice1', { defaultValue: '배송완료 후 7일 이내에만 신청할 수 있습니다.' })}</p>
                  <p className="text-blue-600">• {t('returnRequest.notice2', { defaultValue: '판매자 승인 후 회수 송장을 등록해주세요. 진행 상황은 내 반품에서 확인할 수 있어요.' })}</p>
                  <p className="text-blue-600">• {kind === 'exchange'
                    ? t('returnRequest.noticeExchange', { defaultValue: '검수가 끝나면 판매자가 새 상품을 보내드려요. 환불은 없어요.' })
                    : t('returnRequest.notice3', { defaultValue: '검수 완료 후 결제 수단으로 환불됩니다.' })}</p>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 px-4 bg-gray-50 dark:bg-[#1D1F29] text-gray-600 dark:text-gray-300 font-medium rounded-full hover:bg-gray-100 dark:hover:bg-[#1D1F29] transition-colors"
            disabled={processing}
          >
            {t('common.close', { defaultValue: '닫기' })}
          </button>
          <button
            onClick={submit}
            disabled={processing || !reason.trim()}
            className="flex-1 py-3 px-4 bg-brand text-white font-medium rounded-full hover:bg-brand-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {processing ? t('common.processing', { defaultValue: '처리중...' }) : submitLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
