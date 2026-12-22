/**
 * 🚀 처음 들어온 사장님의 '시작하기' (2026-12-23 대표 *"사장 및 에이전시가 헷갈리지 않게 모션그래픽 넣으면서 개선 안될까?"*
 *   → 시안 네 곳 → *"응 네 곳 다 실제 화면으로 만들어줘"*).
 *
 * 이용권이 하나도 없는 가게에 매출 0원 · 주문 · 정산이 먼저 서면 "뭐부터 하지?" 가 된다(라이브 16곳 중 11곳).
 * 그 자리에 지금 할 일 **하나**를 그림과 함께 세운다. 판정은 서버(`store-start-step.ts`)가 하고, 첫 손님이
 * 이용권을 쓰면 이 카드는 사라진다. 칩을 누르면 다른 단계를 미리 본다(버튼은 지금 단계에만 있다).
 */
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from '@/hooks/useToast'
import type { StoreSummaryRow } from '../useMyStores'
import { StartStepPicture } from './start-step-pictures'

export type StartStep = 1 | 2 | 3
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

const STEPS: Record<StartStep, { tab: string; title: string; desc: string; cta: string; later: string; done: string }> = {
  1: { tab: '올리기', title: '이용권 올리기', desc: '사진, 이름, 가격만 넣으면 돼요', cta: '이용권 올리기', later: '', done: '이용권을 올렸어요' },
  2: { tab: '보내기', title: '손님에게 링크 보내기', desc: '카톡이나 인스타에 붙여 넣으면 바로 살 수 있어요', cta: '가게 링크 보내기', later: '이용권을 올리면 보낼 수 있어요', done: '첫 손님이 샀어요' },
  3: { tab: '찍기', title: '손님 QR 찍기', desc: '손님이 보여 주는 QR을 찍으면 끝이에요', cta: '손님 QR 찍기', later: '손님이 사면 여기서 찍어요', done: '' },
}

async function shareShop(path: string, name: string) {
  const url = `${window.location.origin}${path}`
  try {
    if (navigator.share) { await navigator.share({ title: name, url }); return }
    await navigator.clipboard.writeText(url)
    toast.success('가게 링크를 복사했어요')
  } catch (e) {
    if ((e as { name?: string } | null)?.name === 'AbortError') return // 공유 창을 닫았다
    toast.error('링크를 복사하지 못했어요. 가게 보기에서 주소를 복사해 주세요')
  }
}

export default function StartSteps({ step, shopPath, storeName, busy, onCreate, onScan }: {
  step: StartStep
  shopPath: string
  storeName: string
  busy: boolean
  onCreate: () => void
  onScan: () => void
}) {
  const [picked, setPicked] = useState<StartStep | null>(null)
  const view = picked ?? step
  const s = STEPS[view]
  const run = () => {
    if (view === 1) onCreate()
    else if (view === 2) void shareShop(shopPath, storeName)
    else onScan()
  }
  return (
    <section aria-label="시작하기" data-testid="store-start-steps" data-step={step} className="rounded-2xl bg-surface shadow-lift p-4">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[16px] font-semibold text-gray-900 dark:text-white">시작하기</h3>
        <span className="text-[13px] tabular-nums text-gray-500 dark:text-gray-400">{step} / 3</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-[#2A2A2A]" aria-hidden="true">
        <div className="h-full w-full origin-left rounded-full bg-brand" style={{ transform: `scaleX(${step / 3})` }} />
      </div>
      <div key={view} className="mt-3 h-[136px] overflow-hidden rounded-xl bg-brand-tint">
        <StartStepPicture step={view} />
      </div>
      <p className="mt-3 text-[15px] font-medium text-gray-900 dark:text-white">{s.title}</p>
      <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">{s.desc}</p>
      {view === step ? (
        <button type="button" disabled={busy} onClick={run}
          className="mt-3 flex h-12 w-full items-center justify-center rounded-xl bg-brand text-[15px] font-bold text-white active:opacity-90 disabled:opacity-60">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : s.cta}
        </button>
      ) : (
        <p className="mt-3 flex h-12 items-center justify-center rounded-xl bg-gray-100 dark:bg-white/5 text-[13px] text-gray-500 dark:text-gray-400">
          {view < step ? s.done : s.later}
        </p>
      )}
      <div className="mt-2 grid grid-cols-3 gap-1">
        {([1, 2, 3] as const).map((n) => (
          <button key={n} type="button" aria-pressed={view === n} onClick={() => setPicked(n)}
            className={`h-11 rounded-lg text-[13px] ${view === n ? 'font-medium text-brand-text' : 'text-gray-500 dark:text-gray-400'}`}>
            {STEPS[n].tab}
          </button>
        ))}
      </div>
    </section>
  )
}
