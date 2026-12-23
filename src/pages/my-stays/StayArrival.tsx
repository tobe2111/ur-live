/**
 * 🗺️ 예약한 손님이 찾아가는 데 필요한 것 (2026-12-23 대표 "계속 개선해줘").
 * 종전 '내 숙소 예약' 에는 주소도, 입실 시간도, 들어가는 방법도 없었다. 비대면 숙소는 물어볼 사람이 없어 문 앞에서 막힌다.
 * 숙소가 적어 둔 것만 보여 준다. 없는 줄은 그리지 않는다.
 */
import CopyTextButton from '@/components/ui/copy-text-button'
import { FoldText } from '@/pages/stay-detail/FoldText'
import { StayOnsiteFee } from '@/pages/stay-detail/StayBookingExtras'
import type { MyBooking } from '@/hooks/queries/useMyStays'

const ACTIVE = ['pending', 'confirmed', 'checked_in']
export const isActiveStay = (b: Pick<MyBooking, 'status'>) => ACTIVE.includes(b.status)

/** 다가오는 예약은 가까운 날부터(날짜를 안 정한 이용권은 그 뒤), 나머지는 받은 순서 그대로. */
export function splitStays<T extends Pick<MyBooking, 'status' | 'check_in_date'>>(list: T[]): { active: T[]; past: T[] } {
  const key = (b: T) => b.check_in_date || '9999'
  return { active: list.filter(isActiveStay).sort((a, b) => key(a).localeCompare(key(b))), past: list.filter((b) => !isActiveStay(b)) }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 text-[13px] leading-[1.5]">
      <span className="w-16 shrink-0 text-gray-500 dark:text-gray-400">{label}</span>
      <div className="flex-1 min-w-0 text-gray-900 dark:text-white">{children}</div>
    </div>
  )
}

export default function StayArrival({ b }: { b: MyBooking }) {
  if (b.status !== 'confirmed' && b.status !== 'checked_in') return null
  const address = [b.stay_address, b.stay_address_detail].filter(Boolean).join(' ')
  return (
    <div data-stay-arrival className="mt-4 pt-4 border-t border-rule space-y-3">
      {(b.check_in_time || b.check_out_time) && (
        <Row label="시간">{[b.check_in_time && `입실 ${b.check_in_time}`, b.check_out_time && `퇴실 ${b.check_out_time}`].filter(Boolean).join(', ')}</Row>
      )}
      {address && (
        <Row label="주소">
          {address}
          <span className="mt-2 flex gap-2">
            <a href={`https://map.kakao.com/link/search/${encodeURIComponent(b.stay_address || address)}`} target="_blank" rel="noopener noreferrer"
              className="h-9 px-4 inline-flex items-center rounded-full bg-gray-100 dark:bg-white/[0.06] text-[13px] font-medium">길 찾기</a>
            <CopyTextButton text={address} what="주소" />
          </span>
        </Row>
      )}
      {b.special_request && <Row label="내 요청">{b.special_request}</Row>}
      {b.check_in_instructions && <Row label="입실 안내"><FoldText text={b.check_in_instructions} name="입실 안내" /></Row>}
      <StayOnsiteFee title="숙소에서 따로 내는 돈이 있어요" texts={[b.house_rules, b.check_in_instructions]} />
    </div>
  )
}
