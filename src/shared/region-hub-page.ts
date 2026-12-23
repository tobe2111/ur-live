/**
 * 🗺️ 지역 목록(`/region`)의 모양·문구 한 벌 (2026-12-23 대표 "응 모두 해줘").
 *   앱 화면(`RegionIndexPage`)과 서버 첫 화면(`region-hub-first-screen`)이 같이 읽는다. 한쪽만 고치면 앱이 붙는 순간 글자가 움직인다.
 */
import type { SidoStat } from './constants/region-slugs'

export const REGION_HUB_SEED_PATH = '/api/regions'

export const REGION_HUB_COPY = {
  h1: '지역별 이용권·동네딜',
  subEmpty: '지역을 골라 우리 동네 딜을 확인해보세요',
  subTail: ' 딜 진행 중 · 우리 동네를 골라보세요',
  intro: '시/도를 고르면 그 지역에서 지금 진행 중인 이용권과 동네딜을 모아 보여드립니다. 식당·카페·뷰티·숙소를 한 화면에서 비교할 수 있어요.',
  small: '그 밖의 지역',
} as const

export const REGION_HUB_CLS = {
  page: 'bg-warm min-h-[100dvh]',
  wrap: 'max-w-[1600px] mx-auto px-5 lg:px-10 pt-4 lg:pt-6',
  crumbs: 'flex items-center gap-1 text-[12px] text-gray-500 dark:text-gray-400 mb-3',
  crumbLast: 'font-bold text-gray-900 dark:text-white',
  header: 'mb-8',
  h1: 'text-[24px] lg:text-[28px] font-bold tracking-tight text-gray-900 dark:text-white',
  sub: 'mt-2 text-[13px] lg:text-[15px] text-gray-500 dark:text-gray-400',
  subNum: 'text-gray-900 dark:text-white tabular-nums',
  intro: 'mt-2 text-[13px] text-gray-500 dark:text-gray-400 max-w-[42em] leading-relaxed',
  grid: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-8 pb-12',
  h2: 'mb-2 pb-2 border-b border-rule',
  sido: 'inline-flex items-baseline gap-2 text-[15px] font-bold text-gray-900 dark:text-white hover:underline',
  sidoNum: 'text-[12px] font-medium text-gray-400 dark:text-gray-500',
  ul: 'grid grid-cols-2 gap-x-3 gap-y-2',
  gu: 'text-[13px] text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:underline',
  guNum: 'ml-1 text-gray-400 dark:text-gray-500',
  small: 'flex flex-wrap items-center gap-x-5 gap-y-2 pb-12 text-[15px]',
  smallH2: 'text-[13px] text-ink-soft',
  smallLink: 'font-bold text-ink hover:underline',
  smallNum: 'text-[12px] font-medium text-ink-faint',
} as const

/** 시·군·구까지 펼칠 곳과 이름만 한 줄로 모을 곳(2026-12-23 이름만 남고 아래가 비던 것). */
export function splitRegions(regions: SidoStat[]) {
  const has = (r: SidoStat) => r.sigungu.some((s) => s.indexable)
  return { wide: regions.filter(has), small: regions.filter((r) => !has(r)), total: regions.reduce((n, r) => n + r.count, 0) }
}
