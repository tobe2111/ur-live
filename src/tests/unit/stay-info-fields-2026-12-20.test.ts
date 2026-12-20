/**
 * 🏨 2026-12-20 플레이가비 세팅 문의 — 숙소 소개·부대시설·취소 정책·지도 위치를 고칠 칸이 없었다.
 *
 * 지키는 것
 *  1. 수정 화면(에이전시·사장님 공용 `StayManagePanel`)에 네 칸이 있다.
 *  2. 셀러 수정과 어드민 대리 입력이 **같은 칸 목록**을 쓴다(한쪽만 늘지 않게).
 *  3. 취소 정책 — 화면 선택지 키 = 환불 계산이 아는 키. 펜션형은 **한국 날짜** 기준 단계 환불.
 *  4. 하우스 룰 1000자.
 * 못 막는 것: 실제 토스 부분 취소(80·60·40%)가 성공하는지 — 기존 strict 50% 와 같은 경로라 같은 위험이다(staging 미실시, 결정 기록 참조).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { stayCancelRefundRate } from '@/features/group-buy/api/stay-cancel-amount'
import { STAY_CANCEL_POLICIES, stayCancelPolicyLabel, isStayCancelPolicy } from '@/shared/stay-cancel-policy'
import { STAY_USE_NOTE_MAX, cleanStayUseNote } from '@/shared/stay-sale-mode'
import { STAY_INFO_EDIT_FIELDS } from '@/features/seller/api/stay-info-fields'
import { parseAmenityList } from '@/pages/seller-product-edit/StayDetailsFields'
import { localYmd } from '@/pages/seller-product-edit/StayCalendarTab'

const read = (p: string) => readFileSync(p, 'utf8')
const hoursUntil = (checkIn: string, now: number) => (new Date(checkIn).getTime() - now) / 3600000
const dated = { sale_mode: 'date' }

describe('펜션형 취소 정책 — 한국 날짜로 며칠 전인지', () => {
  const kst14 = Date.UTC(2026, 11, 31, 5, 0) // 12/31 오후 2시(KST)
  const kst01 = Date.UTC(2026, 11, 30, 16, 0) // 12/31 새벽 1시(KST) — UTC 로는 아직 12/30
  const rate = (ci: string, now: number) => stayCancelRefundRate(dated, 'pension', hoursUntil(ci, now), now)
  it.each([
    ['2027-01-21', 1.0], ['2027-01-20', 0.8], ['2027-01-16', 0.8], ['2027-01-15', 0.6],
    ['2027-01-11', 0.6], ['2027-01-10', 0.4], ['2027-01-06', 0.4], ['2027-01-05', 0], ['2026-12-31', 0],
  ])('체크인 %s → %s', (ci, r) => {
    expect(rate(ci, kst14)).toBe(r)
    expect(rate(ci, kst01)).toBe(r) // 새벽에도 같은 날짜로 센다
  })
  it('숙박권(날짜 없음)은 정책과 무관하게 종전대로', () => {
    expect(stayCancelRefundRate({ sale_mode: 'voucher' }, 'pension', 1, kst14)).toBe(1)
  })
  it('기존 정책 값은 그대로', () => {
    expect(stayCancelRefundRate(dated, 'standard', 30)).toBe(0.5)
    expect(stayCancelRefundRate(dated, 'strict', 80)).toBe(0.5)
    expect(stayCancelRefundRate(dated, 'non_refundable', 999)).toBe(0)
  })
})

describe('취소 정책 문구 SSOT', () => {
  it('선택지마다 환불 계산 분기가 있다(non_refundable 은 기본 0)', () => {
    const src = read('src/features/group-buy/api/stay-cancel-amount.ts')
    for (const p of STAY_CANCEL_POLICIES) if (p.value !== 'non_refundable') expect(src).toContain(`policy === '${p.value}'`)
  })
  it('모르는 값은 기본 문구, 손님 화면은 SSOT 를 쓴다', () => {
    expect(stayCancelPolicyLabel('zzz')).toBe(stayCancelPolicyLabel('standard'))
    expect(isStayCancelPolicy('pension')).toBe(true)
    expect(read('src/pages/stay-detail/StayBookingPanel.tsx')).toContain('stayCancelPolicyLabel(policy)')
  })
})

describe('숙소 정보 칸', () => {
  it('수정 화면에 소개·시설·취소 정책·위치가 있다', () => {
    const f = read('src/pages/seller-product-edit/StayDetailsFields.tsx')
    for (const k of ['description_full', 'StayAmenityPicker', 'cancellation_policy', 'custom_cancellation_text', '/api/kakao/place/address', 'latitude']) expect(f).toContain(k)
    expect(read('src/pages/seller-product-edit/StayManagePanel.tsx')).toContain('<StayDetailsFields')
  })
  it('셀러 수정·어드민 대리 입력이 같은 목록을 쓰고 그 목록에 네 칸이 있다', () => {
    for (const k of ['description_full', 'amenities', 'room_amenities', 'cancellation_policy', 'custom_cancellation_text', 'latitude', 'longitude', 'address', 'house_rules']) {
      expect(STAY_INFO_EDIT_FIELDS as readonly string[]).toContain(k)
    }
    expect(read('src/features/seller/api/seller-stays.routes.ts')).toContain('const fields = STAY_INFO_EDIT_FIELDS')
    expect(read('src/features/admin/api/admin-stays/stay-edit.ts')).toContain('for (const f of STAY_INFO_EDIT_FIELDS)')
    expect(read('src/features/admin/api/admin-stays.routes.ts')).toContain("adminStaysRoutes.route('/', adminStayEditRoutes)")
  })
  it('어드민 달력 입력은 준 칸만 바꾼다(남은 객실 수는 안 덮는다)', () => {
    const src = read('src/features/admin/api/admin-stays/stay-edit.ts')
    expect(src).toContain('ON CONFLICT(room_id, stay_date) DO UPDATE SET ${sets.join(\', \')}')
    expect(src).not.toMatch(/sets\.push\('available_count/)
    expect(src).toContain("if (d.price !== undefined) {")
    expect(src).toContain("if (d.is_blocked !== undefined) sets.push('is_blocked = excluded.is_blocked')")
  })
  it('시설 목록은 JSON 문자열·배열 둘 다 읽는다', () => {
    expect(parseAmenityList('["wifi","parking"]')).toEqual(['wifi', 'parking'])
    expect(parseAmenityList(['bbq'])).toEqual(['bbq'])
    expect(parseAmenityList('깨짐')).toEqual([])
  })
  it('하우스 룰 1000자', () => {
    expect(STAY_USE_NOTE_MAX).toBeGreaterThanOrEqual(1000)
    expect(cleanStayUseNote('가'.repeat(900))?.length).toBe(900)
  })
})

describe('숙소 달력 날짜 — 한국에서 하루 밀리지 않는다 (2026-12-20 플레이가비 12/25 → 12/24 로 막힘)', () => {
  it('현지 자정의 날짜를 그대로 쓴다', () => {
    expect(localYmd(new Date(2026, 11, 25))).toBe('2026-12-25')
    expect(localYmd(new Date(2027, 0, 1))).toBe('2027-01-01')
  })
  it('달력 화면에 UTC 변환으로 날짜를 자르는 코드가 없다', () => {
    expect(read('src/pages/seller-product-edit/StayCalendarTab.tsx')).not.toMatch(/=\s*\w+\.toISOString\(\)/)
  })
})
