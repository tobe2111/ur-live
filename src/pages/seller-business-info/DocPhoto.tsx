import { useRef, type ChangeEvent } from 'react'
import { Loader2 } from 'lucide-react'

/**
 * 📄 서류 사진 한 장 — 누르면 고르고, 올린 뒤에는 그 자리에 사진이 선다 (2026-12-23 대표 *"최대한 심플하고 쉽게"*).
 *   사업자등록증과 영업신고증이 같은 부품이다. 종전 등록증은 브라우저 기본 버튼이라 폰에 따라 영어('Choose File')로 떴다.
 */
export default function DocPhoto({ label, url, busy, disabled, onFile }: {
  label: string
  url: string
  busy: boolean
  disabled?: boolean
  onFile: (e: ChangeEvent<HTMLInputElement>) => void
}) {
  const ref = useRef<HTMLInputElement | null>(null)
  return (
    <>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} disabled={busy || disabled} className="hidden" />
      <button type="button" onClick={() => ref.current?.click()} disabled={busy || disabled} aria-label={url ? `${label} 사진 바꾸기` : `${label} 사진 올리기`}
        className={`relative flex h-48 w-full items-center justify-center overflow-hidden rounded-xl bg-gray-100 ${url ? '' : 'border border-dashed border-gray-300'}`}>
        {url && <img src={url} alt={label} className="h-full w-full object-contain" />}
        {(busy || !url) && (
          <span className={`flex items-center gap-2 text-[15px] font-medium text-brand-text ${url ? 'absolute rounded-full bg-white px-4 py-2 shadow-lift' : ''}`}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              : <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.5h6.8L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.2" /></svg>}
            {busy ? '올리는 중' : '사진 올리기'}
          </span>
        )}
      </button>
    </>
  )
}
