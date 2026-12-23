/**
 * 🏨 숙소 상세 정보 칸 — 숙소 소개 · 서비스 및 부대시설 · 취소 정책 · 지도 위치 (2026-12-20 플레이가비 세팅 문의)
 *
 * 서버(`PUT /api/seller/stays/:id`)는 이 칸들을 2026-05 부터 받고 있었는데 **수정 화면에 입력칸이 없었다.**
 * 그래서 등록 때 값(소개 3줄 · 시설 빈칸 · 기본 취소 정책 · 좌표 없음 → 지도 '로딩 중')이 그대로 손님 화면에 남았고,
 * 에이전시도 사장님도 고칠 방법이 없었다. 저장은 `StayManagePanel` 의 [저장] 하나가 한다(이 부품은 값만 바꾼다).
 */
import AddressField from '@/components/address/AddressField'
import StayAmenityPicker from '../seller-meal-voucher/StayAmenityPicker'
import { STAY_CANCEL_POLICIES } from '@/shared/stay-cancel-policy'
import { Select } from '@/components/ui/select'

export interface StayDetailsValue {
  description_full?: string | null
  amenities?: string[] | string | null
  room_amenities?: string[] | string | null
  cancellation_policy?: string | null
  custom_cancellation_text?: string | null
  address?: string | null
  latitude?: number | null
  longitude?: number | null
}

const INPUT = 'w-full px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-900'
const LABEL = 'block text-xs font-semibold text-gray-700 mb-1.5'

/** 서버는 시설 목록을 JSON 문자열로 준다 — 고르기 칸은 배열이 필요하다. */
export function parseAmenityList(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string')
  if (typeof v !== 'string' || !v.trim()) return []
  try { const a = JSON.parse(v); return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : [] } catch { return [] }
}

export default function StayDetailsFields({ value, onChange }: { value: StayDetailsValue; onChange: (patch: Partial<StayDetailsValue>) => void }) {
  const hasCoords = Number.isFinite(Number(value.latitude)) && Number(value.latitude) !== 0

  return (
    <div className="space-y-4 pt-2" data-stay-details-fields>
      <div>
        <label className={LABEL}>숙소 소개</label>
        <textarea value={value.description_full || ''} maxLength={5000} rows={8}
          onChange={(e) => onChange({ description_full: e.target.value })}
          placeholder="손님 화면 '숙소 소개'에 그대로 보여요. 위치·객실 구성·편의시설·반려동물 규정 등"
          className={INPUT} />
      </div>

      <StayAmenityPicker amenities={parseAmenityList(value.amenities)} roomAmenities={parseAmenityList(value.room_amenities)}
        onChange={(field, next) => onChange(field === 'stay_amenities' ? { amenities: next } : { room_amenities: next })} />

      <div>
        <label className={LABEL}>취소 정책</label>
        <Select value={value.cancellation_policy || 'standard'} onChange={(e) => onChange({ cancellation_policy: e.target.value })} className={INPUT}>
          {STAY_CANCEL_POLICIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </Select>
        <p className="mt-1 text-[12px] text-gray-500">손님이 취소하면 고른 정책대로 자동 환불돼요.</p>
        <textarea value={value.custom_cancellation_text || ''} maxLength={500} rows={2}
          onChange={(e) => onChange({ custom_cancellation_text: e.target.value })}
          placeholder="덧붙일 안내(선택) — 예: 기상 악화로 이용이 어려우면 날짜 변경을 도와드려요"
          className={`${INPUT} mt-2`} />
      </div>

      <div>
        <p className={LABEL}>주소</p>
        <AddressField detail label="주소" value={value.address || ''} className={INPUT} onChange={(address, zip) => onChange(zip === undefined ? { address } : { address, latitude: null, longitude: null })}
          onCoords={(c) => onChange({ latitude: c?.lat ?? null, longitude: c?.lng ?? null })} />
        {!!value.address && !hasCoords && <p className="mt-1 text-[12px] text-sale">지도에 안 보이는 주소예요. 다시 골라 주세요</p>}
      </div>
    </div>
  )
}
