/**
 * 🏨 숙소 시설 고르기 — 이용권 등록 위저드 안으로 옮겨 왔다 (2026-11-03 숙소 통일 ①)
 * 고른 시설은 상세의 '서비스 및 부대시설'에 뜬다(2026-10-31 대표 *"업로드할 때도 선택이 되어야"*).
 * 🧹 2026-12-24: 이모지 큰 타일 → 칩. 못 불러오면 칸이 통째로 사라져 시설을 고를 수 있는 줄도 몰랐다 → 다시 부르기.
 */
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { stayChip } from './stay-chip'

interface Amenity { code: string; label_ko: string; category: string }

export default function StayAmenityPicker({ amenities, roomAmenities, onChange }: {
  amenities: string[]; roomAmenities: string[]
  onChange: (field: 'stay_amenities' | 'stay_room_amenities', next: string[]) => void
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = useApiQuery<Amenity[]>(['seller', 'stays-amenities'], '/api/seller/stays-amenities', { select: (r: any) => (r?.success ? r.data || [] : []) })
  const list = q.data ?? []
  const groups: Array<{ field: 'stay_amenities' | 'stay_room_amenities'; title: string; items: Amenity[]; on: string[] }> = [
    { field: 'stay_amenities', title: '숙소 시설', items: list.filter((a) => a.category === 'property' || a.category === 'service'), on: amenities },
    { field: 'stay_room_amenities', title: '객실 시설', items: list.filter((a) => a.category === 'room'), on: roomAmenities },
  ]
  if (q.isError) {
    return (
      <button type="button" onClick={() => void q.refetch()} className="flex min-h-[48px] w-full items-center justify-between text-left text-[15px] text-gray-900">
        시설 목록을 못 불러왔어요 <span className="font-medium text-brand-text">다시 부르기</span>
      </button>
    )
  }
  return (
    <div className="space-y-5" data-stay-amenities>
      {groups.filter((g) => g.items.length > 0).map((g) => (
        <div key={g.field} role="group" aria-label={g.title}>
          <p className="mb-2 text-sm font-medium text-gray-700">{g.title}</p>
          <div className="flex flex-wrap gap-2">
            {g.items.map((a) => {
              const on = g.on.includes(a.code)
              return (
                <button key={a.code} type="button" aria-pressed={on} className={stayChip(on)}
                  onClick={() => onChange(g.field, on ? g.on.filter((c) => c !== a.code) : [...g.on, a.code])}>{a.label_ko}</button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
