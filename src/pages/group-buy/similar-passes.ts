/**
 * 🧭 비슷한 이용권 (2026-12-24 대표 "모두 고쳐서 배포") — 상세가 빈 공간으로 끝나던 자리.
 *   같은 종류만, 가까운 순. 지금 살 수 있는 것을 먼저(대표 "데모는 항상 후순위"), 다만 30km 안의 것만 앞세운다.
 *   재료는 '이 가게의 다른 이용권' 이 이미 받는 목록이라 요청이 늘지 않는다.
 */
import { priceDisplay } from '@/shared/price-display'

export interface SimilarPass { id: number; name: string; price: number; original_price?: number | null; image_url?: string | null; discount_pct?: number | null; store?: string | null }
export interface SimilarSource { id: number; name: string; price: number; current_price?: number | null; original_price?: number | null; discount_rate?: number | null; image_url?: string | null; category?: string | null; restaurant_name?: string | null; restaurant_lat?: number | null; restaurant_lng?: number | null; fcfs?: { boost?: boolean } | null }
export const SIMILAR_MAX = 8
const NEAR_KM = 30
/** 줄 세우기에만 쓰는 거리(국내 위도 기준 평면 근사). 지도의 `distanceKm` 을 부르면 상세가 지도 줄 봉투(2KB)를 통째로 받는다. */
const kmBetween = (aLat: number, aLng: number, bLat: number, bLng: number) => Math.hypot((aLat - bLat) * 111, (aLng - bLng) * 89)

export function pickSimilar(list: readonly unknown[], here: { id: number; category?: string | null; lat?: number | null; lng?: number | null }): SimilarPass[] {
  if (!here.category) return []
  return (list as SimilarSource[])
    .filter((p) => p && p.category === here.category && Number(p.id) !== here.id)
    .map((p) => {
      const km = here.lat && here.lng && p.restaurant_lat && p.restaurant_lng ? kmBetween(here.lat, here.lng, p.restaurant_lat, p.restaurant_lng) : 9999
      return { p, km, real: p.fcfs?.boost !== false && km <= NEAR_KM }
    })
    .sort((a, b) => Number(b.real) - Number(a.real) || a.km - b.km)
    .slice(0, SIMILAR_MAX)
    .map(({ p }) => {
      const price = Number(p.current_price ?? p.price)
      return { id: p.id, name: p.name, price, original_price: p.original_price, image_url: p.image_url, store: p.restaurant_name, discount_pct: priceDisplay({ price, original_price: p.original_price, discount_rate: p.discount_rate }).discount }
    })
}
