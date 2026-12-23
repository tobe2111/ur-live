import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { regionHeroForSido, type RegionHero } from '@/shared/home-region-hero'
import type { SidoStat } from '@/shared/constants/region-slugs'

/** 🗺️ 시·도별 이용권 수(`/api/regions`) — 지역 타일 · 아래 지역 링크 · 찾기 판 말풍선이 같은 키를 쓴다(요청 한 번). */
export function useRegionStats() {
  return useApiQuery<SidoStat[]>(['regions', 'stats'], '/api/regions', {
    select: (raw) => {
      const r = raw as { success?: boolean; data?: SidoStat[] }
      return r?.success && Array.isArray(r.data) ? r.data : []
    },
    staleTime: 10 * 60_000,
  })
}

/** 지금 그림이 가리키는 지역의 이용권 수. '전국' 이면 합계. 모르면 0(말풍선을 안 띄운다). */
export function countForScene(stats: SidoStat[], scene: RegionHero | null): number {
  if (!scene) return 0
  return stats
    .filter((s) => scene.slug === 'national' || regionHeroForSido(s.sido)?.slug === scene.slug)
    .reduce((n, s) => n + (Number(s.count) || 0), 0)
}
