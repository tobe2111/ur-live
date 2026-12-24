/**
 * 📊 이용권 하나의 판매 현황 — `/store/stats/:productId?t=<토큰>` (사장님이 알림톡·복사한 링크로 여는 화면)
 *
 * 🩸 2026-12-25 — 이 화면 안에 있던 [사용 처리] 를 걷어내고 매장 계산대(`/store/scan`)로 보낸다.
 *   링크로 들어오면 비밀번호 칸이 없는데 버튼은 비밀번호를 요구해서 **아무도 쓸 수 없는 버튼** 이었고
 *   (폰에서는 화면 밖으로 잘려 있기도 했다), QR 스캐너도 계산대와 따로 하나 더 있었다. 문은 하나만 둔다.
 *   같은 숫자를 네 칸 · 막대 · '공동구매 현황' 세 번 말하던 것도 한 번으로 줄였다.
 */
import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import BrandLoader from '@/components/brand/BrandLoader'
import { formatNumber, safeNum } from '@/utils/format'
import { storeGoPath } from '@/shared/store-deep-link'
import LinkLanding, { LandingButton, LandingNotice, LandingRow, LandingTextLink } from './link-landing/LinkLanding'

interface StoreStats {
  product_name: string; restaurant_name: string | null; seller_id: number | null
  total_vouchers: number; used: number; unused: number; expired: number
}

export default function StoreStatsPage() {
  const { productId = '' } = useParams<{ productId: string }>()
  const [params] = useSearchParams()
  const token = params.get('t')?.trim() || ''
  const [pin, setPin] = useState('')
  const [stats, setStats] = useState<StoreStats | null>(null)
  const [loading, setLoading] = useState(!!token)
  const [error, setError] = useState('')

  async function load(byPin?: string) {
    setLoading(true); setError('')
    try {
      const url = `/api/group-buy/store-stats/${productId}${byPin ? '' : `?t=${encodeURIComponent(token)}`}`
      const r = await api.post(url, byPin ? { pin: byPin } : {})
      if (!r.data?.success) throw new Error(r.data?.error)
      setStats(r.data.data)
    } catch (e) {
      const ax = e as { response?: { status?: number; data?: { error?: string } } }
      setError(ax.response?.status === 403 ? (byPin ? '비밀번호가 맞지 않아요' : '이 링크는 더 이상 열리지 않아요') : ax.response?.data?.error || '불러오지 못했어요. 잠시 뒤 다시 시도해 주세요')
    } finally { setLoading(false) }
  }
  useEffect(() => { if (token) void load() }, [token, productId]) // eslint-disable-line react-hooks/exhaustive-deps

  const seo = <SEO title="판매 현황 - 유어딜" description="이용권 판매 현황" url={`/store/stats/${productId}`} noindex />
  if (loading && !stats && token) return <>{seo}<BrandLoader fullScreen /></>

  if (!stats) {
    return (
      <>
        {seo}
        <LinkLanding foot={<>
          <LandingButton disabled={pin.trim().length < 4 || loading} onClick={() => void load(pin.trim())}>{loading ? '확인 중…' : '판매 현황 보기'}</LandingButton>
          <LandingTextLink to="/user/profile">로그인해서 내 가게 보기</LandingTextLink>
        </>}>
          <LandingNotice title="판매 현황">매장 비밀번호를 넣어 주세요</LandingNotice>
          <input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" autoComplete="off" placeholder="••••" maxLength={64} aria-label="매장 비밀번호"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && pin.trim().length >= 4) void load(pin.trim()) }}
            className="mt-8 h-14 w-full border-b-2 border-rule bg-transparent text-[24px] tracking-[0.2em] text-ink outline-none placeholder:text-gray-300 focus:border-brand dark:placeholder:text-gray-600" />
          {error && <p role="alert" className="mt-3 text-[13px] text-tone-bad">{error}</p>}
        </LinkLanding>
      </>
    )
  }

  const total = safeNum(stats.total_vouchers), used = safeNum(stats.used)
  const usedPct = total > 0 ? Math.round((used / total) * 100) : 0
  return (
    <>
      {seo}
      <LinkLanding foot={<>
        <LandingButton to={storeGoPath(stats.seller_id, 'scan')}>손님 QR 찍기</LandingButton>
        <LandingTextLink to={storeGoPath(stats.seller_id, 'vouchers')}>이용권 관리</LandingTextLink>
      </>}>
        <div className="ur-ll-in">
          {stats.restaurant_name && <p className="text-[15px] text-ink-soft">{stats.restaurant_name}</p>}
          <h1 className="mt-1 text-[24px] font-bold leading-snug tracking-[-0.01em] text-ink">{stats.product_name}</h1>
          {total === 0 ? <p className="mt-8 text-[15px] text-ink-soft">아직 팔린 이용권이 없어요</p> : (
            <>
              <p className="mt-8 text-[15px] text-ink-soft">판매</p>
              <p className="mt-1 text-[40px] font-bold leading-tight tracking-[-0.02em] tabular-nums text-ink">{formatNumber(total)}장</p>
              <div className="mt-5 h-2 overflow-hidden rounded-full bg-wash" role="img" aria-label={`${usedPct}% 사용`}>
                <div className="ur-ll-line h-full rounded-full bg-brand" style={{ width: `${usedPct}%` }} />
              </div>
              <dl className="mt-5">
                <LandingRow label="사용" value={`${formatNumber(used)}장`} />
                <LandingRow label="아직 안 씀" value={`${formatNumber(stats.unused)}장`} />
                {safeNum(stats.expired) > 0 && <LandingRow label="기간 지남" value={`${formatNumber(stats.expired)}장`} />}
              </dl>
            </>
          )}
        </div>
      </LinkLanding>
    </>
  )
}
