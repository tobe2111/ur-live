import { useState, type ReactNode } from 'react'

/**
 * 💬 손님의 말 한 줄 + 사장님의 답 (2026-12-24).
 *   리뷰와 상품 문의는 사장님에게 같은 일이다: 읽고, 답한다. 두 화면이 색·글자·버튼을 따로 그려 서로 다른 서비스처럼 보였다.
 *   답이 없으면 바로 적을 수 있고, 저장하면 적은 답이 그 자리에 내려앉는다.
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-reply', `@keyframes ur-reply-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }.ur-reply-in { animation: ur-reply-in .32s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-reply-in { animation: none; } }`)

export default function ReplyRow({ title, meta, badge, body, answer, placeholder, maxLength, onSave }: {
  /** 무엇에 대한 말인가(이용권 이름) */
  title: string
  /** 누가·언제 */
  meta: ReactNode
  badge?: ReactNode
  body: ReactNode
  answer: string | null
  placeholder: string
  maxLength?: number
  /** 저장. 안 되면 사장님께 보일 이유를 돌려준다. */
  onSave: (text: string) => Promise<string | null>
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(answer || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [landed, setLanded] = useState(false)

  async function save() {
    if (busy || !text.trim()) return
    setBusy(true); setError(null)
    const why = await onSave(text.trim())
    setBusy(false)
    if (why) { setError(why); return }
    setLanded(true); setEditing(false)
  }

  return (
    <li className="border-b border-rule py-5 last:border-b-0">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink-soft">{title}</span>
        {badge}
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-[1.6] text-ink">{body}</p>
      <p className="mt-1 text-[13px] text-ink-soft">{meta}</p>
      {answer && !editing ? (
        <div className={`mt-3 border-l-2 border-rule-strong pl-3${landed ? ' ur-reply-in' : ''}`}>
          <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.6] text-ink">{answer}</p>
          <button type="button" onClick={() => { setText(answer); setEditing(true) }} className="mt-1 min-h-[40px] text-[13px] font-medium text-brand-text">답 고치기</button>
        </div>
      ) : editing || !answer ? (
        <div className="mt-3">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={editing || text ? 3 : 1} maxLength={maxLength}
            placeholder={placeholder} aria-label={placeholder}
            className="block w-full resize-none rounded-xl border border-rule-strong bg-white px-3 py-3 text-[15px] text-gray-900 outline-none focus:border-brand" />
          {error && <p role="alert" className="mt-2 text-[13px] text-tone-bad">{error}</p>}
          {(editing || text.trim()) && (
            <div className="mt-2 flex justify-end gap-2">
              {editing && <button type="button" disabled={busy} onClick={() => setEditing(false)} className="ur-btn ur-btn-md ur-btn-ghost">취소</button>}
              <button type="button" disabled={busy || !text.trim()} onClick={() => { void save() }} className="ur-btn ur-btn-md ur-btn-primary disabled:opacity-50">{busy ? '저장 중…' : '답 남기기'}</button>
            </div>
          )}
        </div>
      ) : null}
    </li>
  )
}
