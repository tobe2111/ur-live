/**
 * 📊 소개 성과표 (`/influencer/analytics`) — 언제 · 어느 매장 · 어떤 이용권이 팔렸나.
 *
 * 🧹 2026-12-22: 잔액 네 칸(대기·송금 가능·지급·회수)을 뺐다 — 바로 앞 화면(정산)이 이미 말한다. 색 상자 네 개가 라이트 전용
 *   색이라 다크에서 튀었고, 못 불러오면 **빈 화면**이었다. '지난 30일' 이라고 적고 14일만 그리던 것도 맞췄다.
 */
import SEO from '@/components/SEO'
import BrandLoader from '@/components/brand/BrandLoader'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { formatNumber, formatPrice } from '@/utils/format'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { ListLoadError } from '@/components/ui/list-load-error'
import { SectionTitle } from './user-profile/list-grammar'

interface Analytics {
  summary: { total_attributions: number; clawed_back: number; total: number }
  top_sellers: Array<{ seller_id: number; seller_name: string | null; attribution_count: number; total_commission: number }>
  top_products: Array<{ product_id: number; product_name: string | null; restaurant_name: string | null; attribution_count: number; total_commission: number }>
  daily: Array<{ d: string; cnt: number; amt: number }>
}

/** 순위 한 줄 — 순번 · 이름 · 건수 · 금액. */
function RankRow({ n, name, sub, count, amount }: { n: number; name: string; sub?: string | null; count: number; amount: number }) {
  return (
    <li className="flex items-center gap-3 border-b border-rule px-4 py-3 last:border-b-0">
      <span className="w-4 shrink-0 text-[13px] font-medium tabular-nums text-gray-500 dark:text-gray-400">{n}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-gray-900 dark:text-white">{name}</span>
        <span className="mt-1 block truncate text-[13px] text-gray-500 dark:text-gray-400">{sub ? `${sub} · ` : ''}{formatNumber(count)}건</span>
      </span>
      <span className="shrink-0 text-[15px] font-medium tabular-nums text-gray-900 dark:text-white">{formatPrice(amount)}</span>
    </li>
  )
}

export default function InfluencerAnalyticsPage() {
  const { data = null, isLoading, refetch } = useApiQuery<Analytics | null>(
    ['influencer', 'analytics'],
    '/api/influencer-settlement/analytics',
    { select: (raw) => ((raw as { success?: boolean; data?: Analytics })?.success ? ((raw as { data: Analytics }).data) : null) },
  )

  if (isLoading) return <BrandLoader fullScreen />  // 🎯 2026-07-18 로딩 단일화

  const max = Math.max(...(data?.daily ?? []).map((d) => d.amt), 1)
  const earned = data ? data.summary.total - data.summary.clawed_back : 0

  return (
    <div className={`${SUB_PAGE_CLS} pb-20`}>
      <SEO title="소개 성과표 - 유어딜" description="소개로 팔린 이용권과 매장별 소개비" url="/influencer/analytics" />
      <SubPageHeader title="성과표" fallback="/influencer/settlement" />

      {!data ? (
        <ListLoadError className="px-5 py-20" onRetry={() => { void refetch() }} />
      ) : data.summary.total_attributions === 0 ? (
        <p className="px-5 py-20 text-center text-[13px] text-gray-500 dark:text-gray-400">아직 팔린 이용권이 없어요</p>
      ) : (
        <main className="ur-content-narrow mx-auto pt-4">
          <section className="px-4">
            <p className="text-[13px] text-gray-500 dark:text-gray-400">지금까지 소개비 · 환불 제외</p>
            <p className="mt-1 text-[28px] font-bold tracking-[-0.02em] tabular-nums text-gray-900 dark:text-white">{formatPrice(earned)}</p>
          </section>

          {data.daily.length > 0 && (
            <div className="mt-8">
              <SectionTitle>최근 30일</SectionTitle>
              <ul className="space-y-2 px-4 pt-2">
                {data.daily.map((d) => (
                  <li key={d.d} className="flex items-center gap-3 text-[13px] tabular-nums">
                    <span className="w-10 shrink-0 text-gray-500 dark:text-gray-400">{d.d.slice(5).replace('-', '.')}</span>
                    <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-wash"><span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (d.amt / max) * 100)}%` }} /></span>
                    <span className="w-20 shrink-0 text-right font-medium text-gray-900 dark:text-white">{formatPrice(d.amt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.top_sellers.length > 0 && (
            <div className="mt-8">
              <SectionTitle>매장별</SectionTitle>
              <ol>{data.top_sellers.map((s, i) => <RankRow key={s.seller_id} n={i + 1} name={s.seller_name || '매장'} count={s.attribution_count} amount={s.total_commission} />)}</ol>
            </div>
          )}

          {data.top_products.length > 0 && (
            <div className="mt-8">
              <SectionTitle>이용권별</SectionTitle>
              <ol>{data.top_products.map((p, i) => <RankRow key={p.product_id} n={i + 1} name={p.product_name || '이용권'} sub={p.restaurant_name} count={p.attribution_count} amount={p.total_commission} />)}</ol>
            </div>
          )}
        </main>
      )}
    </div>
  )
}
