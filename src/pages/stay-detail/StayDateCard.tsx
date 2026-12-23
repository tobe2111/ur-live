/**
 * 🗓️ 숙소 날짜·인원 카드 (2026-12-23 `StayDateGuestPicker` 에서 옮김). 처음 화면에는 이 카드만 있으면 되고,
 * 달력은 누를 때 받는다(`StayDatePicker`). 달력이 온 뒤에도 같은 카드라 자리가 움직이지 않는다.
 */
import { FieldCard, FieldSplit, FieldRow, FieldNote } from '@/components/ticket/FieldCard'

export const WEEK = ['일', '월', '화', '수', '목', '금', '토']
export const parseIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
export const nightsBetween = (a: string, b: string) => Math.max(1, Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / 86400000))
export const fmtMd = (s: string) => { const d = parseIso(s); return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` }
export const dow = (s: string) => WEEK[parseIso(s).getDay()]

export interface StayDateCardProps {
  checkIn: string; checkOut: string; guests: number; kids?: number
  checkInTime?: string | null; checkOutTime?: string | null
  onDate: () => void; onGuest: () => void
}

export default function StayDateCard({ checkIn, checkOut, guests, kids = 0, checkInTime, checkOutTime, onDate, onGuest }: StayDateCardProps) {
  return (
    /* 🎫 2026-09-14 대표 확정 **안 B(분할 카드형)** — 시안 승인 후 구현.
        종전: 48px 트리거 두 개가 각자 테두리를 두르고, 바깥 카드가 또 테두리를 둘러 **세 겹**이었다.
        값(고른 날짜·인원)인데 라벨 없이 가운데 정렬이라 '누를 버튼'으로 읽혔고, 날짜·박수가
        14px 한 줄에 다 들어가 좁으면 통째로 잘렸다.
        ⇒ 테두리 0 카드 한 장 안에서 [체크인 → 1박 → 체크아웃] / [인원] / [시각 각주].
        가운데 배지가 두 날짜의 관계를 말하므로 박수를 **다른 줄에서 또 말하지 않는다**.
        부품은 공구 상세와 공유한다(`components/ticket/FieldCard`). */
    <FieldCard>
      <FieldSplit
        leftLabel="체크인" leftValue={fmtMd(checkIn)} leftSub={dow(checkIn)}
        badge={`${nightsBetween(checkIn, checkOut)}박`}
        rightLabel="체크아웃" rightValue={fmtMd(checkOut)} rightSub={dow(checkOut)}
        onClick={onDate}
      />
      <FieldRow
        divider label="인원"
        value={`성인 ${Math.max(1, guests)}${kids > 0 ? `, 아동 ${kids}` : ''}`}
        onClick={onGuest}
      />
      {checkInTime && checkOutTime ? (
        <FieldNote>체크인 {checkInTime} · 체크아웃 {checkOutTime}</FieldNote>
      ) : null}
    </FieldCard>
  )
}
