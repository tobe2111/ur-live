/**
 * 🏨 이용권 등록 2단계 — 숙박을 고르면 가격 칸 대신 **숙소 유형 · 체크인/아웃 · 객실** (2026-11-03 숙소 통일 ①)
 *
 * 종전엔 '숙박' 을 고르면 이 폼이 객실 없는 숙소를 만들었고, 진짜 숙소 등록은 5월에 만든 별도 화면이었다
 * (매장 연결 없이 주소를 손으로 다시 치고, 임시저장도 없고, 객실은 저장 뒤 다른 화면에서). 이제 같은 위저드 안에서
 * 끝난다 — 매장은 1단계가 이미 골랐다. 판매가는 객실 평일가 최저값으로 자동(`stayFromPrice`).
 * 달력(날짜별 요금·막기)은 등록 뒤 [수정] 에서 — 여기서는 객실 기본값만 받는다.
 */
import { Minus, Plus } from 'lucide-react'
import type { VoucherForm } from './voucher-form'
import StayAmenityPicker from './StayAmenityPicker'
import StaySaleFields from './StaySaleFields'
import { stayChip } from './stay-chip'
import { STAY_PROPERTY_TYPES, emptyRoom, stayFromPrice, type StayRoomDraft } from './booking-mode'
import { formatNumber } from '@/utils/format'
import { DateInput } from '@/components/ui/date-input'

const INPUT = 'w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none'

/** 몇 명·몇 개 — 치지 않고 누른다. */
function Count({ label, value, min, unit, onChange }: { label: string; value: number; min: number; unit: string; onChange: (n: number) => void }) {
  const btn = 'flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-gray-900 disabled:text-gray-400'
  return (
    <div className="flex min-h-[52px] items-center gap-2" role="group" aria-label={label}>
      <span className="min-w-0 flex-1 text-[15px] text-gray-900">{label}</span>
      <button type="button" aria-label={`${label} 줄이기`} disabled={value <= min} onClick={() => onChange(value - 1)} className={btn}><Minus className="h-4 w-4" /></button>
      <span aria-live="polite" className="w-12 text-center text-[16px] font-semibold tabular-nums text-gray-900">{value}{unit}</span>
      <button type="button" aria-label={`${label} 늘리기`} onClick={() => onChange(value + 1)} className={btn}><Plus className="h-4 w-4" /></button>
    </div>
  )
}

export default function StayRoomsFields({ form, update }: {
  form: VoucherForm
  update: (key: keyof VoucherForm, value: unknown) => void
}) {
  const rooms = form.stay_rooms
  const setRooms = (next: StayRoomDraft[]) => {
    update('stay_rooms', next)
    // 판매가 = 객실 평일가 최저 — 카드·검색이 '1박 N원~' 으로 쓴다. 정가는 따로 없으니 같은 값.
    const from = stayFromPrice(next)
    update('price', from)
    update('original_price', from)
  }
  const patch = (i: number, p: Partial<StayRoomDraft>) => setRooms(rooms.map((r, j) => (j === i ? { ...r, ...p } : r)))
  // 쉼표를 붙여 보여 준다 — 종전엔 '120,000' 이라고 치면 0 이 됐다.
  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0

  return (
    <div className="space-y-6" data-stay-rooms>
      <div role="group" aria-label="숙소 종류" className="grid grid-cols-3 gap-2">
        {STAY_PROPERTY_TYPES.map((p) => (
          <button key={p.value} type="button" aria-pressed={form.stay_property_type === p.value} onClick={() => update('stay_property_type', p.value)}
            className={stayChip(form.stay_property_type === p.value)}>{p.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-gray-700">체크인
          <DateInput type="time" value={form.stay_check_in} onChange={(e) => update('stay_check_in', e.target.value)} className={`${INPUT} mt-1`} />
        </label>
        <label className="block text-sm font-medium text-gray-700">체크아웃
          <DateInput type="time" value={form.stay_check_out} onChange={(e) => update('stay_check_out', e.target.value)} className={`${INPUT} mt-1`} />
        </label>
      </div>

      <div className="border-t border-rule">
        {rooms.map((r, i) => (
          <div key={i} className="space-y-3 border-b border-rule py-5">
            <div className="flex items-center justify-between">
              <p className="text-[16px] font-semibold text-gray-900">객실{rooms.length > 1 ? ` ${i + 1}` : ''}</p>
              {rooms.length > 1 && (
                <button type="button" onClick={() => setRooms(rooms.filter((_, j) => j !== i))} className="-my-3 min-h-[44px] px-2 text-[13px] text-gray-500">빼기</button>
              )}
            </div>
            <input value={r.name} aria-label="객실 이름" onChange={(e) => patch(i, { name: e.target.value })} placeholder="객실 이름 (예: 오션뷰 더블)" className={INPUT} />
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-medium text-gray-700">평일 1박(원)<input inputMode="numeric" value={r.price_weekday ? formatNumber(r.price_weekday) : ''}
                onChange={(e) => { const n = num(e.target.value); /* 주말은 따로 적기 전까지 평일을 따라간다 */ patch(i, { price_weekday: n, ...(r.price_weekend === r.price_weekday ? { price_weekend: n } : {}) }) }} className={`${INPUT} mt-1`} /></label>
              <label className="text-sm font-medium text-gray-700">주말 1박(원)<input inputMode="numeric" value={r.price_weekend ? formatNumber(r.price_weekend) : ''} onChange={(e) => patch(i, { price_weekend: num(e.target.value) })} className={`${INPUT} mt-1`} /></label>
            </div>
            <div>
              {/* 최대가 기준보다 작아질 수 없다 — 기준을 올리면 같이 오른다. */}
              <Count label="기준 인원" unit="명" min={1} value={r.base_guests} onChange={(n) => patch(i, { base_guests: n, max_guests: Math.max(n, r.max_guests) })} />
              <Count label="최대 인원" unit="명" min={r.base_guests} value={r.max_guests} onChange={(n) => patch(i, { max_guests: n })} />
              <Count label="같은 객실 수" unit="개" min={1} value={r.inventory} onChange={(n) => patch(i, { inventory: n })} />
            </div>
          </div>
        ))}
        <button type="button" onClick={() => setRooms([...rooms, emptyRoom()])}
          className="flex min-h-[52px] w-full items-center gap-2 border-b border-rule text-[15px] font-medium text-brand-text">
          <Plus className="h-4 w-4" /> 객실 추가
        </button>
      </div>
      <StaySaleFields mode={form.stay_sale_mode} validityDays={form.stay_validity_days} note={form.stay_use_note}
        onChange={(p) => { if (p.mode !== undefined) update('stay_sale_mode', p.mode); if (p.validityDays !== undefined) update('stay_validity_days', p.validityDays); if (p.note !== undefined) update('stay_use_note', p.note) }} />
      <StayAmenityPicker amenities={form.stay_amenities} roomAmenities={form.stay_room_amenities} onChange={(f, v) => update(f, v)} />
    </div>
  )
}
