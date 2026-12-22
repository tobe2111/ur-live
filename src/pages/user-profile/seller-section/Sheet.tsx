/**
 * 🗂️ 마이 판매 시트 셸 — 세 시트가 같은 모양을 쓰게 (2026-09-25, 설계 §19)
 *
 * 가게 전환·환불·분석·출금이 각자 시트 마크업을 쓰면 **반드시 갈린다**(이 레포가 반복해 당한 클래스).
 * 높이·z-index·닫기·스크롤 규약을 여기 한 곳에 둔다.
 *
 * ⚠️ 시트는 하단 네비(z 9999) **위**여야 한다 — 표준 스케일(`constants/z-index`)을 쓰는 이유.
 * ⚠️ 스크롤 영역은 `flex-1 min-h-0` 이어야 한다(그게 없으면 폰에서 아래가 잘린다 — CLAUDE.md 모바일 룰).
 *
 * ## 🖥️ PC 에서는 바텀 시트가 아니라 **가운데 다이얼로그** (2026-09-26)
 * 마이는 PC 에서 액자를 벗는다(`/user/profile` 은 `pc-fullbleed` 목록에 있다). 그래서 `inset-x-0`
 * 인 바텀 시트가 **브라우저 폭을 통째로** 가로질렀다 — 2560px 모니터에서 특히 그렇다.
 * lg+ 에서만 가운데로 모으고 폭에 상한을 준다. **폰(<lg)은 한 글자도 안 바뀐다** — 바텀 시트가
 * 맞고, 엄지가 닿는 자리에 머리와 바닥이 있어야 한다.
 * ⚠️ 세로 위치를 `top-1/2 -translate-y-1/2` 로 잡으므로 `bottom` 을 `lg:` 로 되돌려 줘야 한다.
 *
 * ## 📱 뒤로가기 = 한 단계 (2026-12-22)
 * 안드로이드의 시스템 뒤로가기는 열린 것 하나만 되돌린다. 규약과 근거는 `sheet-history.ts`.
 *
 * ## 🪟 이 창은 **한 번에 끝나는 일** 전용이다 (2026-12-22 대표 *"응 보통 화면으로 바꿔줘"*)
 * 확인·고르기·짧은 입력만 여기로 띄운다. 오래 보거나 입력하는 일(가게 정보·상품·주문·정산…)은 `FullPage` 다 —
 * 팝업에 넣으면 바깥을 스치기만 해도 쓰던 것이 사라지고, 두 단계만 들어가도 돌아갈 길이 보이지 않는다.
 */
import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { Z } from '@/constants/z-index'
import { useSheetBack } from './useSheetBack'

