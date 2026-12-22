/**
 * 📄 **보통 화면** — 오래 보거나 입력하는 일의 자리 (2026-12-22)
 *
 * 대표 *"지금 팝업페이지처럼 나오는데 이게 가장 이상적인게 맞아?"* → *"응 보통 화면으로 바꿔줘 · 가장 이상적으로"*.
 * 가게 정보·상품·숙소·주문·쿠폰·정산이 전부 팝업(`Sheet`)으로 떴다. 라이브에서 잰 문제 둘:
 *  ① 소개글을 쓰다 바깥을 스치거나 뒤로가기를 누르면 **묻지도 않고 사라졌다**
 *  ② 숙소 목록 → 숙소로 들어간 뒤 뒤로가기 한 번이면 목록이 아니라 **마이까지** 나갔다
 *
 * ## 규약
 * - 화면을 다 쓴다(폰·PC 모두). 바깥이 없으니 잘못 눌러 닫힐 일이 없다.
 * - 나가는 길은 왼쪽 위 ← 하나. **시스템 뒤로가기와 똑같이 한 단계씩** 되돌린다(`sheet-history.ts`).
 * - 쓰던 내용이 있으면 나가기 전에 묻는다(`useUnsavedGuard`).
 * - 안에서 들어갔다 나오면 보던 자리로 돌아온다(단계마다 스크롤을 기억한다).
 * - 한 번에 끝나는 일(확인·고르기·짧은 입력)은 계속 `Sheet` 다.
 */
import type { ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Z } from '@/constants/z-index'
import { sheetHistory } from './sheet-history'
import { useSheetBack } from './useSheetBack'
import { useUnsavedGuard } from './useUnsavedGuard'

/** 다른 창으로 갈아 끼울 때 보던 자리(전체 도구 → 도구 → 전체 도구). 돌아왔을 때만 쓴다. */
const leftAt = new Map<string, number>()

export default function FullPage({ title, onClose, onBack, step = onBack ? 1 : 0, pageKey = String(step), under = 0, keepsDraft = false, light = false, wide = false, footer, children }: {
  title: string
  /** 이 화면을 떠난다 */
  onClose: () => void
  /** 안에서 한 단계 들어가 있을 때의 되돌아오기 */
  onBack?: () => void
  /** 안에서 들어간 단계 수 */
  step?: number
  /** 지금 보는 안쪽 화면. 바뀌면 '쓰던 내용' 을 새로 센다 */
  pageKey?: string
  /** 닫으면 다른 창으로 돌아가는가(전체 도구 → 도구). 돌아갈 창 수 */
  under?: number
  /** 쓰던 내용을 스스로 저장해 두는 화면(이용권 등록) — 나갈 때 묻지 않는다 */
  keepsDraft?: boolean
  /** 안이 라이트 고정 화면이다 — 머리도 같은 색이라야 한 장으로 보인다 */
  light?: boolean
  /** 표·목록이 넓은 화면. 아니면 PC 에서 읽기 좋은 폭으로 모은다 */
  wide?: boolean
  footer?: ReactNode
  children: ReactNode
}) {
  const { onInput, leave } = useUnsavedGuard(!keepsDraft, pageKey)
  const [closing, setClosing] = useState(false)

  /** 한 단계 되돌린다. 쓰던 것이 있으면 먼저 묻고, 묻는 동안은 `false`. */
  const goBack = useCallback((animate: boolean) => leave(() => {
    if (onBack) { onBack(); return }
    let still = !animate || under > 0 // 돌아갈 창이 있으면 바로 갈아 끼운다(마이가 번쩍 보이지 않게)
    try { still = still || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { /* 미지원 */ }
    if (still) { onClose(); return }
    setClosing(true)
    window.setTimeout(onClose, 160)
  }), [leave, onBack, onClose, under])

  // 물리쳤으면(묻는 중) 브라우저가 이미 뺀 칸을 바로 도로 쌓는다 — 안 쌓으면 다음 뒤로가기가 마이를 떠난다.
  const returned = useSheetBack(1 + under + step, () => { if (!goBack(false)) sheetHistory.restore() })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) goBack(true) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goBack])

  // 📜 단계마다 보던 자리를 기억한다. 새로 들어가면 맨 위에서, 되돌아오면 보던 자리에서 시작한다.
  const body = useRef<HTMLDivElement | null>(null)
  const seen = useRef<number[]>(returned ? [leftAt.get(title) ?? 0] : [])
  const at = useRef(returned ? Infinity : step)
  useEffect(() => { const s = seen.current; return () => { leftAt.set(title, s[0] ?? 0) } }, [title])
  useLayoutEffect(() => {
    const el = body.current
    const came = step < at.current
    at.current = step
    if (!el) return
    const to = came ? seen.current[step] ?? 0 : 0
    seen.current.length = step
    el.scrollTop = to
    if (!to) return
    // 목록이 다시 그려질 때까지 잠깐 기다린다(처음엔 높이가 모자란다). 손을 대면 바로 그만둔다.
    let left = 20
    const stop = () => { left = 0 }
    const t = window.setInterval(() => {
      if (left-- <= 0 || Math.abs(el.scrollTop - to) < 2) { window.clearInterval(t); return }
      el.scrollTop = to
    }, 100)
    el.addEventListener('pointerdown', stop, { once: true })
    el.addEventListener('wheel', stop, { once: true, passive: true })
    return () => { window.clearInterval(t); el.removeEventListener('pointerdown', stop); el.removeEventListener('wheel', stop) }
  }, [step, pageKey])

  const width = `w-full mx-auto ${wide ? 'lg:max-w-[1064px]' : 'lg:max-w-[720px]'}`
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-full-page
      className={`${light ? 'light-island bg-white' : 'bg-surface'} fixed inset-0 flex flex-col${returned ? '' : ' ur-page-in'}${closing ? ' ur-page-out' : ''}`}
      style={{ zIndex: Z.SHEET_BODY }}
      onInput={onInput}
    >
      <header className="shrink-0 border-b border-rule pt-[env(safe-area-inset-top)]">
        <div className={`${width} flex h-14 items-center px-1`}>
          <button type="button" onClick={() => goBack(true)} aria-label="뒤로" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:bg-gray-100 dark:active:bg-white/10">
            <ChevronLeft className="h-6 w-6 text-gray-900 dark:text-white" aria-hidden="true" />
          </button>
          <h1 className="min-w-0 flex-1 truncate pr-4 text-[16px] font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">{title}</h1>
        </div>
      </header>
      <div ref={body} onScroll={(e) => { seen.current[at.current] = e.currentTarget.scrollTop }} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {/* 높이를 `h-full` 로 준다 — `min-h-full` 이면 안쪽 화면의 `min-h-full` 바탕이 글이 끝난 데서 끊긴다. */}
        <div className={`${width} h-full`}>{children}</div>
      </div>
      {footer && (
        <div className="shrink-0 border-t border-rule">
          <div className={`${width} px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]`}>{footer}</div>
        </div>
      )}
    </div>
  )
}
