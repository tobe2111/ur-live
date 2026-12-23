/**
 * 🗓️ 예약 시간 — 손님이 결제한 뒤 고를 수 있는 시간을 요일별로 정한다 (`/seller/products/:id/booking-slots`)
 *
 *   🧭 2026-12-23 (대표 *"심플하게 보여야하고, 세련되게"*): 종전엔 '슬롯' 을 한 줄에 하나씩 적었다 — 월~금 9시부터 6시까지면
 *   45줄이다. 이제 **요일 · 몇 시부터 몇 시까지 · 몇 분씩** 만 고르면 시간이 만들어지고, 저장 전에 그 시간이 그대로 보인다.
 *   같은 시간을 또 더하면 뺀다(서버도 막는다) — 종전엔 누른 만큼 겹쳐 쌓였다.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { X } from 'lucide-react'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { DateInput } from '@/components/ui/date-input'
import { dayTimes, newSlots, type SavedSlot } from './seller-booking-slots/model'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-slot', `@keyframes ur-slot-in { from { transform: scale(.7); opacity: 0; } to { transform: none; opacity: 1; } }.ur-slot-in { animation: ur-slot-in .28s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-slot-in { animation: none; } }`)

const DAYS = ['일', '월', '화', '수', '목', '금', '토']
/** 월요일부터 보여 준다 — 사장님은 한 주를 월요일부터 센다. */
const WEEK = [1, 2, 3, 4, 5, 6, 0]
const LENGTHS: Array<[number, string]> = [[30, '30분'], [60, '1시간'], [90, '1시간 반'], [120, '2시간']]
const CHIP = 'h-10 rounded-lg text-[13px] font-medium transition-colors'
const on = (v: boolean) => (v ? 'bg-brand text-white' : 'bg-gray-100 text-gray-700')

