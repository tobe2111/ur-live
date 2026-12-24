/**
 * 🎉 새 가게(`/new-openings`) 화면의 모양·문구 한 벌 (2026-12-23 대표 "새 가게 화면도 서버가 먼저 그리게 고쳐줘").
 *   앱 화면(`NewOpeningsPage`)과 서버 첫 화면(`new-openings-first-screen`)이 같이 읽는다. 한쪽만 고치면 앱이 붙는 순간 글자가 움직인다.
 */
import { openingKind } from './opening-kind'

export interface Opening { biz_name: string; category: string | null; uptae: string | null; region: string | null; addr_road: string | null; apv_perm_ymd: string | null }
export interface OpeningsResp { success: boolean; days: number; openings: Opening[]; regions: Array<{ k: string; n: number }> }

/** 화면의 첫 요청과 글자까지 같아야 한다(엣지 캐시 열쇠). */
export const OPENINGS_SEED_PATH = '/api/public/new-openings?days=30&limit=90'
/** 차가운 응답(약 1.2초)이 화면 전체를 붙잡지 않게 하는 마감. 넘으면 제목·소개만 먼저 그린다. */
export const OPENINGS_SEED_DEADLINE_MS = 600

export const OPENINGS_COPY = {
  h1: '우리 동네 새 가게',
  sub: '최근 30일 안에 문을 연 식당, 카페, 뷰티숍',
  /** 맨 아래 작은 글 — 첫 화면에서는 뺐지만 검색엔진이 읽을 설명이라 남긴다(`surface-copy.ts` 와 쌍). */
  about: '우리 동네에 새로 문을 연 식당·카페·뷰티숍을 지역별로 모았습니다. 지역 칩을 눌러 내 동네만 골라 볼 수 있어요. 공공 인허가 데이터 기반이라 매일 자동 갱신됩니다.',
  source: '출처는 지방행정 인허가 공공데이터입니다. 상호·업종·주소 등 공개 정보만 표시합니다.',
  all: '전체',
} as const

export const OPENINGS_CLS = {
  page: 'min-h-[100dvh] bg-warm',
  wrap: 'ur-content-wide px-5 lg:px-8 py-6',
  h1: 'text-[20px] lg:text-[24px] font-bold text-gray-900 dark:text-white',
  sub: 'mt-1 text-[15px] text-gray-500 dark:text-gray-400',
  /** 칩 36px + pb-1 = 40px. 자리 예약(`chipsHold`)과 같은 높이여야 한다. */
  chips: 'mt-5 flex gap-2 overflow-x-auto pb-1',
  chipsHold: 'mt-5 h-10',
  chip: 'shrink-0 px-3 py-2 rounded-full text-[12px] font-medium border',
  chipOn: 'bg-brand text-white border-brand dark:border-white',
  chipOff: 'bg-surface text-ink-soft border-line',
  list: 'mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 sm:gap-x-8',
  card: 'border-b border-rule py-4',
  row: 'flex items-start justify-between gap-2',
  name: 'text-[15px] font-medium text-gray-900 dark:text-white truncate',
  meta: 'mt-1 text-[12px] text-gray-500 dark:text-gray-400 truncate',
  addr: 'mt-1 text-[12px] text-gray-400 dark:text-gray-500 truncate',
  day: 'shrink-0 text-[13px]',
  dayNew: 'font-medium text-brand-text',
  dayOld: 'text-ink-soft',
} as const

export const openingMeta = (o: Pick<Opening, 'region' | 'uptae' | 'category'>) => [o.region, openingKind(o.uptae, o.category)].filter(Boolean).join(' · ')
/** 문 연 지 며칠. 하루 안이면 '오늘', 날짜를 모르면 '새로'. (종전 'D+2' 는 만든 사람의 말이라 손님이 못 읽는다.) */
export function openingDay(ymd: string | null, now = Date.now()): string {
  if (!ymd || ymd.length !== 8) return '새로'
  const n = Math.max(0, Math.floor((now - Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8))) / 86400_000))
  return n < 1 ? '오늘' : `${n}일 전`
}
export function parseOpenings(json: string | null | undefined): OpeningsResp | null {
  try {
    const r = json ? JSON.parse(json) as OpeningsResp : null
    return r?.success && Array.isArray(r.openings) && Array.isArray(r.regions) ? r : null
  } catch { return null }
}
