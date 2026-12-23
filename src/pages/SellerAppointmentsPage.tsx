/**
 * 🗓️ 받은 예약 (2026-05-21 신설 · 2026-12-24 단순화) — `/seller/appointments`
 *   종전엔 상태 칩 다섯 개를 먼저 고르고, 목록은 **먼 날부터** 나왔다(다음에 올 손님이 맨 아래).
 *   지금은 날짜별로 가까운 순서다. 시각이 지났는데 처리 안 한 예약은 맨 위에서 왔는지 묻는다.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import NextStep from '@/pages/owner-kit/NextStep'
import { EmbeddedFrame } from './seller-bookings/EmbeddedFrame'
import { confirmDialog } from '@/components/ui/confirm-dialog'

export interface Appointment {
  id: number
  product_name: string
  user_id: string
  user_name: string | null
  user_phone: string | null
  booking_date: string
  start_time: string
  end_time: string
  status: 'confirmed' | 'cancelled' | 'no_show' | 'completed'
}

const DONE: Record<string, string> = { cancelled: '취소', no_show: '안 왔어요', completed: '다녀갔어요', confirmed: '예약' }
const kst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString()

/** 다음에 올 손님부터. 이미 시작 시각이 지난 예약은 `late` 로 따로 뺀다. 날짜·시각은 한국 기준 문자열이다. */
export function splitByDay(items: Appointment[], now = Date.now()): { late: Appointment[]; days: Array<{ date: string; items: Appointment[] }> } {
  const nowKey = kst(now).slice(0, 16)
  const key = (a: Appointment) => `${a.booking_date}T${a.start_time}`
  const sorted = [...items].sort((a, b) => key(a).localeCompare(key(b)))
  const days: Array<{ date: string; items: Appointment[] }> = []
  for (const a of sorted.filter((x) => key(x) > nowKey)) {
    const last = days[days.length - 1]
    if (last?.date === a.booking_date) last.items.push(a)
    else days.push({ date: a.booking_date, items: [a] })
  }
  return { late: sorted.filter((x) => key(x) <= nowKey), days }
}

export function dayLabel(date: string, now = Date.now()): string {
  if (date === kst(now).slice(0, 10)) return '오늘'
  if (date === kst(now + 86400_000).slice(0, 10)) return '내일'
  const d = new Date(`${date}T00:00:00Z`)
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${'일월화수목금토'[d.getUTCDay()]})`
}

export default function SellerAppointmentsPage({ embedded = false }: { embedded?: boolean } = {}) {
  // 🗓️ 2026-11-04 (대표 "합쳐"): 사장님 예약 화면 하나(`SellerBookingsPage`)에 들어갈 때는 바깥 틀을 그 화면이 한 번만 그린다.
  const Frame = embedded ? EmbeddedFrame : SellerLayout
  const navigate = useNavigate()
  const [past, setPast] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)
  const q = useApiQuery<Appointment[]>(['seller', 'appointments', past ? 'all' : 'confirmed'], '/api/seller/appointments',
    { params: past ? {} : { status: 'confirmed' }, select: (r: any) => (r?.success ? r.data || [] : []) })
  const items = q.data ?? []

  useEffect(() => {
    if (!localStorage.getItem('seller_token')) navigate('/seller/login')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function mark(a: Appointment, came: boolean) {
    const who = a.user_name || '손님'
    if (!(await confirmDialog(came ? `${who} 님이 다녀갔나요?` : { message: `${who} 님이 오지 않았나요? 바꾸면 되돌릴 수 없어요.`, danger: true }))) return
    setBusy(a.id)
    try {
      const res = await api.patch(`/api/seller/appointments/${a.id}/${came ? 'complete' : 'no-show'}`)
      if (res.data?.success) { toast.success(came ? '다녀간 것으로 바꿨어요' : '안 온 것으로 바꿨어요'); void q.refetch() }
      else toast.error(res.data?.error || '바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요')
    } catch { toast.error('바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요') }
    finally { setBusy(null) }
  }

  const row = (a: Appointment, mode: 'next' | 'today' | 'ask' | 'past') => (
    <li key={a.id} className="py-3">
      <div className="flex items-center gap-3">
        <span className="w-[52px] shrink-0 text-[16px] font-bold tabular-nums text-ink">{a.start_time}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-ink">{a.user_name || '손님'}</span>
          <span className="block truncate text-[13px] text-ink-soft">{mode === 'next' || mode === 'today' ? '' : `${dayLabel(a.booking_date)} · `}{a.product_name}</span>
        </span>
        {mode === 'past' ? <span className="shrink-0 text-[13px] text-ink-soft">{DONE[a.status]}</span>
          : a.user_phone && <a href={`tel:${a.user_phone}`} className="flex min-h-[44px] shrink-0 items-center px-2 text-[15px] font-medium text-brand-text">전화</a>}
      </div>
      {(mode === 'ask' || mode === 'today') && (
        <div className="mt-2 grid grid-cols-2 gap-2 pl-[64px]">
          <button type="button" disabled={busy !== null} onClick={() => void mark(a, false)} className="ur-btn ur-btn-sm ur-btn-secondary">안 왔어요</button>
          <button type="button" disabled={busy !== null} onClick={() => void mark(a, true)} className={`ur-btn ur-btn-sm ${mode === 'ask' ? 'ur-btn-primary' : 'ur-btn-secondary'}`}>다녀갔어요</button>
        </div>
      )}
    </li>
  )

  const { late, days } = splitByDay(past ? [] : items)
  const history = past ? [...items].filter((a) => a.status !== 'confirmed') : []
  const group = (title: string, children: React.ReactNode) => (
    <section key={title} className="pb-5">
      <h2 className="pb-1 text-[16px] font-semibold text-ink">{title}</h2>
      <ul className="divide-y divide-rule border-t border-rule">{children}</ul>
    </section>
  )

  return (
    <Frame title="예약 관리">
      <div className="mx-auto max-w-5xl"><div className="max-w-xl">
        {q.isLoading ? <DashboardLoading /> : q.isError ? (
          <p className="py-12 text-center text-[15px] text-ink-soft">불러오지 못했어요.{' '}
            <button type="button" onClick={() => { void q.refetch() }} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : past ? (
          history.length === 0 ? <NextStep title="지난 예약이 없어요" /> : group('지난 예약', history.map((a) => row(a, 'past')))
        ) : items.length === 0 ? (
          <NextStep title="다가오는 예약이 없어요" desc="예약 받을 시간은 이용권마다 정해요."
            action={{ label: '내 이용권 보기', onClick: () => navigate('/seller/group-buy') }} />
        ) : (
          <>
            {late.length > 0 && group('손님이 왔나요?', late.map((a) => row(a, 'ask')))}
            {days.map((d) => group(dayLabel(d.date), d.items.map((a) => row(a, dayLabel(d.date) === '오늘' ? 'today' : 'next'))))}
          </>
        )}
        {!q.isLoading && !q.isError && (
          <button type="button" onClick={() => setPast(!past)} className="mx-auto block min-h-[44px] px-3 text-[13px] font-medium text-ink-soft">
            {past ? '다가오는 예약 보기' : '지난 예약 보기'}
          </button>
        )}
      </div></div>
    </Frame>
  )
}
