/**
 * 🏨 숙소 상세(`/stays/:id`) 메타 설명 — 서버(`worker/utils/detail-ssr-meta.ts` `buildStayDetailMeta`)와
 * 클라(`pages/StayDetailPage.tsx`)가 **같은 함수**를 쓴다.
 *
 * 🩸 2026-12-12 크롤러 실측(Yeti): 숙소 20쪽의 설명이 평균 74자였다. 소개글이 없는 숙소는
 *   `경기 가평군 펜션 · 1박 …원~` 한 줄로 끝났고, 소개글이 긴 숙소는 `.slice(0, 200)` 으로
 *   **단어 중간에서** 잘렸다. 클라는 `stay.description` 원문을 그대로 넣어 JS 를 돌리는 크롤러와
 *   안 돌리는 크롤러가 서로 다른 설명을 받았다(한 URL 두 값).
 *
 * 문장은 그 화면에 있는 사실만 쓴다: 숙소 이름 · 지역 · 유형 · 객실 최저가 · 평점(후기가 있을 때만,
 * JSON-LD `aggregateRating` 과 같은 조건) · 소개글. 모자라면 화면의 예약 흐름(박수·인원 고르기)을 덧붙인다.
 */
import { clipMetaDescription, padMetaDescription, META_DESC_CLIP } from '../../utils/meta-description-pad'
import { stayRegionShort } from '../stay-address'
import { propertyTypeLabel } from '../stay-property-type'

export interface StayDescSource {
  restaurant_name?: string | null
  name?: string | null
  region_sido?: string | null
  region_sigungu?: string | null
  address?: string | null
  property_type?: string | null
  avg_rating?: number | string | null
  review_count?: number | string | null
  description_full?: string | null
  description?: string | null
}

/** 객실 평일 기본가 중 최저(0·결측 제외). 상세 응답의 `data.rooms` 를 그대로 받는다. */
export function stayFromPrice(rooms: unknown): number {
  if (!Array.isArray(rooms)) return 0
  const v = rooms.map((r) => Number((r as { base_price_weekday?: unknown })?.base_price_weekday) || 0).filter((n) => n > 0)
  return v.length ? Math.min(...v) : 0
}

export const STAY_DESC_PAD = [
  '날짜와 인원을 골라 객실을 예약하고, 결제한 숙소 이용권은 현장에서 바로 씁니다.',
  '객실 요금과 위치, 이용 방법을 한 페이지에서 확인하세요.',
] as const

/** 이미 계산된 값으로 조립한다 — 서버(`buildStayDetailMeta`)는 지역·유형을 제목·JSON-LD 와 같은 변수로 들고 있다. */
export function stayMetaDescriptionCore(
  v: { name: string; region: string; typeLabel: string; rating: number; reviews: number; body: string },
  rooms?: unknown,
): string {
  const name = v.name.trim()
  const where = `${v.region ? `${v.region} ` : ''}${v.typeLabel}.`
  const parts: string[] = [name ? `${name}, ${where}` : where]
  const from = stayFromPrice(rooms)
  if (from > 0) parts.push(`객실 1박 ${from.toLocaleString('ko-KR')}원부터.`)
  if (v.rating > 0 && v.reviews > 0) parts.push(`평점 ${v.rating.toFixed(1)}, 후기 ${v.reviews}개.`)
  const body = v.body.replace(/\s+/g, ' ').trim()
  if (body) parts.push(body)
  return clipMetaDescription(padMetaDescription(parts.join(' '), STAY_DESC_PAD, 110, META_DESC_CLIP), META_DESC_CLIP)
}

/** 상품 행 그대로 — 클라가 쓴다. 지역·유형은 서버와 **같은 함수**(`stayRegionShort`·`propertyTypeLabel`). */
export function stayMetaDescription(p: StayDescSource, rooms?: unknown): string {
  return stayMetaDescriptionCore({
    name: String(p.restaurant_name || p.name || ''),
    region: stayRegionShort(p.region_sido, p.region_sigungu, p.address),
    typeLabel: p.property_type ? propertyTypeLabel(p.property_type) : '숙소',
    rating: Number(p.avg_rating) || 0,
    reviews: Number(p.review_count) || 0,
    body: String(p.description_full || p.description || ''),
  }, rooms)
}
