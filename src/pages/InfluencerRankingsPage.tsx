/**
 * 🏅 소개 순위 (`/influencer/rankings`) — 로그인 없이 보이는 공개 화면.
 *
 * 이름은 소개자 프로필을 **직접 공개**하고 정산 정보에서 순위 공개를 끄지 않은 사람만 나온다. 받은 금액은 누구 것도 안 보인다.
 * 🧹 2026-12-22: 종전엔 이름 자리에 **회원 번호**가, 옆에는 그 사람이 받은 금액이 로그인 없이 보였다. 그라디언트 머리줄 · 메달
 *   이모지 · 지역 탭 11개(라이브 데이터 0)도 걷고, 지역·기간을 고르는 칸 둘만 남겼다.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import SEO from '@/components/SEO'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import { Select } from '@/components/ui/select'
import SubPageHeader, { SUB_PAGE_CLS } from '@/components/ui/sub-page-header'
import { ListLoadError } from '@/components/ui/list-load-error'
import BrandLoader from '@/components/brand/BrandLoader'
import { formatNumber } from '@/utils/format'

interface Ranked { rank: number; handle: string | null; display_name: string; attribution_count: number; seller_count: number }

const REGIONS = [
  { key: 'all', label: '전국' },
  { key: 'seoul', label: '서울' },
  { key: 'gyeonggi', label: '경기' },
  { key: 'incheon', label: '인천' },
  { key: 'busan', label: '부산' },
  { key: 'daegu', label: '대구' },
] as const

const selectCls = 'h-11 w-full rounded-xl bg-wash px-3 text-[15px] text-gray-900 dark:text-white'

export default function InfluencerRankingsPage() {
  const [region, setRegion] = useState('all')
  const [period, setPeriod] = useState<'month' | 'all'>('month')

  const { data: list = [], isLoading, isError, refetch } = useApiQuery<Ranked[]>(
    ['influencer-rankings', region, period],
    '/api/influencer-rankings',
    { params: { region, period }, select: (raw) => ((raw as { success?: boolean; data?: Ranked[] })?.success ? ((raw as { data: Ranked[] }).data || []) : []) },
  )

  return (
    <div className={`${SUB_PAGE_CLS} pb-20`}>
      <SEO title={CONSUMER_SURFACE_SEO['/influencer/rankings'].title} description={CONSUMER_SURFACE_SEO['/influencer/rankings'].description} url="/influencer/rankings" />
      <SubPageHeader title="소개 순위" fallback="/influencer" />

      <main className="ur-content-narrow mx-auto pt-2">
        <div className="grid grid-cols-2 gap-2 px-4">
          <Select value={region} onChange={(e) => setRegion(e.target.value)} aria-label="지역" className={selectCls}>
            {REGIONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </Select>
          <Select value={period} onChange={(e) => setPeriod(e.target.value as 'month' | 'all')} aria-label="기간" className={selectCls}>
            <option value="month">이번 달</option>
            <option value="all">전체 기간</option>
          </Select>
        </div>

        {isLoading ? (
          <div className="py-20"><BrandLoader /></div>
        ) : isError ? (
          <ListLoadError className="py-20" onRetry={() => { void refetch() }} />
        ) : list.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-[15px] text-gray-500 dark:text-gray-400">{period === 'month' ? '이번 달은 아직 순위가 없어요' : '아직 순위가 없어요'}</p>
            <Link to="/influencer" className="mt-5 inline-flex items-center min-h-[44px] px-5 rounded-xl bg-brand text-white text-[15px] font-medium">소개 시작하는 법 보기</Link>
          </div>
        ) : (
          <ol className="mt-3">
            {list.map((r) => {
              const row = (
                <>
                  <span className={`w-6 shrink-0 text-[15px] font-bold tabular-nums ${r.rank === 1 ? 'text-brand-text' : 'text-gray-500 dark:text-gray-400'}`}>{r.rank}</span>
                  <span className={`min-w-0 flex-1 truncate text-[15px] font-medium ${r.handle ? 'text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>{r.display_name}</span>
                  <span className="shrink-0 text-[13px] tabular-nums text-gray-500 dark:text-gray-400">매장 {formatNumber(r.seller_count)}곳 · {formatNumber(r.attribution_count)}건</span>
                </>
              )
              const cls = 'flex min-h-[56px] items-center gap-3 border-b border-rule px-4 py-2'
              return <li key={r.rank}>{r.handle ? <Link to={`/u/${r.handle}`} className={cls}>{row}</Link> : <div className={cls}>{row}</div>}</li>
            })}
          </ol>
        )}
      </main>
    </div>
  )
}