export default function Sheet({ title, onClose, onBack, children, footer }: {
  title: string
  onClose: () => void
  /**
   * ↩️ 시트 **안에서** 한 단계 들어갔을 때의 뒤로(2026-09-26). 없으면 버튼이 안 뜬다.
   *   ⚠️ X 와 다른 일이다 — X 는 시트를 닫고, 이건 시트 안에서 되돌아온다.
   *   시스템 뒤로가기도 이것을 먼저 부른다(한 단계씩).
   */
  onBack?: () => void
  children: ReactNode
  /** 주 행동 — 시트 바닥에 고정된다(스크롤해도 늘 보인다) */
  footer?: ReactNode
}) {
  // 🎬 2026-11-02 시안 3차 "올라오는 창 통일": 닫을 때도 같은 길로 내려간다(.ur-sheet-out, 200ms 뒤 onClose).
  //   뒤로가기(popstate)는 브라우저가 이미 이동했으니 기다리지 않고 바로 닫는다. 동작 줄이기면 즉시.
  const [closing, setClosing] = useState(false)
  const requestClose = useCallback(() => {
    let reduce = false
    try { reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { /* 미지원 */ }
    if (reduce) { onClose(); return }
    setClosing(true)
    window.setTimeout(onClose, 200)
  }, [onClose])

  // 🎬 2026-11-02 시안 9차 "창 끌어서 닫기"(대표 "다 해주고") — 폰에서 머리줄을 잡고 끌어내리면 손가락을 따라오고,
  //   90px 넘게 내리면 그대로 내려가며 닫힌다(덜 내리면 제자리로). PC 가운데 창과 동작 줄이기에선 끄지 않는 대신 따라오지 않는다.
  const panelRef = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ y0: number; dy: number } | null>(null)
  const dragOk = () => {
    try { return !window.matchMedia?.('(min-width: 1024px)').matches && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false }
  }
  const onDragStart = (e: React.PointerEvent) => {
    if (!dragOk() || (e.target as HTMLElement).closest('button')) return
    drag.current = { y0: e.clientY, dy: 0 }
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* 미지원 */ }
  }
  const onDragMove = (e: React.PointerEvent) => {
    const d = drag.current, el = panelRef.current
    if (!d || !el) return
    d.dy = Math.max(0, e.clientY - d.y0)
    el.style.transition = 'none'
    el.style.transform = d.dy ? `translateY(${d.dy}px)` : ''
  }
  const onDragEnd = () => {
    const d = drag.current, el = panelRef.current
    drag.current = null
    if (!d || !el) return
    if (d.dy > 90) {
      el.style.transition = 'transform .2s cubic-bezier(.4,0,1,1)'
      el.style.transform = 'translateY(100%)'
      // ⚠️ `setClosing` 은 부르지 않는다 — `.ur-sheet-out` 애니메이션이 위 인라인 transform 을 덮어 창이 제자리로 튀었다가 다시 내려간다.
      window.setTimeout(onClose, 200)
      return
    }
    el.style.transition = 'transform .25s cubic-bezier(.2,1,.3,1)'
    el.style.transform = ''
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') requestClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [requestClose])

  // 📱 시스템 뒤로가기 = 한 단계. 브라우저가 이미 움직였으니 내려가는 동작을 기다리지 않는다.
  useSheetBack(onBack ? 2 : 1, onBack ?? onClose)

  return (
    <>
      <div className={`fixed inset-0 ur-veil ur-sheet-veil${closing ? ' ur-sheet-veil-out' : ''}`} style={{ zIndex: Z.SHEET_BACKDROP }} onClick={requestClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={
          /* 🪟 2026-11-02 대표 확정 *"블러 없이 유리로 하자"* — 폰에서 화면 끝에서 8px 떠 있는 둥근 유리 판.
             판 색·흐림·그림자는 `.ur-glass` 한 곳(`index.css`)이 소유한다. */
          'fixed inset-x-2 bottom-2 flex flex-col ur-pop-sheet ur-glass overflow-hidden max-h-[85dvh]'
          /* 🎬 2026-10-11 — 등장은 `.ur-sheet-in` 한 클래스가 소유한다(폰=올라옴 / lg+=투명도만 /
             동작 줄이기=정지). 🔴 여기에 `animate-slide-up` 을 직접 쓰면 아래 `lg:-translate-*`
             가운데 정렬을 덮어 **PC 다이얼로그가 튄다**(실측 410,200 → 640,400). 근거·실측은
             `src/index.css` 의 `.ur-sheet-in` 머리말에 있다. */
          + ' ur-sheet-in' + (closing ? ' ur-sheet-out' : '') // 닫힘 클래스가 뒤에 정의돼 이긴다(index.css)
          // 🖥️ lg+ : 가운데 다이얼로그(위 머리말). 폰 값들을 여기서 되돌린다.
          + ' lg:inset-x-auto lg:left-1/2 lg:top-1/2 lg:bottom-auto lg:h-auto'
          + ' lg:-translate-x-1/2 lg:-translate-y-1/2 lg:w-[min(900px,92vw)]'
          + ' lg:max-h-[86dvh]'
        }
        style={{ zIndex: Z.SHEET_BODY }}
        ref={panelRef}
      >
        <div className="lg:hidden shrink-0 pt-2" aria-hidden="true"><div className="mx-auto w-10 h-[5px] rounded-full bg-gray-400/40" /></div>
        <div className="flex items-center gap-1 px-5 h-14 shrink-0 touch-none lg:touch-auto"
          onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}>
          {onBack && (
            <button type="button" onClick={onBack} aria-label="뒤로" className="w-8 h-8 -ml-2 flex items-center justify-center shrink-0">
              <ChevronLeft className="w-5 h-5 text-gray-500 dark:text-gray-400" aria-hidden="true" />
            </button>
          )}
          <span className="flex-1 min-w-0 truncate text-[16px] font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">{title}</span>
          <button type="button" onClick={requestClose} aria-label="닫기" className="w-9 h-9 -mr-2 flex items-center justify-center">
            <X className="w-5 h-5 text-gray-500 dark:text-gray-400" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
        {footer && (
          <div className="shrink-0 border-t ur-glass-rule px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </>
  )
}
