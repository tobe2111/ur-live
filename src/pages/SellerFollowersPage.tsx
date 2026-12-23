/**
 * 🛡️ 2026-05-15: 셀러 단골 분석 페이지.
 *
 * URL: /seller/followers
 *
 * 표시:
 *   - 총 단골 수
 *   - 알림 종류별 ON 비율 (라이브 / 공구 / 신상품)
 *   - 일별 신규 단골 30일 차트 (bar)
 *   - 최근 단골 10명 (마스킹)
 */

import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Users, Bell, TrendingUp, Megaphone } from 'lucide-react'
import { LIVE_COMMERCE_SUSPENDED } from '@/shared/feature-flags'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { getSellerId, getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import SellerLayout from '@/components/SellerLayout'
import BrandLoader from '@/components/brand/BrandLoader'
import NextStep from '@/pages/owner-kit/NextStep'
import { toast } from '@/hooks/useToast'
import { DashboardPageHeader } from '@/components/dashboard'
import { formatNumber } from '@/utils/format'
import { parseUTCDate } from '@/utils/date'

interface Analytics {
  total: number
  notify_on: { live_start: number; group_buy: number; new_product: number }
  daily: Array<{ day: string; new_count: number }>
  recent_followers: Array<{ user_id: string; masked_name: string; avatar: string | null; created_at: string }>
}

async function copyStoreLink() {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}/s/${getSellerId()}`)
    toast.success('가게 링크를 복사했어요. 카톡에 붙여 넣으세요')
  } catch { toast.error('복사하지 못했어요') }
}

export default function SellerFollowersPage() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!isSellerAuthenticated()) redirectToLogin(navigate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery. seller-public prefix 라 수동 헤더 전달.
  const analyticsQ = useApiQuery<Analytics | null>(['seller', 'followers-analytics'], '/api/seller-public/seller/analytics', {
    headers: { Authorization: `Bearer ${getSellerToken()}` },
    select: (r: any) => (r?.success ? r.data : null),
  })
  const data = analyticsQ.data ?? null
  const loading = analyticsQ.isLoading

  if (loading) {
    return <SellerLayout title="단골 손님"><BrandLoader /></SellerLayout>
  }
  if (!data) {
    return <SellerLayout title="단골 손님"><div className="p-8 text-center text-[15px] text-gray-600">불러오지 못했어요.{' '}<button type="button" onClick={() => { void analyticsQ.refetch() }} className="font-medium text-brand-text underline">다시 불러오기</button></div></SellerLayout>
  }

  const maxDaily = Math.max(1, ...data.daily.map(d => d.new_count))
  const pct = (n: number) => data.total > 0 ? Math.round((n / data.total) * 100) : 0
  const last7Days = data.daily.slice(0, 7).reduce((sum, d) => sum + d.new_count, 0)

  return (
    <SellerLayout title="단골 손님">
      <div className="mx-auto max-w-5xl space-y-5">
        <DashboardPageHeader
          title="단골 손님"
          subtitle="우리 가게를 단골로 등록한 손님이에요"
          icon={<Users className="h-5 w-5" />}
        />

        {/* 🧹 2026-12-22 — 단골이 없을 때 '없어요' 판이 세 번 서고 보낼 사람 없는 알림 버튼까지 있었다. 한 번만 말한다. */}
        {data.total === 0 ? (
          <NextStep title="아직 단골이 없어요" desc="손님에게 가게 링크를 보내 단골로 등록해 달라고 해 보세요. 단골에게는 새 이용권 소식을 보낼 수 있어요."
            action={{ label: '가게 링크 복사', onClick: () => { void copyStoreLink() } }} />
        ) : (<>
        {/* 총합 카드 */}
        <div className="bg-white border border-gray-200 rounded-[var(--dash-radius,16px)] p-5 text-gray-900">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-xs text-gray-500 font-medium">총 단골</p>
              <p className="dash-num mt-1">{formatNumber(data.total)}<span className="text-base font-bold ml-1">명</span></p>
            </div>
            <Users className="w-8 h-8 text-gray-300" />
          </div>
          <div className="border-t border-gray-100 pt-3 text-xs">
            <p className="text-gray-600">최근 7일 새 단골 <b className="text-sm">{last7Days}</b>명</p>
          </div>
        </div>

        {/* 알림을 받는 손님 */}
        <div className="bg-white rounded-[var(--dash-radius,16px)] p-5 border border-gray-200">
          <p className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1">
            <Bell className="w-4 h-4 text-brand-text" /> 알림을 받는 손님
          </p>
            <div className="space-y-3">
              {([
                // 🏭 라이브커머스 영구중단: '라이브 시작' 알림 종류 숨김.
                ...(LIVE_COMMERCE_SUSPENDED ? [] : [{ key: 'live_start', label: '라이브 시작', value: data.notify_on.live_start }]),
                { key: 'group_buy', label: '새 이용권', value: data.notify_on.group_buy },
                { key: 'new_product', label: '새 상품', value: data.notify_on.new_product },
              ]).map(item => (
                <div key={item.key}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-gray-700">{item.label}</span>
                    <span className="font-bold text-gray-900">{item.value}명 ({pct(item.value)}%)</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div className="h-full bg-brand rounded-full" style={{ width: `${pct(item.value)}%` }} />
                  </div>
                </div>
              ))}
            </div>
        </div>

        {/* 일별 신규 단골 (30일) */}
        <div className="bg-white rounded-[var(--dash-radius,16px)] p-5 border border-gray-200">
          <p className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1">
            <TrendingUp className="w-4 h-4 text-brand-text" /> 최근 30일 신규 단골
          </p>
          {data.daily.length === 0 ? (
            <p className="text-xs text-gray-400 py-8 text-center">아직 없어요</p>
          ) : (
            <>
              <div className="flex items-end gap-0.5 h-24">
                {data.daily.slice(0, 30).reverse().map((d, i) => {
                  const h = Math.max(2, (d.new_count / maxDaily) * 96)
                  return (
                    <div
                      key={i}
                      className="flex-1 rounded-t bg-brand/70 transition-colors hover:bg-brand cursor-pointer"
                      style={{ height: h }}
                      title={`${d.day}: ${d.new_count}명`}
                    />
                  )
                })}
              </div>
              <div className="flex items-center justify-between mt-2 text-[10px] text-gray-400">
                <span>{data.daily[Math.min(29, data.daily.length - 1)]?.day || ''}</span>
                <span>최대 {maxDaily}명</span>
                <span>{data.daily[0]?.day || ''}</span>
              </div>
            </>
          )}
        </div>

        {/* 최근 단골 */}
        <div className="bg-white rounded-[var(--dash-radius,16px)] border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <p className="text-sm font-bold text-gray-900">최근에 단골이 된 손님</p>
          </div>
          {data.recent_followers.length === 0 ? (
            <p className="text-xs text-gray-400 py-8 text-center">아직 단골이 없어요</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {data.recent_followers.map((f, i) => (
                <div key={i} className="px-4 py-3 flex items-center gap-3">
                  {f.avatar ? (
                    <img src={f.avatar} alt="" width={32} height={32} className="w-8 h-8 rounded-full object-cover" loading="lazy" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gray-200" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-gray-900">{f.masked_name}</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">{parseUTCDate(f.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* CTA */}
        <div className="grid gap-3">
          <button
            onClick={() => navigate('/seller/notify-followers')}
            className="ur-btn ur-btn-lg ur-btn-primary hover:opacity-95 flex items-center justify-center gap-2"
          >
            <Megaphone className="w-4 h-4" /> 단골에게 알림
          </button>
        </div>
        </>)}
      </div>
    </SellerLayout>
  )
}
