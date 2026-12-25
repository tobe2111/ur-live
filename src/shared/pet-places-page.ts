/**
 * 🐶 부산 애견 동반 안내(`/pet/busan`)의 모양·문구 한 벌 (2026-12-23 대표 "응 만들어줘").
 *   앱 화면(`PetBusanPage`)과 서버 첫 화면(`pet-places-first-screen`)이 같이 읽는다. 한쪽만 고치면 앱이 붙는 순간 글자가 움직인다.
 *   장소는 한국관광공사 반려동물 동반여행 서비스(data.go.kr 15135102), 살 수 있는 것은 우리 이용권이다.
 */
export const PET_BUSAN_PATH = '/pet/busan'
/** 화면의 첫 요청과 글자까지 같아야 한다(엣지 캐시 열쇠). */
export const PET_SEED_PATH = '/api/public/pet-places?area=busan'
/** 장소가 이보다 적으면 검색에 내보내지 않는다(빈 안내 화면이 색인되지 않게). 사이트맵도 같은 값을 본다. */
export const PET_INDEX_MIN = 5

/** 관광공사 관광타입 가운데 싣는 것. 숙박(32)은 영업신고를 확인하지 않은 곳을 소개하게 되므로, 축제(15)는 날짜가 지나므로 뺀다. */
export const PET_KINDS: Readonly<Record<string, string>> = { '12': '관광지', '14': '문화시설', '28': '레포츠', '38': '쇼핑', '39': '음식점' }

export interface PetPlace { id: string; name: string; kind: string; gu: string | null; addr: string | null; lat: number | null; lng: number | null; scope: string | null; animals: string | null; need: string | null; etc: string | null; img?: string | null }
/** 공용 딜 카드(`GroupBuyFeedCard` · 서버 `cardHtml`)가 읽는 칸 이름 그대로. */
export interface PetDeal { id: number; name: string; category: string; price: number; original_price: number | null; image_url: string | null; restaurant_name: string | null; restaurant_address: string | null }
export interface PetPlacesResp { success: boolean; total: number; places: PetPlace[]; gus: Array<{ k: string; n: number }>; deals: PetDeal[]; state?: string }

export const PET_COPY = {
  h1: '부산에서 강아지와 갈 만한 곳',
  sub: '반려견과 함께 들어갈 수 있는 부산의 관광지·카페·식당을 구별로 모았습니다.',
  intro: '몸무게 제한이나 실내 입장처럼 장소마다 다른 동반 조건을 같이 적었어요. 조건은 바뀔 수 있으니 가기 전에 한 번 더 확인해 주세요.',
  deals: '유어딜에서 바로 예약·구매',
  places: '함께 갈 수 있는 곳',
  all: '전체',
  map: '지도 보기',
  /** 장소가 0곳인 동안의 한 줄(2026-12-25). 못 보여 주는 목록을 약속하지 않고, 있는 이용권만 말한다. */
  subDealsOnly: '반려견과 함께 묵거나 쉴 수 있는 부산 이용권을 모았습니다.',
  empty: '이 구에는 아직 안내할 곳이 없어요.',
  source: '장소 정보와 사진의 출처는 한국관광공사 반려동물 동반여행 서비스입니다.',
} as const

export const PET_CLS = {
  page: 'min-h-[100dvh] bg-warm',
  wrap: 'ur-content-wide px-5 lg:px-8 py-6',
  h1: 'text-[20px] lg:text-[24px] font-semibold text-gray-900 dark:text-white',
  sub: 'mt-1 text-[15px] text-gray-600 dark:text-gray-300',
  intro: 'mt-2 text-[13px] text-gray-500 dark:text-gray-400 max-w-[42em] leading-relaxed',
  h2: 'mt-8 text-[16px] font-semibold text-gray-900 dark:text-white',
  /** 딜 격자 자체는 홈·지역과 같은 `FEED_PC_GRID`. 여기는 제목과의 간격만. */
  deals: 'mt-3',
  /** 칩 36px + pb-1 = 40px. 자리 예약(`chipsHold`)과 같은 높이여야 한다. */
  chips: 'mt-3 flex gap-2 overflow-x-auto pb-1',
  chipsHold: 'mt-3 h-10',
  chip: 'shrink-0 px-3 py-2 rounded-full text-[12px] font-medium border',
  chipOn: 'bg-brand text-white border-brand',
  chipOff: 'bg-surface text-ink-soft border-line',
  list: 'mt-2 grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8',
  row: 'flex items-start justify-between gap-4 py-4 border-b border-rule',
  rowBody: 'min-w-0',
  name: 'text-[15px] font-medium text-gray-900 dark:text-white',
  meta: 'mt-1 text-[12px] text-gray-500 dark:text-gray-400',
  cond: 'mt-1 text-[13px] text-gray-700 dark:text-gray-200 leading-relaxed',
  map: 'mt-1 inline-block py-1 text-[13px] font-medium text-brand',
  /** 사진은 오른쪽에 둔다. 없는 곳이 섞여도 글자 왼쪽 줄이 안 흔들린다. 크기가 정해져 있어 늦게 와도 안 밀린다. */
  img: 'w-20 h-20 shrink-0 rounded-lg object-cover bg-wash',
  empty: 'mt-4 text-[15px] text-gray-500 dark:text-gray-400',
  source: 'mt-8 text-[12px] text-gray-500 dark:text-gray-400',
} as const

/** 장소가 한 곳도 없는가(구 칩으로 고른 결과가 0건인 것과 다르다). 그러면 장소 구역·안내문·출처를 통째로 숨긴다. **못 읽었으면 아니다.** */
export const petNoPlaces = (r: PetPlacesResp | null): boolean => !!r && Number(r.total || 0) === 0 && r.places.length === 0
export const petMeta = (p: PetPlace): string => [p.gu, p.kind].filter(Boolean).join(' · ')
/** 동반 조건 두 줄까지. 관광공사가 비워 둔 칸은 지어내지 않고 뺀다. */
export function petConditions(p: PetPlace): string[] {
  const first = [p.scope, p.animals].filter(Boolean).join(', ')
  const second = p.need ? `준비: ${p.need}` : p.etc || ''
  return [first, second].filter(Boolean)
}
/** 카카오맵. 좌표가 없으면 이름과 주소로 찾는다. */
export function petMapHref(p: PetPlace): string {
  if (p.lat && p.lng) return `https://map.kakao.com/link/map/${encodeURIComponent(p.name.replace(/,/g, ' '))},${p.lat},${p.lng}`
  return `https://map.kakao.com/link/search/${encodeURIComponent([p.addr, p.name].filter(Boolean).join(' '))}`
}
export function parsePetPlaces(json: string | null | undefined): PetPlacesResp | null {
  try {
    const r = json ? JSON.parse(json) as PetPlacesResp : null
    return r?.success && Array.isArray(r.places) && Array.isArray(r.gus) && Array.isArray(r.deals) ? r : null
  } catch { return null }
}
/** 검색에서 빼야 하는가. **못 읽었으면 빼지 않는다**(부재는 얇음이 아니다). */
export const petThin = (r: PetPlacesResp | null): boolean => !!r && Number(r.total || 0) < PET_INDEX_MIN
export const petThinPath = (pathname: string, seedJson: string | null | undefined): boolean => pathname.replace(/\/+$/, '') === PET_BUSAN_PATH && petThin(parsePetPlaces(seedJson))
