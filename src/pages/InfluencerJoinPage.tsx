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
import { useEffect, useState } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import api from '@/lib/api'
import BrandLoader from '@/components/brand/BrandLoader'
import { isLoggedInSync } from '@/utils/auth'
import { copyText } from '@/lib/copy-text'
import { toast } from '@/hooks/useToast'

interface Preview { code: string; seller_id: number; seller_name: string | null; address: string | null; commission_pct: number; requires_approval: boolean; label: string | null }
interface Redeemed { deal_id?: number; status: 'active' | 'proposed'; seller_name: string | null; commission_pct: number; store_link: string; existed: boolean }

export default function InfluencerJoinPage() {
  const { code } = useParams<{ code: string }>()
  const [params] = useSearchParams()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Redeemed | null>(null)
  const [copied, setCopied] = useState(false)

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
    setBusy(true)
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
    if (!loading && preview && !done && params.get('auto') === '1' && isLoggedInSync()) redeem()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, preview])

  if (loading) return <BrandLoader fullScreen />

  return (
    <div className="min-h-[100dvh] bg-warm flex items-center justify-center p-5">
      <Helmet><meta name="robots" content={ROBOTS_NOINDEX} /><title>협업 코드 - 유어딜</title></Helmet>
      <div className="w-full max-w-md">
        {error && !preview ? (
          <div className="text-center space-y-2">
            <p className="text-[16px] font-semibold text-gray-900 dark:text-white">코드를 열 수 없어요</p>
            <p className="text-[15px] text-gray-500 dark:text-gray-400">{error}</p>
          </div>
        ) : done ? (
          <div className="text-center space-y-3">
            <h1 className="text-[16px] font-semibold text-gray-900 dark:text-white">
              {done.status === 'active' ? '협업이 시작됐어요' : '신청이 접수됐어요'}
            </h1>
            <p className="text-[15px] text-gray-600 dark:text-gray-300">
              <strong>{done.seller_name || '매장'}</strong> · 소개비 <strong>{done.commission_pct}%</strong>
              {done.status === 'proposed' && <><br />매장이 승인하면 시작돼요. 알림으로 알려 드릴게요.</>}
              {done.existed && <><br />이미 이 매장과 협업 중이었어요.</>}
            </p>
            <p className="text-[13px] text-gray-500 dark:text-gray-400">내 링크로 팔린 이용권을 손님이 쓰면 소개비가 쌓여요.</p>
            <div className="bg-wash rounded-xl p-3 text-[15px] text-gray-900 dark:text-white break-all">{done.store_link}</div>
            <button className="w-full py-3 rounded-xl bg-brand text-white font-medium"
              onClick={() => { copyText(done.store_link).then(() => setCopied(true), () => toast.error('복사하지 못했어요')) }}>
              {copied ? '복사됐어요' : '링크 복사하기'}
            </button>
            <Link to="/influencer/settlement" className="block text-[15px] font-medium text-brand-text">판매와 소개비 보기</Link>
          </div>
        ) : preview ? (
          <div className="space-y-3">
            <div className="text-center">
              <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-1">유어딜 협업 코드 {preview.code}</p>
              <h1 className="text-[16px] font-semibold text-gray-900 dark:text-white">{preview.seller_name || '매장'}</h1>
              {preview.address && <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">{preview.address}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="bg-wash rounded-xl p-3">
                <p className="text-[12px] text-gray-500 dark:text-gray-400">소개비</p>
                <p className="text-[16px] font-bold text-gray-900 dark:text-white">{preview.commission_pct}%</p>
              </div>
              <div className="bg-wash rounded-xl p-3">
                <p className="text-[12px] text-gray-500 dark:text-gray-400">시작</p>
                <p className="text-[16px] font-semibold text-gray-900 dark:text-white">{preview.requires_approval ? '매장 승인 후' : '바로'}</p>
              </div>
            </div>
            <p className="text-[12px] text-center text-gray-500 dark:text-gray-400 leading-relaxed">
              내 링크로 팔린 이용권을 손님이 쓰면 결제액의 {preview.commission_pct}%를 받아요.
            </p>
            <button className="w-full py-3 rounded-xl bg-brand text-white font-medium disabled:opacity-50" disabled={busy} onClick={redeem}>
              {busy ? '처리 중…' : isLoggedInSync() ? '협업 시작하기' : '카카오 로그인하고 시작하기'}
            </button>
            {error && <p className="text-center text-[12px] text-tone-bad">{error}</p>}
          </div>
        ) : null}
      </div>
    </div>
  )
}
