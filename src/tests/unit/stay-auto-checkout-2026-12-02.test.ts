import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { stayAutoCheckoutSql, stayAutoCheckoutNotice } from '@/worker/cron/stay-no-show'
import { stayAutoCompleteNotice } from '@/shared/stay-auto-complete-notice'

/**
 * 🏨 2026-12-02 대표 *"응 그러자. 숙박은 그렇게 하자. 그리고 소비자가 숙박권 구매할 때도 그런 안내를 하자."*
 *
 * 무인 체크인 숙소는 사장님이 QR 을 못 찍는 일이 많다. 종전엔 기간이 지나면 예약을 `no_show` 로 닫아
 * **실제로 묵은 손님이 노쇼로 기록되고 후기(`checked_out` 게이트)가 잠겼다.** 이제 `checked_out`(이용 완료)으로 닫는다.
 * 돈(사용 처리 · 원장 · 환불 없음)은 그대로 — `stay-no-show-2026-11-25.test.ts` 가 지킨다.
 * 못 막는 것: 라이브 cron 실행(하트비트) · 알림 실제 발송.
 */
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

function db() {
  const d = new DatabaseSync(':memory:')
  d.exec(`CREATE TABLE stay_bookings (id INTEGER PRIMARY KEY, status TEXT, checked_out_at TEXT, updated_at TEXT);
          INSERT INTO stay_bookings (id, status) VALUES (1,'confirmed'),(2,'checked_in'),(3,'no_show'),(4,'cancelled');`)
  return d
}
const st = (d: ReturnType<typeof db>, id: number) => (d.prepare('SELECT status FROM stay_bookings WHERE id=?').get(id) as { status: string }).status

describe('기간이 지난 숙소 예약 → 체크아웃(이용 완료)', () => {
  it('열린 예약(confirmed·checked_in)은 checked_out 으로', () => {
    const d = db()
    expect(d.prepare(stayAutoCheckoutSql()).run(1, 'confirmed').changes).toBe(1)
    expect(d.prepare(stayAutoCheckoutSql()).run(2, 'checked_in').changes).toBe(1)
    expect(st(d, 1)).toBe('checked_out')
    expect(st(d, 2)).toBe('checked_out')
  })
  it('사장님이 누른 노쇼·취소는 건드리지 않는다(CAS)', () => {
    const d = db()
    expect(d.prepare(stayAutoCheckoutSql()).run(3, 'confirmed').changes).toBe(0)
    expect(d.prepare(stayAutoCheckoutSql()).run(4, 'confirmed').changes).toBe(0)
    expect(st(d, 3)).toBe('no_show')
  })
  it('cron 이 다시 no_show 로 닫지 않는다', () => {
    const src = readFileSync('src/worker/cron/stay-no-show.ts', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    expect(src).not.toMatch(/SET status = 'no_show'/)
    expect(src).toMatch(/stayAutoCheckoutSql\(\)/)
  })
  it('손님 알림이 노쇼처럼 읽히지 않고 환불 없음은 말한다', () => {
    for (const m of ['date', 'voucher']) {
      const n = stayAutoCheckoutNotice(m, '바다펜션')
      expect(n.body).toContain('환불은 되지 않아요')
      expect(n.body).toContain('후기')
      expect(n.body).not.toMatch(/체크인 기록 없이|노쇼/)
    }
  })
})

describe('결제 직전 안내', () => {
  it('두 방식 모두 "QR 확인이 없어도 이용 완료" + "환불이 어려워요"', () => {
    for (const m of ['date', 'voucher']) {
      expect(stayAutoCompleteNotice(m)).toMatch(/QR 확인을 하지 않았어도/)
      expect(stayAutoCompleteNotice(m)).toMatch(/환불이 어려워요/)
    }
  })
  it('예약 창 둘(객실 하나·여러 객실)과 PC 예약 상자가 보여 준다', () => {
    const modals = readFileSync('src/pages/stay-detail/StayBookingModals.tsx', 'utf8')
    expect((modals.match(/\{stayAutoCompleteNotice\(saleMode\)\}/g) || []).length).toBe(2)
    expect(readFileSync('src/pages/stay-detail/StayBookingPanel.tsx', 'utf8')).toMatch(/stayAutoCompleteNotice\(saleMode \?\? 'date'\)/)
    expect(readFileSync('src/pages/StayDetailPage.tsx', 'utf8')).toMatch(/saleMode=\{isVoucherMode \? 'voucher' : 'date'\}/)
  })
})
