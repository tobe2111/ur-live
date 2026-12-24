import { useApiQuery } from '@/hooks/queries/useApiQuery'
import type { SidoStat } from '@/shared/constants/region-slugs'

/** 🗺️ 시·도별 이용권 수(`/api/regions`) — 지역 타일 · 아래 지역 링크 이 같은 키를 쓴다(요청 한 번). */
export function useRegionStats() {
  return useApiQuery<SidoStat[]>(['regions', 'stats'], '/api/regions', {
    select: (raw) => {
      const r = raw as { success?: boolean; data?: SidoStat[] }
      return r?.success && Array.isArray(r.data) ? r.data : []
    },
    staleTime: 10 * 60_000,
  })
}
