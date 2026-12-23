/**
 * ⏳ 남은 기간 — 지갑의 줄(`WalletRow`) · 지갑 위 만료 임박 줄(`ExpiryNotice`) · 마이의 '내 이용권' 줄이 **같은 값**을 쓴다.
 *   둘이 갈리면 마이에선 "오늘까지" 라는데 지갑은 회색인 화면이 된다. 화면 부품 없이 따로 둔 건 마이가 지갑 묶음을 안 받게 하려는 것이다.
 */
import { safeDate } from '@/utils/safe-date'

/** 🔴 '곧 끝난다' 의 기준(남은 일수 이하). */
export const URGENT_DAYS = 2

/** 남은 일수 — 기한이 없으면 null(기한 없는 이용권도 있다). */
export function daysLeftOf(v: { expires_at?: string }): number | null {
  const at = safeDate(v.expires_at)
  return at ? Math.max(0, Math.ceil((at.getTime() - Date.now()) / 86400000)) : null
}
