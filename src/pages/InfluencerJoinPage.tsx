/**
 * 🔑 협업 코드 착지 — `/i/join/:code` (2026-09-19 대표 확정 플로우 6번)
 *
 * 대행사·매장이 카톡으로 보낸 링크의 도착지. 로그인 전에 "어느 매장 · 몇 %" 를 보여 주고,
 * 로그인하면 코드를 자동으로 넣어 딜을 활성한다. 그러면 원안의 "가입 유도" 와 "코드 입력" 이 한 탭이 된다.
 *
 * 흐름: 미리보기(공개 API) → [카카오 로그인] → 복귀 → 자동 입력(`/codes/redeem`) → 내 링크 표시.
 * `/i/offer/:token`(아웃리치 수락 페이지) 과 같은 골격 — 401 이면 returnUrl 로 되돌아온다.
 */
import { ROBOTS_NOINDEX } from '@/shared/seo/robots-directives'
import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import api from '@/lib/api'
import BrandLoader from '@/components/brand/BrandLoader'
import { isLoggedInSync } from '@/utils/auth'
import { CollabClosed, CollabOffer, CollabStarted } from './link-landing/CollabView'
import { LandingButton, LandingRow } from './link-landing/LinkLanding'
import { readCollabSeed } from './link-landing/collab-seed'

interface Preview { code: string; seller_id: number; seller_name: string | null; address: string | null; commission_pct: number; requires_approval: boolean; label: string | null }
interface Redeemed { deal_id?: number; status: 'active' | 'proposed'; seller_name: string | null; commission_pct: number; store_link: string; existed: boolean }

export default function InfluencerJoinPage() {
  const { code } = useParams<{ code: string }>()
  const [params] = useSearchParams()
  const [preview, setPreview] = useState<Preview | null>(() => readCollabSeed<Preview>(`/i/join/${code}`))
  const [painted] = useState(!!preview) // 서버가 같은 값으로 이미 그렸다(worker/utils/collab-first-screen.ts)
  const [loading, setLoading] = useState(!preview)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Redeemed | null>(null)
  const autoRan = useRef(false)

  useEffect(() => {
    if (!code) return
    api.get(`/api/influencer-discover/code/${encodeURIComponent(code)}`)
      .then((r) => setPreview(r.data?.data || null))
      .catch((e) => setError(e?.response?.data?.error || '코드를 열 수 없어요'))
      .finally(() => setLoading(false))
  }, [code])

  const redeem = () => {
    if (!code || busy) return
    if (!isLoggedInSync()) {
      window.location.href = `/login?returnUrl=${encodeURIComponent(`/i/join/${code}?auto=1`)}`
      return
    }
    setBusy(true); setError(null)
    api.post('/api/influencer-settlement/codes/redeem', { code })
      .then((r) => setDone(r.data?.data || null))
      .catch((e) => {
        if (e?.response?.status === 401) { window.location.href = `/login?returnUrl=${encodeURIComponent(`/i/join/${code}?auto=1`)}`; return }
        setError(e?.response?.data?.error || '코드를 넣지 못했어요')
      })
      .finally(() => setBusy(false))
  }

  // 로그인에서 돌아온 경우(`?auto=1`) — 다시 누르게 하지 않는다.
  useEffect(() => {
    if (autoRan.current || loading || !preview || done || params.get('auto') !== '1' || !isLoggedInSync()) return
    autoRan.current = true // 시드로 그린 뒤 새 값이 와도 두 번 넣지 않는다
    redeem()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, preview])

  if (loading) return <BrandLoader fullScreen />

  const head = <Helmet><meta name="robots" content={ROBOTS_NOINDEX} /><title>협업 코드 - 유어딜</title></Helmet>

  if (!preview) return <>{head}<CollabClosed title="코드를 열 수 없어요" reason={error} /></>
  if (done) {
    const waiting = done.status !== 'active'
    return (
      <>
        {head}
        <CollabStarted title={waiting ? '신청했어요' : done.existed ? '이미 함께하고 있어요' : '협업을 시작했어요'}
          store={done.seller_name || '매장'} pct={done.commission_pct} link={done.store_link} waiting={waiting} />
      </>
    )
  }

  return (
    <>
      {head}
      <CollabOffer painted={painted}
        store={preview.seller_name || '매장'} address={preview.address} pct={preview.commission_pct}
        rows={preview.requires_approval ? <LandingRow label="시작" value="매장 승인 후" /> : null}
        foot={<>
          {error && <p className="pb-3 text-center text-[13px] text-tone-bad">{error}</p>}
          <LandingButton disabled={busy} onClick={redeem}>{busy ? '처리 중…' : isLoggedInSync() ? '협업 시작하기' : '카카오 로그인하고 시작하기'}</LandingButton>
        </>}
      />
    </>
  )
}
