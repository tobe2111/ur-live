/**
 * 🗓️ 예약 화면 — 매장이 쓰는 종류만 (2026-12-21 대표 *"예약 탭도 정리"* → *"단점도 있어?"*)
 *
 * 단점 셋을 막는 규칙을 고정한다:
 *   ① 지난 예약이 가려지지 않게 — 서버는 "설정이 있거나 **지난 예약이 있으면**" true
 *   ② 알림톡 링크(`?tab=`)로 연 탭은 언제나 보인다
 *   ③ 탭이 셋 떴다 줄며 밀리지 않게 — 링크 없이 열면 종류를 알 때까지 기다린다 · 모르면(실패·null) 보인다
 * ⚠️ 못 보는 것: 라이브 D1 에서 각 질의가 실제로 맞는 행을 고르는지(라이브 컬럼은 `check-sql-columns` 가 본다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { visibleBookingTabs } from '@/pages/SellerBookingsPage'

const PAGE = readFileSync('src/pages/SellerBookingsPage.tsx', 'utf8')
const ROUTE = readFileSync('src/features/appointments/api/appointments.routes.ts', 'utf8')

describe('그릴 탭', () => {
  it('펜션(숙소만) → 숙소 하나', () => expect(visibleBookingTabs({ time: false, stay: true, call: false }, null)).toEqual(['stay']))
  it('모르면(null) 보인다 · 조회 실패도 전부', () => {
    expect(visibleBookingTabs({ time: null, stay: true, call: false }, null)).toEqual(['time', 'stay'])
    expect(visibleBookingTabs(null, null)).toEqual(['time', 'stay', 'call'])
  })
  it('링크로 연 탭은 숨김 조건과 상관없이 보인다', () => {
    expect(visibleBookingTabs({ time: false, stay: true, call: false }, 'call')).toEqual(['stay', 'call'])
  })
  it('아무 종류도 없으면 시간 예약 하나', () => expect(visibleBookingTabs({ time: false, stay: false, call: false }, null)).toEqual(['time']))
})

describe('화면 배선', () => {
  it('탭 줄은 둘 이상일 때만 · 처음 칸은 남은 것 중 첫째', () => {
    expect(PAGE).toContain('{tabs.length > 1 && (')
    expect(PAGE).toContain('const tab: BookingsTab = requested ?? tabs[0]')
  })
  it('링크 없이 열면 종류를 알 때까지 기다린다(밀림 방지)', () => {
    expect(PAGE).toContain('const waiting = !requested && kindsQ.isLoading')
  })
})

describe('서버 — 지난 예약도 센다', () => {
  it('세 종류 모두 "설정 또는 예약 기록"', () => {
    expect(ROUTE).toContain("appointmentsRoutes.get('/seller/booking-kinds', requireSeller()")
    expect(ROUTE).toContain('UNION ALL SELECT 1 FROM appointment_bookings WHERE seller_id = ?')
    expect(ROUTE).toContain('UNION ALL SELECT 1 FROM stay_bookings WHERE seller_id = ?')
  })
  it('실패한 조회는 null(모름) — false 로 숨기지 않는다', () => {
    expect(ROUTE).toContain('.then((r) => !!r).catch(() => null)')
  })
})
