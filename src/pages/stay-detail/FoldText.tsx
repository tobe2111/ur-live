import { useState } from 'react'

/**
 * 📄 긴 안내는 처음 여섯 줄만 (2026-12-23) — 플레이가비는 두 안내가 폰 화면 세 장이었다. 글은 지우지 않고 접기만 한다(검색에도 그대로 읽힌다).
 * 여덟 줄까지는 접지 않는다. 한두 줄 숨기려고 누르게 하지 않는다.
 */
export function FoldText({ text, name }: { text: string; name: string }) {
  const [open, setOpen] = useState(false)
  const long = text.split('\n').length > 8 || text.length > 320
  return (
    <>
      <span className={`whitespace-pre-line ${long && !open ? 'line-clamp-6' : 'block'}`}>{text}</span>
      {long && (
        <button type="button" aria-expanded={open} aria-label={`${name} ${open ? '접기' : '더 보기'}`} onClick={() => setOpen(!open)} className="mt-2 h-11 text-[13px] font-medium text-brand-text">
          {open ? '접기' : '더 보기'}
        </button>
      )}
    </>
  )
}
