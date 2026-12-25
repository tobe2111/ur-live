import { isPublicCategory } from './life-closed'
import { addYmd, stayDateText } from './stay-day-prices'
export { addYmd }
/**
 * 🏨 숙소 목록(`/stays`) 첫 화면 SSOT (2026-10-19 대표 *"모두 개선해줘"*).
 *
 * 라이브 실측(폰 · 느린 4G · CPU 4배): `/stays` 는 서버 첫 화면이 없어 **약 3초간 로딩 그림만** 보였고
 * 사진은 3.2초에야 출발했다(LCP 3.0~5.2초 — 홈·교환권·상세는 1~2초). 데이터는 HTML 직후 미리 받고 있었지만
 * (`shared/stays-early.ts`) 그릴 React 가 늦었다. 워커가 첫 화면을 그리면 사진이 HTML 직후 출발한다.
 *
 * 이 파일은 **화면(`StaysSearchPage`·`StayCurations`)과 워커(`worker/utils/stays-first-screen.ts`)가
 * 같이 import** 한다 — 치수를 정하는 클래스와 큐레이션 규칙이 두 벌이면 마운트 때 그 차이만큼 튄다
 * (`STAY_HEAD`·`PASS_HEAD` 와 같은 처방). React·라우터·아이콘을 import 하지 않는다(워커 번들).
 */

/** 검색 결과 한 줄(서버 `/api/group-buy/stays/search` 응답 원소의 부분집합). */
export interface StaySearchItem {
  id: number
  name: string
  image_url?: string
  property_type?: string
  star_rating?: number | null
  region_sido?: string
  region_sigungu?: string
  /** 📍 카드 지역 표기의 진실은 이쪽이다 — 라이브 50건 중 12건은 `region_*` 과 주소가 다르다(`shared/stay-address.ts`). */
  address?: string | null
  amenities?: string | null
  price_from?: number | null
  /** 기본 1박 값과 그 정가 — `stayListPrice` 로만 읽는다. */
  price?: number | null
  original_price?: number | null
  max_guests?: number | null
  avg_rating?: number | null
  review_count?: number
  /** 카드 대표색 — 서버가 이미 아는 값. 비어 있을 때만 카드가 뽑아 보고한다. */
  dominant_color?: string | null
  /** 지금 실제로 예약되는 입점 숙소면 1 (견본은 0) */
  bookable?: number | null
  /** 🗓️ 고른 날엔 찼고, 같은 박수로 비는 가장 가까운 체크인 날(서버 `nearest`). 있으면 이 줄은 '고른 날의 결과' 가 아니다. */
  next_check_in?: string | null
}

