/**
 * 🔋 KT 충전 잔액이 모자라 멈춘 교환권인가 (2026-12-24).
 * 상세 응답은 몇 분 묵은 것일 수 있어, 멈췄다고 오면 서버에 한 번 다시 묻는다. 충전했으면 버튼이 바로 풀린다.
 */
import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'

export function useVoucherPaused(productId: number | undefined, flagged: boolean): [boolean, () => void] {
  const [paused, setPaused] = useState(flagged)
  useEffect(() => {
    setPaused(flagged)
    if (!flagged || !productId) return
    let alive = true
    api.get(`/api/group-buy/voucher-open/${productId}`)
      .then((r) => { if (alive && r.data?.data?.open === true) setPaused(false) })
      .catch(() => { /* 못 물었으면 멈춘 채로 둔다 */ })
    return () => { alive = false }
  }, [productId, flagged])
  return [paused, useCallback(() => setPaused(true), [])]
}
