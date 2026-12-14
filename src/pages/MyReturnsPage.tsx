/**
 * 🛡️ 2026-05-25 (Phase 2 잔여): 본인 반품 목록 + 회수 송장 추적.
 *
 * /my-returns
 *
 * - 반품 상태별 표시 (requested → approved → shipped → received → inspected → refunded)
 *   📦 2026-12-14 교환(검수 뒤 새 상품 발송)·준비중 취소 요청도 여기 함께 뜬다
 * - shipped 상태인 반품: 회수 송장 추적 모달 (carrier + tracking_number)
 * - approved 상태: 회수 송장 등록 inline form
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import TrackingModal from '@/components/shipping/TrackingModal'
import { toast } from '@/hooks/useToast'
import { formatNumber } from '@/utils/format'
import { useMyReturns, useApplyReturnTracking, type ReturnRecord } from '@/hooks/queries/useMyReturns'
import { formatKSTDate } from '@/utils/date'
import { returnStatusLabel, requestTypeName, type ReturnTone } from '@/shared/return-request'

// 📦 2026-12-14 문구·색은 종류(반품·교환·취소 요청)까지 보고 정한다 — SSOT `shared/return-request.ts`.
const TONE_CLASS: Record<ReturnTone, string> = {
  neutral: 'bg-gray-100 dark:bg-[#1D1F29] text-gray-700 dark:text-gray-200',
  info: 'bg-tone-info-bg text-tone-info',
  ok: 'bg-tone-ok-bg text-tone-ok',
  bad: 'bg-tone-bad-bg text-tone-bad',
}

export default function MyReturnsPage() {
  const { t } = useTranslation()
  // 🛡️ 2026-06-01 Tier2: 수동 페칭 → React Query. 송장 등록 후 캐시만 갱신(재요청 X).
  const { data: returns = [], isLoading: loading, isError, refetch } = useMyReturns()
  const applyTracking = useApplyReturnTracking()
  const error = isError ? '반품 목록을 불러올 수 없습니다' : null
  const [trackingTarget, setTrackingTarget] = useState<{ carrier: string; number: string } | null>(null)

  return (
    <>
      <SEO title={t('returns.title', { defaultValue: '내 반품' })} noindex />
      <div className="min-h-screen bg-white dark:bg-[#11141C] text-gray-900 dark:text-white pb-24">
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#11141C]/95 backdrop-blur border-b border-gray-100 dark:border-[#2C2F35] px-4 py-3">
          <div className="max-w-3xl mx-auto flex items-center justify-between">
            <h1 className="text-[16px] font-semibold">↩️ {t('returns.title', { defaultValue: '내 반품' })}</h1>
            <Link to="/my-orders" className="text-[15px] text-gray-600 dark:text-gray-300 hover:underline">
              {t('returns.backToOrders', { defaultValue: '주문 목록' })}
            </Link>
          </div>
        </header>

        <div className="max-w-3xl mx-auto px-5 py-6">
          {loading ? (
            <p className="text-center text-gray-500 dark:text-gray-400 py-12">{t('common.loading')}</p>
          ) : error ? (
            <div className="text-center py-12">
              <p className="text-[15px] text-red-500 mb-5">{error}</p>
              <button onClick={() => refetch()} className="px-5 py-2 bg-brand text-white rounded-full text-[15px] font-bold">
                {t('common.retry', { defaultValue: '다시 시도' })}
              </button>
            </div>
          ) : returns.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-[48px] mb-3">📦</p>
              <p className="text-[15px] text-gray-500 dark:text-gray-400">{t('returns.empty', { defaultValue: '반품 내역이 없습니다' })}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {returns.map((r) => {
                const st = returnStatusLabel(r)
                const status = { label: st.label, color: TONE_CLASS[st.tone] }
                const canTrack = r.status === 'shipped' || r.status === 'received'
                  ? Boolean(r.return_shipping_company && r.return_tracking_number)
                  : false
                return (
                  <article key={r.id} className="bg-gray-50 dark:bg-[#1D1F29] rounded-xl p-4 border border-gray-100 dark:border-[#2C2F35]">
                    <header className="flex items-center justify-between mb-2">
                      <span className={`text-[12px] px-2 py-1 rounded-full font-medium ${status.color}`}>{status.label}</span>
                      <time className="text-[12px] text-gray-400">{formatKSTDate(r.requested_at)}</time>
                    </header>

                    <p className="text-[15px] font-medium mb-1">{requestTypeName(r.request_type)} · 주문 {r.order_number}</p>
                    {r.exchange_option && <p className="text-[12px] text-gray-600 dark:text-gray-300 mb-1">받을 옵션: {r.exchange_option}</p>}
                    <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-2">사유: {r.reason}</p>
                    {r.detail_reason && <p className="text-[12px] text-gray-600 dark:text-gray-300 mb-2">{r.detail_reason}</p>}

                    {r.refund_amount && r.refunded_at && (
                      <p className="text-[15px] text-emerald-600 dark:text-emerald-400 font-bold mb-2">
                        ✓ {formatNumber(r.refund_amount)}원 환불됨
                      </p>
                    )}

                    {/* 회수 송장 정보 */}
                    {r.return_tracking_number && (
                      <div className="mt-3 bg-surface rounded-lg p-3 border border-gray-100 dark:border-[#2C2F35]">
                        <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-1">회수 송장</p>
                        <div className="flex items-center justify-between">
                          <span className="text-[15px] tabular-nums">
                            {r.return_shipping_company} · {r.return_tracking_number}
                          </span>
                          {canTrack && (
                            <button
                              onClick={() => setTrackingTarget({
                                carrier: r.return_shipping_company!,
                                number: r.return_tracking_number!,
                              })}
                              className="text-[12px] text-gray-900 dark:text-white font-medium hover:underline"
                            >
                              📦 추적 →
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* 📦 교환 상품 발송 송장 */}
                    {r.exchange_tracking && r.exchange_courier && (
                      <div className="mt-3 bg-surface rounded-lg p-3 border border-gray-100 dark:border-[#2C2F35]">
                        <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-1">교환 상품 송장</p>
                        <div className="flex items-center justify-between">
                          <span className="text-[15px] tabular-nums">{r.exchange_courier} · {r.exchange_tracking}</span>
                          <button
                            onClick={() => setTrackingTarget({ carrier: r.exchange_courier!, number: r.exchange_tracking! })}
                            className="text-[12px] text-gray-900 dark:text-white font-medium hover:underline"
                          >
                            📦 추적 →
                          </button>
                        </div>
                      </div>
                    )}

                    {/* approved 상태 — 회수 송장 등록 inline */}
                    {r.status === 'approved' && !r.return_tracking_number && (
                      <ShippingForm returnId={r.id} onSubmitted={(carrier, number) => {
                        applyTracking(r.id, carrier, number)
                      }} />
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>

        {trackingTarget && (
          <TrackingModal
            carrier={trackingTarget.carrier}
            trackingNumber={trackingTarget.number}
            title={t('returns.trackingTitle', { defaultValue: '반품 회수 추적' })}
            onClose={() => setTrackingTarget(null)}
          />
        )}
      </div>
    </>
  )
}

function ShippingForm({ returnId, onSubmitted }: { returnId: number; onSubmitted: (carrier: string, number: string) => void }) {
  const { t } = useTranslation()
  const [carrier, setCarrier] = useState('')
  const [number, setNumber] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit() {
    const carrierTrim = carrier.trim()
    const numberTrim = number.trim().replace(/\s+/g, '')
    if (!carrierTrim || !numberTrim) {
      toast.error('택배사와 송장번호를 입력하세요')
      return
    }
    setSubmitting(true)
    try {
      const res = await api.put(`/api/returns/${returnId}/shipping`, {
        shipping_company: carrierTrim,
        tracking_number: numberTrim,
      })
      if (res.data?.success) {
        toast.success('회수 송장이 등록되었습니다')
        onSubmitted(carrierTrim, numberTrim)
      } else {
        toast.error(res.data?.error || '등록 실패')
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '등록 실패')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mt-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 border border-blue-200 dark:border-blue-800">
      <p className="text-[12px] font-medium text-blue-700 dark:text-blue-200 mb-2">📮 회수 송장 등록 필요</p>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <input
          type="text"
          value={carrier}
          onChange={(e) => setCarrier(e.target.value)}
          placeholder="택배사 (예: cj, 한진, kr_post)"
          className="px-2 py-2 text-[12px] bg-surface border border-line text-gray-900 dark:text-white rounded-lg"
        />
        <input
          type="text"
          value={number}
          onChange={(e) => setNumber(e.target.value.replace(/[^0-9-]/g, ''))}
          placeholder="송장번호"
          className="px-2 py-2 text-[12px] bg-surface border border-line text-gray-900 dark:text-white rounded-lg tabular-nums"
        />
      </div>
      <button
        onClick={submit}
        disabled={submitting}
        className="w-full py-2 bg-brand hover:bg-brand disabled:opacity-50 text-white text-[12px] font-medium rounded-lg"
      >
        {submitting ? '등록 중...' : t('returns.submitShipping', { defaultValue: '회수 송장 등록' })}
      </button>
    </div>
  )
}
