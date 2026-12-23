/**
 * 📮 공용 주소 칸 — 누르면 카카오 우편번호 검색, 고르면 칸에 들어온다 (2026-12-24 대표 *"모두 공용 주소 입력 칸으로"*).
 *   손으로 적는 칸이 아니다: 고른 주소만 들어와 지도·지역 목록에서 빠지지 않는다. 층·호수만 아래 칸에 적는다.
 *   모양은 그 화면의 입력칸 클래스(`className`)를 그대로 받는다 — 같은 폼 안에서 혼자 튀지 않게.
 * 🔴 `<label>` 로 감싸지 말 것 — 아래 층·호수 칸을 눌러도 주소 검색이 열린다. 이름은 `label` 로 준다.
 */
import { useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { coordsOf, roadOf, type Coords } from '@/lib/kakao-postcode'
import AddressSearch from './AddressSearch'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-addr', `@keyframes ur-addr-in { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }.ur-addr-in { animation: ur-addr-in .28s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-addr-in { animation: none; } }`)

/** 도로명 뒤에 층·호수 — 우리나라 표기대로 쉼표로 잇는다(카카오 지도도 이대로 찾는다, 2026-12-24 실측). */
export const joinAddress = (base: string, extra: string) => (extra.trim() ? `${base}, ${extra}` : base)

export default function AddressField({ value, onChange, label, zip, needZip, detail, onCoords, className, disabled, testId }: {
  value: string
  /** 고르거나 층·호수를 적을 때마다. `zip` 은 새로 고른 순간에만 온다. */
  onChange: (address: string, zip?: string) => void
  label: string
  /** 앞에 붙여 보여줄 우편번호 */
  zip?: string
  needZip?: boolean
  /** 층·호수 칸을 같이 — 주소를 한 줄로 저장하는 화면만. 따로 저장하는 화면은 자기 칸을 쓴다. */
  detail?: boolean
  /** 고른 주소의 지도 위치. 못 찾으면 null */
  onCoords?: (c: Coords | null) => void
  className: string
  disabled?: boolean
  testId?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [parts, setParts] = useState({ base: '', extra: '' })
  const extraRef = useRef<HTMLInputElement>(null)
  // 값이 밖에서 바뀌었으면(불러오기 · 지도에서 고르기) 그 값이 통째로 주소다.
  const { base, extra } = !disabled && joinAddress(parts.base, parts.extra) === value ? parts : { base: value, extra: '' }
  const coordsCb = useRef(onCoords)
  coordsCb.current = onCoords

  const take = (address: string, code: string) => {
    setOpen(false)
    setParts({ base: address, extra: '' })
    onChange(address, code)
    if (detail) setTimeout(() => extraRef.current?.focus({ preventScroll: true }), 60)
    if (coordsCb.current) void coordsOf(address).then((c) => coordsCb.current?.(c))
  }

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)} disabled={disabled} data-testid={testId || 'address-field'}
        aria-label={value ? `${label} ${value}` : `${label} ${t('addressField.search', { defaultValue: '주소 검색' })}`}
        className={`${className} flex items-center gap-2 text-left`}>
        {base
          ? <span key={base} className="ur-addr-in min-w-0 flex-1 break-keep">{zip ? `(${zip}) ` : ''}{base}</span>
          : <span className="min-w-0 flex-1 text-gray-400">{t('addressField.search', { defaultValue: '주소 검색' })}</span>}
        {base && !disabled && <span className="shrink-0 text-[13px] font-medium text-brand-text">{t('common.change', { defaultValue: '바꾸기' })}</span>}
      </button>
      {detail && base && !disabled && (
        <input ref={extraRef} type="text" value={extra} maxLength={40} aria-label={`${label} ${t('addressField.detail', { defaultValue: '층, 호수' })}`} placeholder={t('addressField.detail', { defaultValue: '층, 호수' })}
          onChange={(e) => { setParts({ base, extra: e.target.value }); onChange(joinAddress(base, e.target.value)) }}
          className={`${className} mt-2`} />
      )}
      {open && <AddressSearch needZip={needZip} onClose={() => setOpen(false)} onPick={(d) => take(roadOf(d), d.zonecode || '')} onManual={take} />}
    </div>
  )
}
