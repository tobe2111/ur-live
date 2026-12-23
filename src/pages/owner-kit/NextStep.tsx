/**
 * 👉 비어 있는 화면의 한마디 + 다음에 할 일 하나 (2026-12-23 대표 *"심플하게 보여야하고, 세련되게"*).
 *   "없어요" 로 끝나면 사장님은 무엇을 해야 하는지 모른 채 뒤로 나간다. 여기서는 할 일을 **하나만** 준다.
 *   할 일이 정말 없는 화면(환불 요청 0건처럼 비어 있는 게 좋은 소식)에는 `action` 을 주지 않는다.
 *   색은 토큰만 쓴다 — 늘 밝은 대시보드와 다크가 되는 소비자 화면이 같이 쓴다.
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-nextstep', `@keyframes ur-next-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }.ur-next-in { animation: ur-next-in .32s cubic-bezier(.2,.8,.2,1) both; }.ur-next-in-2 { animation-delay: .08s; }@media (prefers-reduced-motion: reduce) { .ur-next-in { animation: none; } }`)

export default function NextStep({ title, desc, action, className = '' }: {
  title: string
  desc?: string
  action?: { label: string; onClick: () => void }
  className?: string
}) {
  return (
    <div className={`px-5 py-12 text-center ${className}`} data-testid="next-step">
      <p className="ur-next-in text-[16px] font-semibold text-ink">{title}</p>
      {desc && <p className="ur-next-in mx-auto mt-2 max-w-[300px] break-keep text-[13px] leading-[1.6] text-ink-soft">{desc}</p>}
      {action && (
        <button type="button" onClick={action.onClick} className="ur-next-in ur-next-in-2 ur-btn ur-btn-md ur-btn-primary mt-5">
          {action.label}
        </button>
      )}
    </div>
  )
}
