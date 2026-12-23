/**
 * 📮 주소 검색 화면 — 폰은 화면 전체, PC 는 가운데 판. 새 창을 띄우지 않는다(카톡·인스타 안에서는 새 창이 막힌다).
 * 🔙 뒤로가기는 이 화면만 닫는다(`useBackButton` — 겹친 창은 맨 위만).
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n-lite'
import { useBackButton } from '@/hooks/useBackButton'
import type { PostcodeData } from '@/lib/kakao-postcode'
import PostcodeBox from './PostcodeBox'

export default function AddressSearch({ onPick, onManual, onClose, needZip }: {
  onPick: (d: PostcodeData) => void
  /** 검색을 못 불러왔을 때 직접 적은 주소 */
  onManual: (address: string, zip: string) => void
  onClose: () => void
  needZip?: boolean
}) {
  const { t } = useTranslation()
  const [manual, setManual] = useState(false)
  const [text, setText] = useState('')
  const [zip, setZip] = useState('')
  const close = useRef(onClose)
  close.current = onClose
  useBackButton(true, onClose, true)

  useEffect(() => {
    ;(document.activeElement as HTMLElement | null)?.blur?.() // 아래 화면의 키보드를 내린다
    const scroll = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Esc 도 이 화면만 — 바깥 창이 듣기 전에 멈춘다.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close.current() } }
    window.addEventListener('keydown', onKey, true)
    return () => { document.body.style.overflow = scroll; window.removeEventListener('keydown', onKey, true) }
  }, [])

  const title = t('addressField.search', { defaultValue: '주소 검색' })
  const input = 'w-full min-h-[48px] rounded-xl border border-gray-300 bg-white px-4 text-[15px] text-gray-900 placeholder:text-gray-400 focus:border-brand focus:outline-none'
  const ok = text.trim().length >= 5 && (!needZip || /^\d{5}$/.test(zip))
  return createPortal(
    <div className="light-island fixed inset-0 z-[10700] flex items-center justify-center sm:p-5" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
      <button type="button" tabIndex={-1} aria-hidden="true" className="absolute inset-0 ur-veil" onClick={onClose} />
      <div className="ur-dialog-in relative flex h-[100dvh] w-full flex-col bg-white sm:h-[min(640px,88dvh)] sm:max-w-[480px] sm:overflow-hidden sm:rounded-2xl">
        <div className="flex h-14 shrink-0 items-center px-5">
          <h2 className="flex-1 text-[16px] font-semibold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('common.close', { defaultValue: '닫기' })} className="-mr-3 flex h-11 w-11 items-center justify-center text-ink"><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        {manual ? (
          <div className="space-y-3 px-5 pt-2">
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={160} aria-label={t('addressField.manual', { defaultValue: '주소를 적어 주세요' })} placeholder={t('addressField.manual', { defaultValue: '주소를 적어 주세요' })} className={input} />
            {needZip && <input value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={5} aria-label={t('addressField.zip', { defaultValue: '우편번호 5자리' })} placeholder={t('addressField.zip', { defaultValue: '우편번호 5자리' })} className={input} />}
            <button type="button" disabled={!ok} onClick={() => onManual(text.trim(), zip)} className="ur-btn ur-btn-lg ur-btn-primary flex w-full justify-center disabled:opacity-40">{t('common.confirm', { defaultValue: '확인' })}</button>
          </div>
        ) : (
          <div className="min-h-0 flex-1 pb-[env(safe-area-inset-bottom)]"><PostcodeBox onPick={onPick} onFail={() => setManual(true)} /></div>
        )}
      </div>
    </div>,
    document.body,
  )
}
