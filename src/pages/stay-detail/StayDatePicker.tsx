/**
 * 📦 날짜·인원 고르기 — 카드를 먼저 그리고 달력은 손이 닿을 때 받는다 (2026-12-23 화면 예산 +2.5KB → 줄임).
 * 손가락이 닿는 순간 받기 시작해 떼기 전에 대개 도착한다. 못 받으면 카드가 남아 다시 누를 수 있다.
 */
import { useState, type ComponentProps, type ComponentType } from 'react'
import { toast } from '@/hooks/useToast'
import type StayDateGuestPicker from './StayDateGuestPicker'
import StayDateCard from './StayDateCard'

type Props = ComponentProps<typeof StayDateGuestPicker>
const load = () => import('./StayDateGuestPicker').then((m) => m.default)

export default function StayDatePicker(props: Props) {
  const [ready, setReady] = useState<{ Picker: ComponentType<Props>; open: 'date' | 'guest' } | null>(null)
  const start = (open: 'date' | 'guest') => { load().then((Picker) => setReady({ Picker, open })).catch(() => toast.error('달력을 불러오지 못했어요. 다시 눌러 주세요')) }
  if (ready) return <ready.Picker {...props} startOpen={ready.open} />
  return (
    <div onPointerEnter={() => { void load().catch(() => { /* 누를 때 다시 받는다 */ }) }} onPointerDown={() => { void load().catch(() => { /* 위와 같다 */ }) }}>
      <StayDateCard {...props} onDate={() => start('date')} onGuest={() => start('guest')} />
    </div>
  )
}
