/**
 * 💬 2026-10-01 셀러 — 인스타 댓글 → 자동 DM (내 가게 인스타).
 *   대표 *"중개사까지 마이에서 되게끔"* — 사장님·중개사(운영자) 둘 다 좌석 토큰으로 들어온다.
 *   마이 → 전체 도구에서 열면 같은 화면이 시트 안에 뜬다(ToolPageSheet — 라우트 표가 지도).
 *
 *   연결은 **인스타 로그인**(토큰 없음) · 켜기는 계정마다(기본 OFF) · 발송은 유어딜이 매장 발송을 연 뒤부터.
 *   ⚠️ 라이트 대시보드(SellerLayout) — dark: variant 금지.
 *   백엔드: /api/seller/instagram-dm/* (features/instagram-autodm).
 */
import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import SellerLayout from '@/components/SellerLayout'
import Fold from './owner-kit/Fold'
import { isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import { useSellerEmbedded } from '@/shared/seller-embed'
import { Loader2 } from 'lucide-react'
import ConnectCard from '@/components/seller/instagram-autodm/ConnectCard'
import AutoDmDemo from '@/components/seller/instagram-autodm/AutoDmDemo'
import RulesSection from '@/components/seller/instagram-autodm/RulesSection'
import SendsTable from '@/components/seller/instagram-autodm/SendsTable'
import { useIgReturnToast } from '@/components/seller/instagram-autodm/useIgReturnToast'
import type { AutoDmStatus } from '@/components/seller/instagram-autodm/types'

const BASE = '/api/seller/instagram-dm'

export default function SellerInstagramDmPage() {
  const navigate = useNavigate()
  const embedded = useSellerEmbedded()
  const [params, setParams] = useSearchParams()

  useEffect(() => {
    if (!isSellerAuthenticated()) redirectToLogin(navigate)
  }, [navigate])

  const status = useApiQuery<AutoDmStatus>(['seller', 'ig-autodm', 'status'], `${BASE}/status`, { select: (r: any) => r?.data })
  useIgReturnToast(params, setParams, () => { status.refetch() })

  return (
    <SellerLayout title="인스타 자동 DM">
      <div className="mx-auto max-w-xl space-y-6">
        {status.isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : status.isError || !status.data ? (
          <div className="py-10 text-center">
            <p className="text-[15px] text-gray-900">불러오지 못했어요</p>
            <button type="button" onClick={() => status.refetch()} className="mt-2 min-h-[44px] text-[15px] font-medium text-brand-text">다시 시도</button>
          </div>
        ) : (
          <>
            {!status.data.connected && <AutoDmDemo />}
            <ConnectCard simple base={BASE} status={status.data} returnPath="/seller/instagram-dm" fromMy={embedded} onChange={() => status.refetch()} />
            {status.data.connected && (
              <>
                <RulesSection base={BASE} queryKey="seller" connected onChanged={() => status.refetch()} />
                <Fold title="보낸 기록" className="border-t border-rule"><SendsTable base={BASE} queryKey="seller" /></Fold>
              </>
            )}
          </>
        )}
      </div>
    </SellerLayout>
  )
}
