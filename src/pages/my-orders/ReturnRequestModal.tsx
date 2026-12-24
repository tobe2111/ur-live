/**
 * 🏁 2026-06-12: 반품 신청 창 · 📦 2026-12-14 한 창이 셋을 받는다 — 배송완료 뒤 **반품 / 교환**,
 *   상품 준비중 주문의 **취소 요청**(`mode='cancel'`).
 *   서버: POST /api/returns/request · /api/returns/cancel-request { order_id, reason(필수), detail_reason? }.
 * ✂️ 2026-12-24: 이유는 칩으로 한 번에 고르고, 긴 안내 상자는 지금 고른 것에 맞는 한 줄로.
 */
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import SheetShell, { ChipPick } from './SheetShell'

interface Props {
  orderId: number | string
  orderNumber: string
  /** 'after' = 배송완료 뒤(반품·교환) · 'cancel' = 준비중 취소 요청 */
  mode?: 'after' | 'cancel'
  onClose: () => void
  onSubmitted: () => void
}

const FIELD = 'w-full px-4 py-3 border border-rule-strong rounded-xl bg-surface text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500'

export default function ReturnRequestModal({ orderId, orderNumber, mode = 'after', onClose, onSubmitted }: Props) {
  const { t } = useTranslation()
  const isCancel = mode === 'cancel'
  const [kind, setKind] = useState<'return' | 'exchange'>('return')
  const [reason, setReason] = useState('')
  const [detail, setDetail] = useState('')
  const [option, setOption] = useState('')
  const [processing, setProcessing] = useState(false)
  const exchange = !isCancel && kind === 'exchange'

  // 값(첫 칸)은 판매자 화면에 그대로 남는 한국어다.
  const reasons: [string, string][] = isCancel
    ? [
        ['단순 변심', t('orderSheet.reasonMind', { defaultValue: '마음이 바뀌었어요' })],
        ['주문 실수', t('orderSheet.reasonMistake', { defaultValue: '잘못 샀어요' })],
        ['배송 지연', t('orderSheet.reasonDelay', { defaultValue: '배송이 늦어요' })],
        ['기타', t('orderSheet.reasonEtc', { defaultValue: '다른 이유' })],
      ]
    : [
        ['단순 변심', t('orderSheet.reasonMind', { defaultValue: '마음이 바뀌었어요' })],
        ['상품 불량/파손', t('orderSheet.reasonBroken', { defaultValue: '불량이거나 깨졌어요' })],
        ['상품 정보 불일치', t('orderSheet.reasonDiffer', { defaultValue: '설명과 달라요' })],
        ['오배송', t('orderSheet.reasonWrong', { defaultValue: '다른 상품이 왔어요' })],
        ['사이즈·옵션 변경', t('orderSheet.reasonOption', { defaultValue: '사이즈·옵션 변경' })],
        ['기타', t('orderSheet.reasonEtc', { defaultValue: '다른 이유' })],
      ]

  async function submit() {
    setProcessing(true)
    try {
      const payload = {
        order_id: Number(orderId),
        reason: reason.trim(),
        ...(detail.trim() ? { detail_reason: detail.trim().slice(0, 1000) } : {}),
        ...(exchange ? { request_type: 'exchange', exchange_option: option.trim().slice(0, 200) } : {}),
      }
      const res = await api.post(isCancel ? '/api/returns/cancel-request' : '/api/returns/request', payload)
      if (res.data?.success) {
        toast.success(isCancel
          ? t('returnRequest.cancelSuccess', { defaultValue: '취소 요청을 보냈어요' })
          : exchange
            ? t('orderSheet.exchangeSent', { defaultValue: '교환을 신청했어요' })
            : t('orderSheet.returnSent', { defaultValue: '반품을 신청했어요' }))
        onSubmitted()
      } else {
        toast.error(res.data?.error || t('orderSheet.fail', { defaultValue: '신청하지 못했어요. 다시 눌러 주세요' }))
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || t('orderSheet.fail', { defaultValue: '신청하지 못했어요. 다시 눌러 주세요' }))
    } finally {
      setProcessing(false)
    }
  }

  return (
    <SheetShell
      title={isCancel ? t('orderSheet.askCancelTitle', { defaultValue: '취소를 요청할까요?' }) : t('orderSheet.returnTitle', { defaultValue: '반품·교환' })}
      sub={orderNumber}
      onClose={onClose}
      locked={processing}
      action={
        <button type="button" onClick={submit} disabled={processing || !reason} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary">
          {processing
            ? t('common.processing', { defaultValue: '처리중...' })
            : isCancel
              ? t('returnRequest.cancelSubmit', { defaultValue: '취소 요청' })
              : exchange
                ? t('returnRequest.exchangeSubmit', { defaultValue: '교환 신청' })
                : t('orderSheet.returnSubmit', { defaultValue: '반품 신청' })}
        </button>
      }
    >
      {!isCancel && (
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 dark:bg-white/[0.06] p-1" role="radiogroup" aria-label={t('returnRequest.kindLabel', { defaultValue: '신청 종류' })}>
          {(['return', 'exchange'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
              className={`min-h-[44px] rounded-lg text-[15px] font-medium transition-colors ${kind === k ? 'bg-surface text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
              {k === 'return' ? t('orderSheet.kindReturn', { defaultValue: '환불받기' }) : t('orderSheet.kindExchange', { defaultValue: '새 상품으로 교환' })}
            </button>
          ))}
        </div>
      )}
      <ChipPick label={t('orderSheet.why', { defaultValue: '이유' })} options={reasons} value={reason} onChange={setReason} />
      {exchange && (
        <input value={option} onChange={(e) => setOption(e.target.value)} maxLength={200} className={`mt-5 ${FIELD}`}
          aria-label={t('returnRequest.exchangeOptionLabel', { defaultValue: '받고 싶은 옵션 (선택)' })}
          placeholder={t('returnRequest.exchangeOptionLabel', { defaultValue: '받고 싶은 옵션 (선택)' })} />
      )}
      <textarea value={detail} onChange={(e) => setDetail(e.target.value)} rows={2} maxLength={1000} className={`mt-5 resize-none ${FIELD}`}
        aria-label={t('orderSheet.detail', { defaultValue: '판매자에게 남길 말 (선택)' })}
        placeholder={t('orderSheet.detail', { defaultValue: '판매자에게 남길 말 (선택)' })} />
      <p className="mt-3 text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
        {isCancel
          ? t('orderSheet.askCancelNote', { defaultValue: '아직 안 보냈으면 판매자가 승인하는 대로 환불돼요. 이미 보냈으면 받은 뒤 반품해 주세요.' })
          : exchange
            ? t('orderSheet.exchangeNote', { defaultValue: '승인되면 상품을 보내고 송장 번호를 적어 주세요. 확인한 뒤 새 상품을 보내드려요.' })
            : t('orderSheet.returnNote', { defaultValue: '승인되면 상품을 보내고 송장 번호를 적어 주세요. 확인한 뒤 환불돼요.' })}
      </p>
    </SheetShell>
  )
}