/** 🔒 치수를 정하는 클래스 — 화면과 워커가 같은 상수를 쓴다(상태 클래스는 각자). */
const ROOT_BG = 'bg-white dark:bg-[#11141C] text-gray-900 dark:text-white'
export const STAYS_LIST = {
  /** 바탕·글자색 — 서버 첫 화면은 이것만(높이 100dvh 를 걸면 아래 로더가 화면 밖으로 밀린다). */
  rootBg: ROOT_BG,
  root: `min-h-[100dvh] ${ROOT_BG} pb-safe-nav`,
  bar: 'sticky top-0 z-30 bg-white/95 dark:bg-[#11141C]/95 backdrop-blur-md border-b border-gray-100 dark:border-[#2C2F35]',
  titleRow: 'ur-content-wide px-5 lg:px-8 py-3 flex items-center gap-3',
  back: 'text-[15px] font-bold',
  h1: 'text-[15px] font-bold flex-1 flex items-center gap-2',
  filterBtn: 'p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.06]',
  chipRow: 'ur-content-wide px-5 lg:px-8 pb-2 flex gap-2 overflow-x-auto scrollbar-hide',
  chip: 'shrink-0 flex items-center gap-1 px-4 py-2 rounded-full text-[12px] font-medium whitespace-nowrap transition-all',
  chipOn: 'bg-brand text-white',
  chipOff: 'bg-white dark:bg-[#1D1F29] text-brand-text shadow-lift',
  quickRow: 'ur-content-wide px-5 lg:px-8 pb-3 flex gap-2 overflow-x-auto scrollbar-hide',
  quick: 'flex items-center gap-2 px-3 py-2 bg-gray-100 dark:bg-white/[0.06] rounded-full text-[12px] whitespace-nowrap',
  results: 'ur-content-wide px-5 lg:px-8 py-4',
  curations: 'space-y-8 pb-2',
  /** 고른 날이 찼다는 한 줄(가까운 빈 날 줄 위). */
  full: 'mb-5 text-[15px] text-gray-500 dark:text-gray-400',
  rowTitle: 'text-[16px] sm:text-[16px] font-bold tracking-tight text-gray-900 dark:text-white',
  // 📏 2026-12-22 `scroll-px-4`: 자석 스크롤은 줄의 안쪽 여백(px-4)을 모르고 첫 장을 상자 끝에 붙인다. 그래서 줄이 처음부터 16px
  //   밀린 채 떠서 사진(4px)과 제목(24px)의 시작선이 어긋났다. 제목의 `px-1` 도 같이 뺐다(둘 다 20px).
  // 🩸 2026-11-09 대표 *"이곳과 비슷한 스테이 부분에 상하 스크롤이 잘 안돼"* — `overflow-x-auto` 만 주면 CSS 가 세로도 auto 로 만든다.
  //   카드 움직임(떠오름·기울기)으로 줄이 조금만 높아져도 그 줄이 **세로 스크롤 상자**가 되어, 위아래로 민 손가락이 줄 안에 갇혔다.
  //   세로는 막고(`overflow-y-hidden`) 손가락의 세로 이동은 페이지로 넘긴다(`touch-pan-x touch-pan-y`).
  row: 'mt-3 flex gap-3 overflow-x-auto overflow-y-hidden touch-pan-x touch-pan-y scrollbar-hide snap-x snap-mandatory scroll-px-4 lg:scroll-px-0 -mx-4 px-4 lg:mx-0 lg:px-0',
  cell: 'shrink-0 snap-start w-[68%] sm:w-[42%] lg:w-[28%] xl:w-[23%]',
  /** 🏨 2026-12-23 한 곳뿐인 줄: 카드는 그대로, 폭만 넓게. 폰은 화면 폭, PC 는 사진 옆에 글. 옆이 텅 비어 보이던 자리다. */
  cellSolo: 'w-full lg:w-[760px] lg:[&>a]:flex-row lg:[&>a]:gap-6 lg:[&>a>*:first-child]:min-w-[440px]',
} as const

/**
 * 상단 카테고리 칩 글자 — 화면은 `MAP_VOUCHER_DEFS`(아이콘 포함이라 워커가 못 읽는다)의 한국어 값을 그린다.
 * 시험이 그 표·한국어 번역과 대조한다(두 벌이 갈리면 칩 폭이 달라진다).
 */
export const STAYS_CHIPS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'all', label: '전체' },
  { key: 'meal_voucher', label: '식사' },
  { key: 'beauty_voucher', label: '미용' },
  { key: 'stay_voucher', label: '숙소' },
  { key: 'home_voucher', label: '생활' },
  { key: 'etc_voucher', label: '기타' },
].filter((c) => isPublicCategory(c.key)) // 🚧 생활 닫힘

/** 아이콘 자리 크기(px) — 서버는 아이콘(SVG)을 안 그리고 **같은 크기의 빈 칸**만 세운다(두 벌 금지). */
export const STAYS_ICON = { title: 17, chip: 15, quick: 12, filter: 16 } as const

/** 한 곳뿐인 줄의 사진 폭(px). 보통 카드 폭(200)으로 받으면 넓힌 자리에서 흐리다. */
export const STAY_SOLO_IMG_W = 440
/** 이 줄의 칸 모양 — 화면과 워커가 같이 쓴다. */
export const stayCellClass = (n: number): string => (n === 1 ? STAYS_LIST.cellSolo : STAYS_LIST.cell)

/** 한 곳뿐이고 그 한 곳이 이미 맨 위 줄에 크게 떠 있으면 아래 '전체 숙소' 는 같은 카드를 되풀이할 뿐이다. */
export const onlyOneShown = (items: StaySearchItem[]): boolean => items.length === 1 && Number(items[0].bookable) === 1

