/**
 * 📱 손님 화면의 짧은 신청 창 (2026-12-24 — 주문 취소 · 반품/교환 · 숙소 후기가 같이 쓴다)
 *
 * 🩸 종전 취소·반품 창은 가운데에 뜨고 안이 굴러가지 않아, 작은 폰(높이 667)에서는 '취소 확정' 버튼이
 *   화면 밖(643~691)에 있었다. 누를 방법이 없었다. ⇒ 내용은 안에서 굴러가고 **할 일 버튼은 바닥에 고정**한다.
 */
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { Z } from '@/constants/z-index'
import { useBackButton } from '@/hooks/useBackButton'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useTranslation } from '@/lib/i18n-lite'

export default function SheetShell({ title, sub, onClose, locked, action, children }: {
  title: string
  sub?: ReactNode
  onClose: () => void
  /** 보내는 중 — 바깥을 눌러도 안 닫힌다. */
  locked?: boolean
  /** 바닥에 고정할 할 일. 읽기만 하는 창은 없다. */
  action?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  const close = () => { if (!locked) onClose() }
  useEscapeKey(close)
  useBackButton(true, close, true)
  return createPortal(
    <div className="fixed inset-0 flex items-end sm:items-center justify-center ur-veil p-2 sm:p-4" style={{ zIndex: Z.SHEET_BODY }} onClick={close} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="ur-glass ur-pop-card ur-dialog-in w-full sm:max-w-[420px] max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="shrink-0 flex items-start justify-between pl-5 pr-2 pt-4">
          <div className="min-w-0 pt-2">
            <h3 className="text-[20px] font-semibold text-gray-900 dark:text-white">{title}</h3>
            {sub && <p className="mt-1 truncate text-[13px] text-gray-500 dark:text-gray-400">{sub}</p>}
          </div>
          <button type="button" onClick={close} aria-label={t('common.close', { defaultValue: '닫기' })}
            className="w-11 h-11 shrink-0 flex items-center justify-center text-gray-500 dark:text-gray-400">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-5">{children}</div>
        {action
          ? <div className="shrink-0 px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]" data-sheet-action>{action}</div>
          : <div className="shrink-0 h-[env(safe-area-inset-bottom)]" />}
      </div>
    </div>,
    document.body,
  )
}

/** 하나만 고르는 칩 묶음 — 목록을 펼치지 않고 한 번에 고른다. */
export function ChipPick({ label, options, value, onChange }: {
  label: string
  options: readonly (readonly [value: string, text: string])[]
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`min-h-[44px] rounded-xl px-4 text-[15px] font-medium transition-colors ${value === v ? 'bg-brand-tint text-brand-text' : 'bg-gray-100 dark:bg-white/[0.06] text-gray-700 dark:text-gray-200'}`}>
          {text}
        </button>
      ))}
    </div>
  )
}
