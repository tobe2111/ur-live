/**
 * 🎬 목록에서 빠지는 줄이 옆으로 밀려 접힌다 — 새 목록을 받기 전에. 돌려주는 함수를 부르면 원래대로 선다(다시 읽기가 실패했을 때).
 *   동작 줄이기면 아무것도 안 한다.
 */
export async function rowLeave(row: Element | null | undefined, gap = 0): Promise<() => void> {
  const el = row as HTMLElement | null | undefined
  try { if (!el?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {} } catch { return () => {} }
  const h = `${el.offsetHeight}px`
  const a = el.animate([
    { opacity: 1, transform: 'none', height: h, overflow: 'hidden' },
    { opacity: 0, transform: 'translateX(24px)', height: h, overflow: 'hidden', offset: 0.5 },
    { opacity: 0, transform: 'translateX(24px)', height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: `${-gap}px`, overflow: 'hidden' },
  ], { duration: 340, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' })
  await a.finished.catch(() => {})
  return () => a.cancel()
}