export default function SellerBookingSlotsPage() {
  const { id: productId } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: slots = [], isLoading, isError, refetch } = useApiQuery<SavedSlot[]>(
    ['seller', 'booking-slots', productId], `/api/seller/products/${productId}/booking-slots`,
    { enabled: !!productId, select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5])
  const [open, setOpen] = useState('10:00')
  const [close, setClose] = useState('19:00')
  const [length, setLength] = useState(60)
  const [capacity, setCapacity] = useState(1)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const times = useMemo(() => dayTimes(open, close, length), [open, close, length])
  const fresh = useMemo(() => newSlots(days, times, capacity, slots), [days, times, capacity, slots])
  const byDay = WEEK.map((d) => ({ d, list: slots.filter((s) => s.day_of_week === d) })).filter((g) => g.list.length > 0)

  async function save() {
    if (!fresh.length || saving) return
    setSaving(true)
    try {
      const r = await api.post(`/api/seller/products/${productId}/booking-slots`, { slots: fresh })
      if (!r.data?.success) throw new Error(r.data?.error)
      toast.success(`예약 시간 ${r.data.data.inserted}개를 더했어요`)
      await refetch()
    } catch (e) {
      const ax = e as { response?: { data?: { error?: string } }; message?: string }
      toast.error(ax.response?.data?.error || '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요')
    } finally { setSaving(false) }
  }

  async function remove(s: SavedSlot) {
    if (!(await confirmDialog({ message: `${DAYS[s.day_of_week]}요일 ${s.start_time} 시간을 뺄까요?`, danger: true }))) return
    try {
      await api.delete(`/api/seller/products/${productId}/booking-slots/${s.id}`)
      await refetch()
    } catch { toast.error('빼지 못했어요. 잠시 뒤 다시 눌러 주세요') }
  }

  return (
    <SellerLayout title="예약 시간">
      <div className="mx-auto max-w-2xl space-y-3" data-testid="booking-times">
        <section className="rounded-xl bg-white p-4">
          <h2 className="text-[16px] font-semibold text-gray-900">시간 더하기</h2>

          <p className="mt-5 text-[13px] font-medium text-gray-700">요일</p>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {WEEK.map((d) => (
              <button key={d} type="button" aria-pressed={days.includes(d)} aria-label={`${DAYS[d]}요일`}
                onClick={() => setDays((v) => (v.includes(d) ? v.filter((x) => x !== d) : [...v, d]))} className={`${CHIP} ${on(days.includes(d))}`}>{DAYS[d]}</button>
            ))}
          </div>

          <p className="mt-5 text-[13px] font-medium text-gray-700">몇 시부터 몇 시까지</p>
          <div className="mt-2 flex items-center gap-2">
            <DateInput type="time" value={open} onChange={(e) => setOpen(e.target.value)} aria-label="시작 시각" className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 text-[15px] text-gray-900" />
            <span className="text-[13px] text-gray-500">부터</span>
            <DateInput type="time" value={close} onChange={(e) => setClose(e.target.value)} aria-label="끝 시각" className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 text-[15px] text-gray-900" />
            <span className="text-[13px] text-gray-500">까지</span>
          </div>

          <p className="mt-5 text-[13px] font-medium text-gray-700">한 번에 걸리는 시간</p>
          <div className="mt-2 grid grid-cols-4 gap-1">
            {LENGTHS.map(([m, label]) => <button key={m} type="button" aria-pressed={length === m} onClick={() => setLength(m)} className={`${CHIP} ${on(length === m)}`}>{label}</button>)}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <span className="text-[13px] font-medium text-gray-700">같은 시간에 받을 팀</span>
            <span className="flex items-center gap-3">
              <button type="button" aria-label="한 팀 줄이기" disabled={capacity <= 1} onClick={() => setCapacity((n) => n - 1)} className="h-10 w-10 rounded-lg bg-gray-100 text-[16px] text-gray-700 disabled:opacity-40">-</button>
              <span className="w-10 text-center text-[15px] font-medium tabular-nums text-gray-900">{capacity}팀</span>
              <button type="button" aria-label="한 팀 늘리기" disabled={capacity >= 100} onClick={() => setCapacity((n) => n + 1)} className="h-10 w-10 rounded-lg bg-gray-100 text-[16px] text-gray-700 disabled:opacity-40">+</button>
            </span>
          </div>

          {times.length > 0 && (
            <div className="mt-5 border-t border-rule pt-3" data-testid="booking-preview">
              <p className="text-[12px] text-gray-500">손님은 이 시간 중에서 골라요</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {times.map(([s], i) => <span key={`${length}-${s}`} className="ur-slot-in rounded-lg bg-brand-tint px-2 py-1 text-[12px] font-medium tabular-nums text-brand-text" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>{s}</span>)}
              </div>
            </div>
          )}
          <button type="button" onClick={save} disabled={saving || fresh.length === 0} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary mt-5" data-testid="booking-save">
            {saving ? '저장하는 중' : fresh.length > 0 ? `예약 시간 ${fresh.length}개 더하기` : days.length === 0 ? '요일을 골라 주세요' : times.length === 0 ? '시각을 확인해 주세요' : '이미 있는 시간이에요'}
          </button>
        </section>

        <section className="rounded-xl bg-white p-4">
          <h2 className="text-[16px] font-semibold text-gray-900">지금 받는 시간</h2>
          {isLoading ? <DashboardLoading /> : isError ? (
            <p className="py-6 text-[13px] text-gray-500">불러오지 못했어요. <button type="button" onClick={() => refetch()} className="font-medium text-brand-text">다시 불러오기</button></p>
          ) : byDay.length === 0 ? (
            <p className="py-6 text-[13px] text-gray-500">아직 정한 시간이 없어요. 시간을 더하면 이 상품은 예약을 받아요.</p>
          ) : (
            <ul className="mt-2 divide-y divide-rule">
              {byDay.map(({ d, list }) => (
                <li key={d} className="flex gap-3 py-3">
                  <span className="w-6 shrink-0 pt-2 text-[15px] font-medium text-gray-900">{DAYS[d]}</span>
                  <span className="flex min-w-0 flex-1 flex-wrap gap-2">
                    {list.map((s) => (
                      <button key={s.id} type="button" onClick={() => remove(s)} aria-label={`${DAYS[d]}요일 ${s.start_time} 빼기`}
                        className="ur-slot-in flex h-9 items-center gap-1 rounded-lg bg-gray-100 px-2 text-[13px] tabular-nums text-gray-900">
                        {s.start_time}{s.capacity > 1 && <span className="text-[12px] text-gray-500">{s.capacity}팀</span>}<X className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </SellerLayout>
  )
}
