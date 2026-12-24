/**
 * ⭐ 숙소 후기 쓰기 — 별 하나와 한마디면 끝난다 (2026-12-24: 처음부터 별 서른 개를 보여 주던 것을 접었다).
 */
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { StarIcon } from '@/components/icons/urdeal-icons'
import { toast } from '@/hooks/useToast'
import api from '@/lib/api'
import type { MyBooking } from '@/hooks/queries/useMyStays'
import SheetShell from '@/pages/my-orders/SheetShell'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 는 이 파일이 받아질 때만
// 🎬 2026-11-02 10차 ⑧ — 별을 고르면 그 별까지 하나씩 통통 튀며 채워진다(별 안쪽만 다시 그려 버튼 포커스는 그대로).
injectMotionCss('ur-m-starpick', `@keyframes ur-star-pick { 0% { transform: scale(.6); } 60% { transform: scale(1.25); } 100% { transform: none; } }.ur-star-pick { display: inline-block; animation: ur-star-pick .32s cubic-bezier(.3,1.4,.5,1) backwards; animation-delay: calc(var(--sn, 0) * 60ms); }@media (prefers-reduced-motion: reduce){.ur-star-pick{animation:none!important}}`)

const PARTS = [['cleanliness', '청결'], ['location', '위치'], ['service', '서비스'], ['facility', '시설'], ['value', '가격']] as const
type Part = (typeof PARTS)[number][0]

function Stars({ label, val, onChange, big }: { label: string; val: number; onChange: (n: number) => void; big?: boolean }) {
  return (
    <div className="flex" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} onClick={() => onChange(n)} type="button" aria-label={`${label} ${n}점`} className={big ? 'p-2' : 'p-2 min-h-[44px]'}>
          <span key={n <= val ? `on${val}` : 'off'} className={n <= val ? 'ur-star-pick' : 'inline-block'} style={{ '--sn': n - 1 } as React.CSSProperties}>
            <StarIcon filled={n <= val} className={`${big ? 'w-9 h-9' : 'w-5 h-5'} ${n <= val ? 'text-amber-400 fill-amber-400' : 'text-gray-300 dark:text-gray-600'}`} />
          </span>
        </button>
      ))}
    </div>
  )
}

export default function StayReviewSheet({ booking, token, onClose, onSubmitted }: {
  booking: MyBooking; token: string; onClose: () => void; onSubmitted: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [overall, setOverall] = useState(0) // 처음부터 별 다섯을 채워 두지 않는다. 손님이 고른 점수만 보낸다
  const [parts, setParts] = useState<Record<Part, number>>({ cleanliness: 0, location: 0, service: 0, facility: 0, value: 0 })
  const [more, setMore] = useState(false)
  const [comment, setComment] = useState('')

  async function submit() {
    setSubmitting(true)
    try {
      const r = await api.post(`/api/group-buy/stays/bookings/${booking.id}/review`, {
        rating_overall: overall,
        rating_cleanliness: parts.cleanliness,
        rating_location: parts.location,
        rating_service: parts.service,
        rating_facility: parts.facility,
        rating_value: parts.value,
        comment: comment.trim(),
      }, { headers: { Authorization: `Bearer ${token}` } })
      if (r.data?.success) { toast.success('후기를 남겼어요'); onSubmitted() }
      else toast.error(r.data?.error || '후기를 남기지 못했어요. 다시 눌러 주세요')
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '후기를 남기지 못했어요. 다시 눌러 주세요')
    } finally { setSubmitting(false) }
  }

  return (
    <SheetShell
      title="숙소는 어땠나요?"
      sub={booking.product_name}
      onClose={onClose}
      locked={submitting}
      action={
        <button type="button" onClick={submit} disabled={submitting || !overall} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary">
          {submitting ? '남기는 중…' : overall ? '후기 남기기' : '별점을 골라 주세요'}
        </button>
      }
    >
      <div className="flex justify-center"><Stars big label="전체 별점" val={overall} onChange={setOverall} /></div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={5000} aria-label="한마디 (선택)" placeholder="좋았던 점을 적어 주세요 (선택)"
        className="mt-5 w-full resize-none rounded-xl border border-rule-strong bg-surface px-4 py-3 text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500" />
      <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="mt-2 flex min-h-[44px] w-full items-center justify-between text-[15px] font-medium text-gray-900 dark:text-white">
        항목별 별점
        <ChevronDown className={`h-4 w-4 text-gray-400 dark:text-gray-500 transition-transform ${more ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {more && PARTS.map(([k, label]) => (
        <div key={k} className="flex items-center justify-between">
          <span className="text-[15px] text-gray-700 dark:text-gray-200">{label}</span>
          <Stars label={label} val={parts[k]} onChange={(n) => setParts({ ...parts, [k]: n })} />
        </div>
      ))}
    </SheetShell>
  )
}
