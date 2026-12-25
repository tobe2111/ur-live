/**
 * 📣 인플루언서 제안 수락 페이지 — /i/offer/:token (발송 메일/DM 속 링크의 착지)
 *   제안 내용(매장·이용권·소개비%) 보여주고, 카카오 로그인 → 수락 → 전용 홍보 링크 발급.
 *   noindex(초대장 — 검색 노출 대상 아님).
 */
import { ROBOTS_NOINDEX } from '@/shared/seo/robots-directives'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import api from '@/lib/api'
import { isLoggedInSync } from '@/utils/auth'
import BrandLoader from '@/components/brand/BrandLoader'
import { CollabClosed, CollabOffer, CollabStarted } from './link-landing/CollabView'
import { LandingButton, LandingRow } from './link-landing/LinkLanding'
import { readCollabSeed } from './link-landing/collab-seed'

interface Offer {
  seller_name: string; product_name: string | null; product_price: number | null; product_image: string | null
  commission_pct: number; product_support: string; channels: string; message: string | null; status: string
}

export default function InfluencerOfferAcceptPage() {
  const { token } = useParams<{ token: string }>()
  const [offer, setOffer] = useState<Offer | null>(() => readCollabSeed<Offer>(`/i/offer/${token}`))
  const [painted] = useState(!!offer) // 서버가 같은 값으로 이미 그렸다(worker/utils/collab-first-screen.ts)
  const [loading, setLoading] = useState(!offer)
  const [error, setError] = useState<string | null>(null)
  const [accepting, setAccepting] = useState(false)
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    api.get(`/api/influencer-offers/${token}`)
      .then((r) => setOffer(r.data?.data || null))
      .catch((e) => setError(e?.response?.data?.error || '제안을 불러오지 못했어요'))
      .finally(() => setLoading(false))
  }, [token])

  const accept = () => {
    if (!token || accepting) return
    setAccepting(true); setError(null)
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

  const channels = (() => { try { return (JSON.parse(offer?.channels || '[]') as string[]).join(', ') } catch { return '' } })()
  const head = <Helmet><meta name="robots" content={ROBOTS_NOINDEX} /><title>협업 제안 - 유어딜</title></Helmet>

  if (!offer) return <>{head}<CollabClosed title="제안을 열 수 없어요" reason={error} /></>
  if (trackingUrl) return <>{head}<CollabStarted title="협업을 시작했어요" store={offer.seller_name} pct={offer.commission_pct} link={trackingUrl} /></>
  // 이미 수락한 제안은 서버가 본인에게만 같은 링크를 다시 준다. 거절·만료는 다음 할 일로 보낸다.
  const accepted = offer.status === 'accepted'
  if (offer.status !== 'pending' && !accepted) return <>{head}<CollabClosed title="지난 제안이에요" reason={`${offer.seller_name}에서 보낸 제안은 더 이상 받을 수 없어요`} /></>

  return (
    <>
      {head}
      <CollabOffer painted={painted}
        store={offer.seller_name} product={offer.product_name} price={offer.product_price} pct={offer.commission_pct} message={offer.message}
        rows={<>
          <LandingRow label="체험 상품" value={offer.product_support === 'free' ? '무료로 받아요' : '직접 구매해요'} />
          {channels && <LandingRow label="올릴 곳" value={channels} />}
        </>}
        foot={<>
          {error && <p className="pb-3 text-center text-[13px] text-tone-bad">{error}</p>}
          <LandingButton disabled={accepting} onClick={accept}>
            {accepting ? '처리 중…' : !isLoggedInSync() ? (accepted ? '카카오 로그인하고 내 링크 보기' : '카카오 로그인하고 수락하기') : accepted ? '내 링크 다시 보기' : '수락하기'}
          </LandingButton>
        </>}
      />
    </>
  )
}
