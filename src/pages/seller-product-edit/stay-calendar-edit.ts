/** 🗓️ 숙소 달력에서 고친 칸 (2026-12-26). 고친 값만 보낸다 — 안 고친 값까지 보내면 막힘·가격·남은 객실이 서로를 덮는다. */
export interface DayEdit { available_count?: number; price_override?: number | null; is_blocked?: boolean }

export function dayPatchBody(date: string, e: DayEdit): DayEdit & { date: string } {
  return {
    date,
    ...(e.available_count !== undefined && { available_count: e.available_count }),
    ...(e.price_override !== undefined && { price_override: e.price_override }),
    ...(e.is_blocked !== undefined && { is_blocked: e.is_blocked }),
  }
}
