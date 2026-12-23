/**
 * 📣 인플루언서 제안 수락 페이지 — /i/offer/:token (발송 메일/DM 속 링크의 착지)
 *   제안 내용(매장·이용권·소개비%) 보여주고, 카카오 로그인 → 수락 → 전용 홍보 링크 발급.
 *   noindex(초대장 — 검색 노출 대상 아님).
 */
import { ROBOTS_NOINDEX } from '@/shared/seo/robots-directives'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import api from '@/lib/api'
import { isLoggedInSync } from '@/utils/auth'
import { formatPrice } from '@/utils/format'
import BrandLoader from '@/components/brand/BrandLoader'
import { copyText } from '@/lib/copy-text'
import { toast } from '@/hooks/useToast'

interface Offer {
  seller_name: string; product_name: string | null; product_price: number | null; product_image: string | null
  commission_pct: number; product_support: string; channels: string; message: string | null; status: string
}

export default function InfluencerOfferAcceptPage() {
  const { token } = useParams<{ token: string }>()
  const [offer, setOffer] = useState<Offer | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accepting, setAccepting] = useState(false)
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!token) return
    api.get(`/api/influencer-offers/${token}`)
      .then((r) => setOffer(r.data?.data || null))
      .catch((e) => setError(e?.response?.data?.error || '제안을 불러오지 못했어요'))
      .finally(() => setLoading(false))
  }, [token])

  const accept = () => {
    if (!token || accepting) return
    setAccepting(true)
    api.post(`/api/influencer-offers/${token}/accept`)
      .then((r) => setTrackingUrl(r.data?.data?.tracking_url || null))
      .catch((e) => {
        const status = e?.response?.status
        if (status === 401) {
          // 로그인 필요 — 카카오 로그인 후 이 페이지로 복귀
          window.location.href = `/login?returnUrl=${encodeURIComponent(`/i/offer/${token}`)}`
          return
        }
        setError(e?.response?.data?.error || '수락 중 오류가 발생했어요')
      })
      .finally(() => setAccepting(false))
  }

  if (loading) return <BrandLoader fullScreen />

  const channels = (() => { try { return (JSON.parse(offer?.channels || '[]') as string[]).join(' · ') } catch { return '' } })()

  return (
    <div className="min-h-[100dvh] bg-warm flex items-center justify-center p-5">
      <Helmet><meta name="robots" content={ROBOTS_NOINDEX} /><title>협업 제안 - 유어딜</title></Helmet>
      <div className="w-full max-w-md">
        {error && !offer ? (
          <div className="text-center space-y-2">
            <p className="text-[16px] font-semibold text-gray-900 dark:text-white">제안을 열 수 없어요</p>
            <p className="text-[15px] text-gray-500 dark:text-gray-400">{error}</p>
          </div>
        ) : trackingUrl ? (
          <div className="text-center space-y-3">
            <h1 className="text-[16px] font-semibold text-gray-900 dark:text-white">협업을 시작했어요</h1>
            <p className="text-[15px] text-gray-600 dark:text-gray-300">
              내 링크로 팔린 이용권을 손님이 쓰면 소개비가 쌓여요.
            </p>
            <div className="bg-wash rounded-xl p-3 text-[15px] text-gray-900 dark:text-white break-all">
              {trackingUrl}
            </div>
            <button
              className="w-full py-3 rounded-xl bg-brand text-white font-medium"
              onClick={() => { copyText(trackingUrl).then(() => setCopied(true), () => toast.error('복사하지 못했어요')) }}
            >{copied ? '복사됐어요' : '링크 복사하기'}</button>
            <Link to="/influencer/settlement" className="block py-2 text-[15px] font-medium text-brand-text">판매와 소개비 보기</Link>
          </div>
        ) : offer ? (
          <div className="space-y-3">
            <div className="text-center">
              <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-1">유어딜 협업 제안</p>
              <h1 className="text-[16px] font-semibold text-gray-900 dark:text-white">{offer.seller_name}</h1>
            </div>
            {offer.product_name && (
              <div className="bg-wash rounded-xl p-4">
                <p className="font-medium text-gray-900 dark:text-white text-[15px]">{offer.product_name}</p>
                {offer.product_price != null && (
                  <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">판매가 {formatPrice(offer.product_price)}</p>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="bg-wash rounded-xl p-3">
                <p className="text-[12px] text-gray-500 dark:text-gray-400">소개비</p>
                <p className="text-[16px] font-bold text-gray-900 dark:text-white">{offer.commission_pct}%</p>
              </div>
              <div className="bg-wash rounded-xl p-3">
                <p className="text-[12px] text-gray-500 dark:text-gray-400">상품 제공</p>
                <p className="text-[16px] font-semibold text-gray-900 dark:text-white">{offer.product_support === 'free' ? '무상' : '유상'}</p>
              </div>
            </div>
            {channels && <p className="text-[12px] text-center text-gray-500 dark:text-gray-400">진행 매체: {channels}</p>}
            {offer.message && (
              <div className="text-[15px] text-gray-700 dark:text-gray-200 whitespace-pre-wrap bg-wash rounded-xl p-4 max-h-48 overflow-y-auto">
                {offer.message}
              </div>
            )}
            {offer.status !== 'pending' ? (
              <p className="text-center text-[15px] text-gray-500 dark:text-gray-400">이미 처리된 제안이에요.</p>
            ) : (
              <button
                className="w-full py-3 rounded-xl bg-brand text-white font-medium disabled:opacity-50"
                disabled={accepting}
                onClick={accept}
              >{accepting ? '처리 중…' : isLoggedInSync() ? '수락하기' : '카카오 로그인하고 수락하기'}</button>
            )}
            {error && <p className="text-center text-[12px] text-tone-bad">{error}</p>}
          </div>
        ) : null}
      </div>
    </div>
  )
}
