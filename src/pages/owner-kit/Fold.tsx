/**
 * 📂 접어 두는 칸 — 가끔 쓰는 것은 제목 한 줄로 접고, 누르면 열린다 (2026-12-23 대표 *"심플해야하고"*).
 *   접혀 있어도 안의 칸은 그대로 살아 있다(`<details>`) — 값·저장·검색(Ctrl+F)이 안 끊긴다.
 *   🔴 안에 `required` 칸을 넣지 말 것 — 접힌 채 비어 있으면 브라우저가 저장을 말없이 막는다.
 *   색은 토큰만 쓴다(대시보드는 늘 밝은 화면이라 `dark:` 를 적으면 거기서 깨진다).
 */
import type { ReactNode } from 'react'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-fold', `@keyframes ur-fold-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }details[open] > .ur-fold-body { animation: ur-fold-in .28s cubic-bezier(.2,.8,.2,1) both; }.ur-fold-arrow { transition: transform .25s cubic-bezier(.2,.8,.2,1); }details[open] > summary .ur-fold-arrow { transform: rotate(180deg); }@media (prefers-reduced-motion: reduce) { details[open] > .ur-fold-body { animation: none; } .ur-fold-arrow { transition: none; } }`)

export default function Fold({ title, hint, children, className = '', testId, defaultOpen }: {
  title: ReactNode
  /** 오른쪽 짧은 값 — 열지 않아도 지금 상태를 안다(예: '2개 넣음'). */
  hint?: ReactNode
  children: ReactNode
  className?: string
  testId?: string
  /** 처음부터 펼쳐 둔다 — 안에 지금 손봐야 할 것이 있을 때만 */
  defaultOpen?: boolean
}) {
  return (
    <details className={className} data-testid={testId} open={defaultOpen || undefined}>
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">{title}</span>
        {hint && <span className="shrink-0 text-[13px] text-ink-soft">{hint}</span>}
        <svg viewBox="0 0 24 24" className="ur-fold-arrow h-4 w-4 shrink-0 text-ink-soft" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </summary>
      <div className="ur-fold-body pb-3">{children}</div>
    </details>
  )
}
