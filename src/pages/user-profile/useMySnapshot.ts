import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { replayEarlyTap, takeBootFirstScreen } from '@/lib/boot-first-screen'

/**
 * 📸 마이 마지막 화면 — 띄운 것을 **새 화면이 다 자랄 때까지** 붙들고, 다 자라면 다음을 위해 적어 둔다.
 *   띄우는 쪽은 `worker/utils/my-snapshot-boot.ts`, 배경·규칙은 `shared/my-snapshot.ts`.
 *
 * 앱 화면은 한 번에 완성되지 않는다(이름 → 목록 → 가게 칸). 그 과정을 보여 주면 줄이 아래로 밀리므로,
 * 마지막 화면을 위에 그대로 덮어 두고 높이가 같아진 순간 걷는다. 늦어도 `HOLD_MAX_MS` 에는 걷는다.
 */
export const HOLD_MAX_MS = 2500
/** 열 화면이 정해진 주소 — 그 화면이 뜰 때까지 틀을 붙든다. */
export const TOOL_HOLD_MAX_MS = 6000
/** 주소에서 `tool` 이 지워진 뒤 그 화면(따로 받는 코드)이 뜨기를 기다리는 시간. 넘으면 못 여는 것이다. */
const TOOL_OPEN_MS = 2500
/** `Z.SHEET_BODY` 바로 아래 — 아래 탭은 덮고, 열린 화면은 그 위에 선다. 값만 적는다(시험이 표와 대조). */
export const TOOL_Z = '10600'
const SAVE_AFTER_MS = 2500
const HEIGHT_SLACK = 24

/** @param settled 기본 화면이 다 왔는가(조회 끝 · 기본 탭). 아닐 땐 적지 않는다. */
export function useMySnapshot(pageRef: RefObject<HTMLElement | null>, settled: boolean): { fromSnapshot: boolean } {
  const [node] = useState(() => {
    const n = typeof window === 'undefined' ? null : takeBootFirstScreen('/user/profile')
    return n?.dataset.snap && !n.dataset.done ? n : null
  })
  const release = useRef<(() => void) | null>(null)
  const settledRef = useRef(settled)
  settledRef.current = settled

  // 그리기 전에 옮겨 붙인다 — 같은 커밋이라 한 프레임도 비지 않는다.
  useLayoutEffect(() => {
    if (!node || node.dataset.done) return
    const tool = node.dataset.snap === 'tool'
    const want = Number(node.dataset.snap) || 0
    const y = window.scrollY
    Object.assign(node.style, { position: 'fixed', inset: '0', overflow: 'hidden', zIndex: tool ? TOOL_Z : '45' })
    node.setAttribute('aria-hidden', 'true')
    document.body.appendChild(node)
    node.scrollTop = y
    const t0 = performance.now()
    let raf = 0
    let dropped = 0
    const off = () => {
      if (node.dataset.done) return
      node.dataset.done = '1'
      cancelAnimationFrame(raf)
      mo.disconnect()
      window.removeEventListener('scroll', onScroll)
      node.remove()
      requestAnimationFrame(() => requestAnimationFrame(() => { replayEarlyTap() })) // 덮여 있는 동안 누른 줄을 대신 누른다
    }
    // 창이 열리는 순간(그리기 전) 걷는다. 틀 → 그 화면은 같은 자리라 미끄러져 들어오지 않게 한다.
    const mo = new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>('[data-full-page],[role="dialog"]')
      if (!el && !(tool && document.querySelector('[role="alert"]'))) return // 못 여는 이유를 말했으면 빈 틀을 더 붙들지 않는다
      if (tool && el) el.style.animation = 'none'
      off()
    })
    mo.observe(document.body, { childList: true, subtree: true })
    const onScroll = () => { if (!tool && Math.abs(window.scrollY - y) > 4) off() }
    const look = () => {
      const ms = performance.now() - t0
      const grown = settledRef.current && Math.abs((pageRef.current?.offsetHeight || 0) - want) <= HEIGHT_SLACK
      // 마이는 화면을 열기 직전에 주소의 `tool` 을 지운다. 지워지고도 한참 안 뜨면(가게가 없다 등) 마이와 안내문을 보여 준다.
      if (tool && !dropped && settledRef.current && !/[?&]a?tool=/.test(window.location.search)) dropped = performance.now()
      if (tool ? (dropped > 0 && performance.now() - dropped > TOOL_OPEN_MS) || ms > TOOL_HOLD_MAX_MS : grown || ms > HOLD_MAX_MS) { off(); return }
      raf = requestAnimationFrame(look)
    }
    raf = requestAnimationFrame(look)
    window.addEventListener('scroll', onScroll, { passive: true })
    release.current = off
    return off
  }, [node, pageRef])

  useEffect(() => {
    if (!settled) return
    // 저장하는 코드는 화면이 다 뜬 뒤에 받는다 — 첫 화면 무게에 안 얹는다.
    let save = () => {}
    const id = window.setTimeout(() => {
      void import('./my-snapshot-save').then((m) => { save = () => { m.saveMySnapshot(pageRef.current) }; save() }).catch(() => { /* 다음에 */ })
    }, SAVE_AFTER_MS)
    const hide = () => { if (document.visibilityState === 'hidden') save() }
    document.addEventListener('visibilitychange', hide)
    return () => { window.clearTimeout(id); document.removeEventListener('visibilitychange', hide) }
  }, [settled, pageRef])

  return { fromSnapshot: !!node }
}
