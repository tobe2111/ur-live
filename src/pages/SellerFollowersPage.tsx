/**
 * 👥 단골 손님 (2026-05-15 신설 · 2026-12-24 단순화)
 *   몇 명인지 · 이번 주에 늘었는지 · 누가 새로 왔는지 셋만 본다. 할 일은 하나, 알림 보내기다.
 *   종전엔 상자 넷(총합·알림 비율 막대·30일 막대·목록)이었고, '최근 7일' 이 **단골이 생긴 날 일곱 개**의 합이라
 *   몇 달 전 손님까지 세고 있었다. 이제 달력으로 센다.
 */
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import NextStep from '@/pages/owner-kit/NextStep'
import { copyStoreLink } from '@/pages/owner-kit/copy-store-link'
import { formatNumber } from '@/utils/format'
import { formatKSTDate, parseUTCDate } from '@/utils/date'

interface Analytics {
  total: number
  notify_on: { live_start: number; group_buy: number; new_product: number }
  daily: Array<{ day: string; new_count: number }>
  recent_followers: Array<{ user_id: string; masked_name: string; avatar: string | null; created_at: string }>
}

/** 오늘을 넣어 7일 — 서버의 `day` 는 한국 날짜라 같은 기준으로 자른다. */
export function newInLast7Days(daily: Analytics['daily'], now = Date.now()): number {
  const from = new Date(now + 9 * 3600_000 - 6 * 86400_000).toISOString().slice(0, 10)
  return daily.reduce((sum, d) => sum + (d.day >= from ? Number(d.new_count) || 0 : 0), 0)
}

export default function SellerFollowersPage() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!isSellerAuthenticated()) redirectToLogin(navigate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // seller-public prefix 는 토큰이 자동으로 안 붙어 직접 싣는다.
  const analyticsQ = useApiQuery<Analytics | null>(['seller', 'followers-analytics'], '/api/seller-public/seller/analytics', {
    headers: { Authorization: `Bearer ${getSellerToken()}` },
    select: (r: any) => (r?.success ? r.data : null),
  })
  const data = analyticsQ.data ?? null
  const week = data ? newInLast7Days(data.daily || []) : 0

  return (
    <SellerLayout title="단골 손님">
      <div className="mx-auto max-w-xl">
        {analyticsQ.isLoading ? <DashboardLoading /> : !data ? (
          <p className="py-12 text-center text-[15px] text-ink-soft">불러오지 못했어요.{' '}
            <button type="button" onClick={() => { void analyticsQ.refetch() }} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : data.total === 0 ? (
          <NextStep title="아직 단골이 없어요" desc="가게 링크를 받은 손님이 단골로 등록하면 새 소식을 보낼 수 있어요."
            action={{ label: '가게 링크 복사', onClick: () => { void copyStoreLink() } }} />
        ) : (
          <>
            <div className="flex items-end justify-between gap-3 pb-5">
              <p>
                <span className="block text-[28px] font-bold leading-[1.2] tabular-nums text-ink">{formatNumber(data.total)}명</span>
                <span className="mt-1 block text-[13px] text-ink-soft">{week > 0 ? `이번 주에 ${formatNumber(week)}명 늘었어요` : '이번 주에 새로 온 단골은 없어요'}</span>
              </p>
              <button type="button" onClick={() => navigate('/seller/notify-followers')} className="ur-btn ur-btn-md ur-btn-primary shrink-0">알림 보내기</button>
            </div>
            <ul className="divide-y divide-rule border-t border-rule" aria-label="최근에 단골이 된 손님">
              {data.recent_followers.map((f) => (
                <li key={f.user_id} className="flex min-h-[64px] items-center gap-3">
                  {f.avatar
                    ? <img src={f.avatar} alt="" width={40} height={40} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} className="h-10 w-10 rounded-full bg-wash object-cover" />
                    : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-tint text-[15px] font-medium text-brand-text" aria-hidden="true">{(f.masked_name || '손').slice(0, 1)}</span>}
                  <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{f.masked_name}</span>
                  <time dateTime={parseUTCDate(f.created_at).toISOString()} className="shrink-0 text-[13px] text-ink-soft">{formatKSTDate(f.created_at)}</time>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </SellerLayout>
  )
}
