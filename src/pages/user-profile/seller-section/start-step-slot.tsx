/**
 * 🚀 '시작하기' 카드의 자리 (2026-12-23) — 첫 손님 전인 가게에서만 카드 코드를 받는다. 마이는 손님도 여는
 * 화면이라 카드와 그림(2.5KB)을 처음부터 싣지 않는다. 받는 동안 같은 높이를 비워 둬 아래 줄이 밀리지 않는다.
 */
import { Suspense, lazy, useEffect, useState } from 'react'
import type { StoreSummaryRow } from '../useMyStores'

export type StartStep = 1 | 2 | 3
export type StartStepsProps = {
  step: StartStep
  shopPath: string
  storeName: string
  busy: boolean
  onCreate: () => void
  onScan: () => void
}
const KEY = 'ur_start_step_v1'

/**
 * 지금 단계. 가게를 아직 모르는 동안(`store == null`)엔 이 기기가 지난번에 본 단계를 쓴다 — 그래야 도착 순간
 * 화면이 한 번 더 바뀌지 않는다. 생활 견적 업체는 이용권 가게가 아니라 해당 없음.
 */
export function useStartStep(store: StoreSummaryRow | null): StartStep | null {
  const [remembered] = useState<StartStep | null>(() => {
    try { const n = Number(localStorage.getItem(KEY)); return n === 1 || n === 2 || n === 3 ? n : null } catch { return null }
  })
  const step = store && store.life_credits == null ? store.start_step ?? null : null
  const known = store != null
  useEffect(() => {
    if (!known) return
    try { if (step) localStorage.setItem(KEY, String(step)); else localStorage.removeItem(KEY) } catch { /* 저장소가 막힌 창 */ }
  }, [known, step])
  return known ? step : remembered
}

const StartSteps = lazy(() => import('./StartSteps'))

export function StartStepsSlot(props: StartStepsProps) {
  return (
    <Suspense fallback={<div className="h-[385px] rounded-2xl bg-surface shadow-lift" aria-hidden="true" />}>
      <StartSteps {...props} />
    </Suspense>
  )
}
