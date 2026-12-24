/**
 * 🗓️ 예약 잡기 — 날짜 하나, 시간 하나를 눌러서 고른다 (2026-12-24)
 *
 * 종전엔 달력을 열어 아무 날이나 골라 보고 "예약 가능한 시간이 없습니다" 를 반복해서 만났다.
 * ⇒ 서버가 알려 주는 **여는 요일만** 날짜로 늘어놓고, 가장 가까운 날을 미리 골라 둔다.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { stayYmd } from '@/shared/stays-early'
import { stayDateText } from '@/shared/stay-day-prices'
import SheetShell from '@/pages/my-orders/SheetShell'

interface Slot { id: number; start_time: string; end_time: string; remaining: number }
export interface BookingTarget { order_id: number; product_id: number; product_name: string }

/** 오늘부터 `span` 일 안에서 여는 요일에 해당하는 날들(최대 `max` 일). */
export function openDates(openDays: readonly number[], today: (offset: number) => string, span = 28, max = 14): string[] {
  const out: string[] = []
  for (let i = 0; i < span && out.length < max; i++) {
    const d = today(i)
    if (openDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay())) out.push(d)
  }
  return out
}

const FIELD = 'w-full px-4 py-3 border border-rule-strong rounded-xl bg-surface text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500'
const chip = (on: boolean) => `min-h-[44px] rounded-xl text-[15px] font-medium transition-colors ${on ? 'bg-brand text-white' : 'bg-gray-100 dark:bg-white/[0.06] text-gray-900 dark:text-white'}`

export default function BookingSheet({ item, onClose, onBooked }: { item: BookingTarget; onClose: () => void; onBooked: () => void }) {
  const { t } = useTranslation()
  const [days, setDays] = useState<string[] | null>(null)
  const [date, setDate] = useState('')
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const [slot, setSlot] = useState<Slot | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(() => localStorage.getItem('user_name') || '')
  const [phone, setPhone] = useState(() => localStorage.getItem('user_phone') || '')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    let live = true
    setSlots(null); setSlot(null)
    const ask = date || stayYmd(0)
    api.get(`/api/products/${item.product_id}/available-slots`, { params: { date: ask } }).then((r) => {
      if (!live) return
      const found: Slot[] = r.data?.data?.slots || []
      if (date) { setSlots(found); return }
      const list = openDates(r.data?.data?.open_days || [], stayYmd)
      // 오늘 남은 시간이 없으면 다음 여는 날부터.
      const usable = list[0] === ask && found.length === 0 ? list.slice(1) : list
      setDays(usable)
      if (usable.length) setDate(usable[0])
      else setSlots([])
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [item.product_id, date, tries])

  const digits = phone.replace(/\D/g, '')
  const missing = useMemo(() => {
    if (!slot) return t('myAppointments.pickTime', { defaultValue: '시간을 골라 주세요' })
    if (name.trim().length < 2) return t('myAppointments.nameRequired', { defaultValue: '이름을 적어 주세요' })
    if (!/^\d{10,11}$/.test(digits)) return t('myAppointments.phoneRequired', { defaultValue: '전화번호를 적어 주세요' })
    return ''
  }, [slot, name, digits, t])

  async function submit() {
    if (missing || !slot || busy) return
    setBusy(true)
    const fail = t('myAppointments.bookFailed', { defaultValue: '예약하지 못했어요. 다시 눌러 주세요' })
    try {
      const res = await api.post('/api/appointments/book', {
        product_id: item.product_id, order_id: item.order_id, booking_date: date,
        start_time: slot.start_time, end_time: slot.end_time,
        user_name: name.trim(), user_phone: digits, notes: notes.trim() || undefined,
      })
      if (res.data?.success) { toast.success(t('myAppointments.booked', { defaultValue: '예약했어요' })); onBooked() }
      else toast.error(res.data?.error || fail)
    } catch (e: unknown) {
      toast.error((e as { response?: { data?: { error?: string } } }).response?.data?.error || fail)
    } finally { setBusy(false) }
  }

  const none = days?.length === 0
  return (
    <SheetShell
      title={t('myAppointments.modalTitle', { defaultValue: '언제 갈까요?' })}
      sub={item.product_name}
      onClose={onClose}
      locked={busy}
      action={!none && !failed && (
        <button type="button" onClick={submit} disabled={busy || !!missing} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary">
          {busy ? t('myAppointments.submitting', { defaultValue: '예약하는 중…' })
            : missing || t('myAppointments.submit', { defaultValue: '{{when}} 예약하기', when: `${stayDateText(date)} ${slot?.start_time}` })}
        </button>
      )}
    >
      {failed ? (
        <button type="button" onClick={() => { setFailed(false); setTries((n) => n + 1) }} className="w-full min-h-[44px] text-[15px] font-medium text-brand-text">
          {t('myAppointments.loadFailed', { defaultValue: '시간을 불러오지 못했어요. 다시 불러오기' })}
        </button>
      ) : none ? (
        <p className="py-5 text-[15px] text-gray-500 dark:text-gray-400">{t('myAppointments.noDays', { defaultValue: '지금은 열린 시간이 없어요. 매장에 문의해 주세요' })}</p>
      ) : (
        <>
          <div role="radiogroup" aria-label={t('myAppointments.dateLabel', { defaultValue: '날짜' })} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 scrollbar-hide">
            {(days ?? ['', '', '', '']).map((d, i) => (
              <button key={d || i} type="button" role="radio" aria-checked={!!d && d === date} disabled={!d} onClick={() => setDate(d)} className={`shrink-0 px-4 ${chip(!!d && d === date)}`}>
                {d ? stayDateText(d) : '\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0'}
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label={t('myAppointments.slotLabel', { defaultValue: '시간' })} className="mt-5 grid min-h-[44px] grid-cols-4 gap-2">
            {slots?.map((s) => (
              <button key={s.start_time} type="button" role="radio" aria-checked={slot?.start_time === s.start_time} onClick={() => setSlot(s)} className={`tabular-nums ${chip(slot?.start_time === s.start_time)}`}>
                {s.start_time}
              </button>
            ))}
            {slots?.length === 0 && days && (
              <p className="col-span-4 self-center text-[15px] text-gray-500 dark:text-gray-400">{t('myAppointments.slotsEmpty', { defaultValue: '이날은 자리가 다 찼어요' })}</p>
            )}
          </div>
          <div className="mt-5 space-y-2">
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={FIELD}
              aria-label={t('myAppointments.nameLabel', { defaultValue: '이름' })} placeholder={t('myAppointments.nameLabel', { defaultValue: '이름' })} />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" className={FIELD}
              aria-label={t('myAppointments.phoneLabel', { defaultValue: '전화번호' })} placeholder={t('myAppointments.phoneLabel', { defaultValue: '전화번호' })} />
            <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className={FIELD}
              aria-label={t('myAppointments.notesLabel', { defaultValue: '매장에 남길 말 (선택)' })} placeholder={t('myAppointments.notesLabel', { defaultValue: '매장에 남길 말 (선택)' })} />
          </div>
        </>
      )}
    </SheetShell>
  )
}
