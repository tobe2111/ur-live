import { useEffect, useState } from 'react'
import api from '@/lib/api'

/** 에이전시 수수료를 유어딜이 떼어 보내나(`agency_share_payout_enabled`). 모르면 `null` — 부르는 쪽은 그때 아무 말도 하지 않는다. */
export function useAgencyPayoutOn(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const r = await api.get('/api/agency-console/money-facts')
        if (alive && r?.data?.success && typeof r.data.payoutEnabled === 'boolean') setOn(r.data.payoutEnabled)
      } catch { /* 모르면 말하지 않는다 */ }
    })()
    return () => { alive = false }
  }, [])
  return on
}
