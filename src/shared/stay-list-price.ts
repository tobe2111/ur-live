/**
 * 🏷️ 숙소 정가 (2026-12-23 대표 "할인 모습이 안나오네?")
 *
 * 정가(`products.original_price`)는 **기본 1박 값(`products.price`)에 붙은 값**이다. 그래서 고른 날이 전부 그 값일 때만
 * 정가를 말한다. 주말·연휴 요금(예: 270,000원)에는 사장님이 적은 정가가 없다 — 할인율을 옮겨 붙이면 없는 정가를 지어내는 것이다.
 */
export interface StayPriceRef { price?: number | null; original_price?: number | null }

export function stayListPrice(total: number | null | undefined, nights: number, ref: StayPriceRef | null | undefined): number | null {
  const base = Number(ref?.price) || 0
  const list = Number(ref?.original_price) || 0
  if (!total || nights < 1 || base <= 0 || list <= base || Number(total) !== base * nights) return null
  return list * nights
}

/** 할인율(%) — 정가가 없으면 0. */
export const stayOffPct = (total: number, list: number | null): number => (list && list > total ? Math.round((1 - total / list) * 100) : 0)
