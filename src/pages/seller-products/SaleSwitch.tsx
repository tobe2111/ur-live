/** 🔘 팔기/멈추기 스위치 — 상품 목록과 수정 화면이 같은 모양·같은 움직임을 쓴다. */
export default function SaleSwitch({ on, label, disabled, onClick, caption }: { on: boolean; label: string; disabled?: boolean; onClick: () => void; caption?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}
      className="flex min-h-[44px] min-w-[52px] shrink-0 flex-col items-center justify-center gap-1">
      <span className={`relative block h-[26px] w-11 rounded-full transition-colors ${on ? 'bg-brand' : 'bg-gray-300'}`}>
        <span className="absolute left-[3px] top-[3px] h-5 w-5 rounded-full bg-white motion-reduce:!transition-none" style={{ transition: 'transform .3s cubic-bezier(.3,1.4,.5,1)', transform: on ? 'translateX(18px)' : undefined }} />
      </span>
      {caption && <span className="text-[12px] text-gray-500">{caption}</span>}
    </button>
  )
}
