/** 🎬 바뀌면 살짝 올라오며 새 값이 되는 금액. 처음 그릴 때는 가만히 있는다. (손님 상세의 `RollingNumber` 는 그 화면 묶음에 있어 여기서 쓰면 통째로 딸려 온다.) */
import { useEffect, useRef } from 'react'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-tick', `@keyframes ur-tick { from { transform: translateY(60%); opacity: 0; } to { transform: none; opacity: 1; } }.ur-tick { animation: ur-tick .28s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-tick { animation: none; } }`)

export default function Tick({ text, className = '' }: { text: string; className?: string }) {
  const first = useRef(text)
  const moved = useRef(false)
  useEffect(() => { if (text !== first.current) moved.current = true }, [text])
  return <span key={text} className={`inline-block ${moved.current || text !== first.current ? 'ur-tick' : ''} ${className}`}>{text}</span>
}
