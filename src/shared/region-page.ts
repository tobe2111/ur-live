/**
 * 🗺️ 지역 착지(`/region/:sido[/:sigungu]`) 머리의 **모양 SSOT** — 화면(`pages/region/RegionPage.tsx`)과 워커 첫 화면
 * (`worker/utils/region-first-screen.ts`)이 같은 칩·문구·클래스·숫자 계산을 쓴다(2026-11-08 대표 *"계속 최적화"*).
 * 두 벌이면 마운트 때 첫 화면이 튄다. React·아이콘을 import 하지 않는다(워커 번들).
 */
import { isPublicCategory } from './life-closed'
import type { RegionRef, SidoStat } from './constants/region-slugs'

const ALL_REGION_CATEGORY_CHIPS = [
  { key: 'all', label: '전체' },
  { key: 'meal_voucher', label: '식사' },
  { key: 'beauty_voucher', label: '미용' },
  { key: 'stay_voucher', label: '숙소' },
  { key: 'home_voucher', label: '생활' },
  { key: 'etc_voucher', label: '기타' },
] as const
export type RegionCategoryKey = typeof ALL_REGION_CATEGORY_CHIPS[number]['key']
/** 🚧 생활이 닫힌 동안(`life-closed.ts`) 그 칩을 뺀다. */
export const REGION_CATEGORY_CHIPS: ReadonlyArray<{ key: RegionCategoryKey; label: string }> = ALL_REGION_CATEGORY_CHIPS.filter((c) => isPublicCategory(c.key))

/** 이 지역의 진행 중 딜 수 — 통계가 아직 없으면 0(화면과 같은 계산). */
export function regionDealCount(regions: readonly SidoStat[], ref: RegionRef): number {
  const s = regions.find(r => r.sido === ref.sido)
  return ref.sigungu ? (s?.sigungu.find(g => g.sigungu === ref.sigungu)?.count ?? 0) : (s?.count ?? 0)
}

export const REGION_COPY = {
  subSuffix: ' · 온라인 결제 후 매장에서 바로 사용',
  empty: '아직 이 지역에 진행 중인 딜이 없어요. 다른 지역을 둘러보세요.',
  map: '지도에서 보기',
} as const

export const REGION_CLS = {
  page: 'bg-white dark:bg-[#11141C] min-h-[100dvh]',
  wrap: 'max-w-[1600px] mx-auto px-5 lg:px-10 pt-4 lg:pt-6',
  crumbs: 'flex items-center gap-1 text-[12px] text-gray-500 dark:text-gray-400 mb-3 flex-wrap',
  crumb: 'inline-flex items-center gap-1',
  crumbLast: 'font-bold text-gray-900 dark:text-white',
  crumbLink: 'hover:underline',
  header: 'mb-5',
  h1: 'text-[24px] lg:text-[28px] font-bold tracking-tight text-gray-900 dark:text-white',
  sub: 'mt-2 text-[13px] lg:text-[15px] text-gray-500 dark:text-gray-400',
  subNum: 'text-gray-900 dark:text-white',
  chips: 'flex items-center gap-2 mb-5 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-hide',
  chipBase: 'shrink-0 px-4 py-2 rounded-full text-[13px] font-medium border transition-colors',
  chipOn: 'bg-brand text-white border-brand',
  chipOff: 'bg-white dark:bg-transparent text-gray-600 dark:text-gray-300 border-gray-200 dark:border-[#2C2F35] hover:bg-gray-50 dark:hover:bg-white/[0.04]',
  mapLink: 'shrink-0 ml-auto inline-flex items-center gap-1 px-4 py-2 rounded-full text-[13px] font-medium border border-line text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors',
} as const

/**
 * 🔎 지역 페이지 메타 설명 (2026-12-12 크롤러 실측 — `/region/*` 32쪽이 59자 안팎이었다).
 * 서버 메타(`worker/utils/surface-ssr-meta.ts`)와 클라 `RegionPage` 가 같은 함수를 쓴다.
 * 문장은 그 화면에 실제로 있는 것만 말한다: 종류 칩 · `지도에서 보기` 링크 · `{시도}의 다른 지역` 목록.
 * ⚠️ 딜 개수는 여기 넣지 않는다 — 서버는 요약(KV, 묶음 상한 있음)만 알아 정확한 수를 모른다.
 *    클라는 `/api/regions` 의 정확한 수를 따로 덧붙인다.
 * ⚙️ 이 파일에 두는 이유: `constants/region-slugs` 는 홈 피드·지역 타일이 쓰는 공용 상수라 모든 첫 화면에 실린다.
 *    여기는 지역 화면 묶음에만 실린다(`check-exec-cost`·`check-surface-budgets`).
 */
export function regionMetaDescription(label: string): string {
  return `${label}의 식당·카페·뷰티·숙박 이용권을 할인가로. 온라인에서 사고 매장에서 QR·PIN으로 바로 사용하세요. 종류별로 골라 보고, 지도에서 ${label} 매장을 찾거나 이웃 지역 딜도 둘러보세요.`
}
