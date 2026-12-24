/**
 * 최근 본 이용권 저장소 — localStorage 하나(최대 12개). 상세가 적고, 지도와 게스트 마이가 읽는다.
 *
 * 2026-12-24: 여기 있던 가로 띠(`RecentlyViewedStrip`)는 그리는 화면이 0곳이라 걷었다. 적기만 하는
 * 이용권 상세가 그 그림까지 첫 화면에 받고 있었다. 그림은 이 파일에 다시 넣지 말 것.
 */
const KEY = 'gb_recently_viewed_v1'
const MAX = 12

export interface RecentItem {
  id: number
  name: string
  image_url?: string | null
  restaurant_name?: string | null
  price?: number
  viewed_at: number
}

export function recordRecentlyViewed(item: Omit<RecentItem, 'viewed_at'>): void {
  try {
    const raw = localStorage.getItem(KEY)
    const arr: RecentItem[] = raw ? JSON.parse(raw) : []
    const filtered = arr.filter(i => i.id !== item.id)
    filtered.unshift({ ...item, viewed_at: Date.now() })
    localStorage.setItem(KEY, JSON.stringify(filtered.slice(0, MAX)))
  } catch { /* silent */ }
}

/**
 * 🗺️ 2026-09-09 (지도 안 D4): 지도 마커의 "이미 본 것" 층이 읽는다.
 *   새 저장소를 만들지 않는다 — 최근 본 것은 **이미 여기 있다**(상세 진입 시 기록, 최대 12개).
 *   ⚠️ 이건 화면 표시용이다. 개인화 판단이나 금액 계산에 쓰지 말 것(비로그인·시크릿창이면 빈 집합).
 */
export function readRecentlyViewedIds(): Set<number> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return new Set()
    const arr = JSON.parse(raw) as RecentItem[]
    return new Set(Array.isArray(arr) ? arr.map(i => Number(i.id)).filter(Number.isFinite) : [])
  } catch { return new Set() }
}

/** 🚪 2026-10-12: 로그인 전 마이(게스트 화면)가 "최근 본 이용권" 을 그린다 — 저장소는 여기 하나. */
export function readRecentlyViewed(): RecentItem[] {
  try {
    const raw = localStorage.getItem(KEY)
    const arr = raw ? (JSON.parse(raw) as RecentItem[]) : []
    return Array.isArray(arr) ? arr.filter((i) => i && Number.isFinite(Number(i.id)) && i.name) : []
  } catch { return [] }
}