/** 카드 상세 링크 — 날짜·인원을 반드시 이어 보낸다(빠지면 상세가 오늘 날짜로 다시 잡아 요금이 달라진다). */
export function stayCardHref(id: number | string, checkIn: string, checkOut: string, guests: number): string {
  return `/stays/${id}?check_in=${checkIn}&check_out=${checkOut}&guests=${guests}`
}

/** 빠른 필터 날짜 칩 글자 — `12.23 ~ 12.24, N박`. */
export function stayDateChipLabel(checkIn: string, checkOut: string): string {
  const nights = Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000))
  return `${checkIn.slice(5).replace('-', '.')} ~ ${checkOut.slice(5).replace('-', '.')}, ${nights}박`
}

/** 가까운 빈 날의 숙소를 날짜별 줄로. 큐레이션 줄과 같은 모양이라 카드·서버 첫 화면을 그대로 쓴다. */
export function buildNextOpenRows(items: StaySearchItem[], nights: number): StayCurationRow[] {
  const by = new Map<string, StaySearchItem[]>()
  for (const s of items) if (s.next_check_in) by.set(s.next_check_in, [...(by.get(s.next_check_in) || []), s])
  return [...by].map(([ymd, list]) => ({ key: ymd, title: `${stayDateText(ymd)}부터 ${nights}박 예약돼요`, items: list, checkIn: ymd }))
}
export const stayNights = (checkIn: string, checkOut: string): number => Math.max(1, Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86400000))
/** 빈 날을 제안하기 전에 왜 그런지 한 줄. */
export const staysFullText = (checkIn: string): string => `${stayDateText(checkIn)}은 예약이 모두 찼어요`

const MIN_PER_ROW = 3
const MAX_PER_ROW = 10
const BOOKABLE_ROW = 'bookable'

export interface StayCurationRow {
  key: string
  title: string
  items: StaySearchItem[]
  /** 이 줄 카드가 여는 체크인 날. 없으면 고른 날. */
  checkIn?: string
}

/**
 * 🏨 2026-09-24 (대표 문서 ④) 큐레이션 줄 — 가격·지역·평점으로 묶고, 3개 미만 줄은 내지 않는다
 * (한두 장짜리 줄은 "큐레이션" 이 아니라 빈자리다).
 */
export function buildStayCurations(items: StaySearchItem[]): StayCurationRow[] {
  // 🏨 2026-12-22 (대표 "응 모두 고쳐서 배포하고"): 지금 실제로 예약되는 입점 숙소를 맨 앞 줄로. 한 곳뿐이어도 낸다(아래 3곳 규칙의 예외).
  //   종전엔 견본 줄 셋을 지나야 처음 나왔다. 아래 줄에서는 빼서 같은 숙소가 두 번 보이지 않게 한다.
  const bookable = items.filter(s => Number(s.bookable) === 1)
  const rest = items.filter(s => Number(s.bookable) !== 1)
  const rows: StayCurationRow[] = [
    { key: BOOKABLE_ROW, title: '날짜만 고르면 바로 예약', items: bookable },
    { key: 'under-100k', title: '10만원 아래로 떠나는 하룻밤', items: rest.filter(s => (s.price_from ?? 0) > 0 && (s.price_from as number) < 100000) },
    { key: 'gangwon', title: '강원, 바다와 산 사이', items: rest.filter(s => s.region_sido === '강원') },
    { key: 'city', title: '서울과 부산, 도심에서 묵기', items: rest.filter(s => s.region_sido === '서울' || s.region_sido === '부산') },
    { key: 'rated', title: '다녀온 사람들이 별을 많이 준 곳', items: rest.filter(s => (s.review_count ?? 0) > 0 && (s.avg_rating ?? 0) >= 4.5) },
  ]
  return rows
    .map(r => ({ ...r, items: r.items.slice(0, MAX_PER_ROW) }))
    .filter(r => r.items.length >= (r.key === BOOKABLE_ROW ? 1 : MIN_PER_ROW))
}
