/**
 * 📊 상권 리포트(`/area-report`, `/area-report/:지역`)의 모양·문구 한 벌 (2026-12-23 대표 "응 모두 해줘").
 *   앱 화면(`AreaReportPage`)과 서버 첫 화면(`area-report-first-screen`)이 같이 읽는다. 한쪽만 고치면 앱이 붙는 순간 글자가 움직인다.
 */
import { openingKind } from './opening-kind'

export interface AreaRecent { biz_name: string; category: string | null; uptae: string | null; addr_road: string | null; apv_perm_ymd: string | null }
export interface AreaResp {
  success: boolean; region?: string
  totals?: { opened_90d: number }
  byCategory?: Array<{ k: string; opened_90d: number }>; recent?: AreaRecent[]; regions: Array<{ k: string; n: number }>
}

export const AREA_PATH_RE = /^\/area-report(?:\/([^/]+))?\/?$/
/** 주소 → 지역 이름. 목록이면 '', 상권 리포트가 아니거나 글자가 깨졌으면 null. */
export function areaOf(pathname: string): string | null {
  const m = AREA_PATH_RE.exec(pathname)
  if (!m) return null
  try { return m[1] ? decodeURIComponent(m[1]).trim() : '' } catch { return null }
}
/** 화면의 요청과 글자까지 같아야 한다(엣지 캐시 열쇠). */
export const areaSeedPath = (region: string): string => `/api/public/area-report${region ? `?region=${encodeURIComponent(region)}` : ''}`

export const AREA_COPY = {
  sub: '최근 90일 동안 새로 문을 연 식당·카페·미용 가게를 지역별로 보여 드립니다. 공공 인허가 데이터 기반이고 무료입니다.',
  /** 지역을 아직 안 골랐을 때 목록의 머리. 종전엔 "위에서 고르면 나옵니다" 한 줄뿐이라 화면이 비어 보였다(2026-12-24). */
  pick: '지역별 새로 연 가게',
  none: '최근 90일 안에 새로 연 가게가 아직 없어요.',
  total: '최근 90일, 새로 연 가게 ',
  recent: '최근 개업',
} as const
export const areaTitle = (region: string): string => (region ? `${region} 상권 리포트` : '우리 동네 상권 리포트')
/** 언제까지 모은 자료인지. 수집이 밀리면 "최근 90일" 만으로는 사실과 다르게 읽힌다(2026-12-23 서울이 두 달 전 자료였다). */
export const areaAsOf = (d: AreaResp): string => { const y = ymdDots(d.recent?.[0]?.apv_perm_ymd ?? null); return y ? `${y}까지 모은 자료예요.` : '' }
export const AREA_KIND_LABEL: Record<string, string> = { 일반음식점: '식당', 휴게음식점: '카페·간식', 미용업: '미용' }

export const AREA_CLS = {
  page: 'min-h-[100dvh] bg-warm',
  wrap: 'ur-content-medium px-5 lg:px-8 py-6',
  h1: 'text-[16px] lg:text-[20px] font-semibold text-gray-900 dark:text-white',
  sub: 'mt-1 text-[15px] text-gray-500 dark:text-gray-400',
  /** 칩 36px + pb-1 = 40px. 자리 예약(`chipsHold`)과 같은 높이여야 한다. */
  chips: 'mt-5 flex gap-2 overflow-x-auto pb-1',
  chipsHold: 'mt-5 h-10',
  chip: 'shrink-0 px-3 py-2 rounded-full text-[12px] font-medium border',
  chipOn: 'bg-brand text-white border-brand dark:border-white',
  chipOff: 'bg-surface text-ink-soft border-line',
  pick: 'mt-8 text-[16px] font-semibold text-ink',
  pickList: 'mt-2 grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8',
  pickRow: 'flex w-full items-center justify-between min-h-[48px] border-b border-rule text-left text-[15px]',
  total: 'mt-8 text-[20px] font-bold text-ink',
  totalNum: 'text-brand-text tabular-nums',
  asOf: 'mt-1 text-[13px] text-gray-500 dark:text-gray-400',
  dl: 'mt-3 divide-y divide-rule',
  row: 'flex items-center justify-between py-3 text-[15px]',
  dt: 'text-ink',
  dd: 'font-medium text-ink tabular-nums',
  recentBox: 'mt-5',
  recentH2: 'text-[15px] font-bold text-gray-900 dark:text-white',
  recentUl: 'mt-2 space-y-2',
  recentLi: 'text-[12px] text-gray-600 dark:text-gray-300',
  recentName: 'font-medium text-gray-900 dark:text-white',
  recentMeta: 'text-gray-400 dark:text-gray-500',
} as const

export const areaNum = (n: unknown): string => String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+$)/g, ',')
const ymdDots = (y: string | null) => (y && y.length === 8 ? `${y.slice(0, 4)}.${y.slice(4, 6)}.${y.slice(6, 8)}` : '')
export const areaRecentMeta = (r: AreaRecent): string => ` · ${[openingKind(r.uptae, r.category), ymdDots(r.apv_perm_ymd)].filter(Boolean).join(' · ')}`

/** 서버가 실은 응답. 다른 지역 것이면 쓰지 않는다. */
export function parseArea(json: string | null | undefined, region: string): AreaResp | null {
  try {
    const r = json ? JSON.parse(json) as AreaResp : null
    return r?.success && Array.isArray(r.regions) && (r.region || '') === region ? r : null
  } catch { return null }
}
