/**
 * 🌙 오늘 밤 예약은 오후 4시까지 · 체크인 안내는 입실 전에, 누르면 예약으로 (2026-12-23 대표 "모두 배포해줘").
 * 못 막는 것: 실제 배포에서 아침 슬롯이 돌았는지(cron 하트비트가 본다), 알림톡 문구.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { STAY_SAME_DAY_CUTOFF_HOUR, stayYmd, defaultStaysQs } from '@/shared/stays-early'
import { stayCheckInClosed } from '@/features/group-buy/api/stay-order-number'
import { runStayReminderCron } from '@/worker/cron/stay-reminder'
import { CONCEPT_FAQ } from '@/shared/seo/concept-content'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const read = (p: string) => readFileSync(p, 'utf-8')
/** 한국 시각 → ms */
const kst = (s: string) => Date.parse(`${s}+09:00`)

describe('오늘 밤 예약 마감', () => {
  it('오후 3시 59분까지는 오늘, 4시부터는 내일이 첫날이다', () => {
    expect(stayYmd(0, kst('2026-12-23T15:59:59'))).toBe('2026-12-23')
    expect(stayYmd(0, kst('2026-12-23T16:00:00'))).toBe('2026-12-24')
    expect(stayYmd(1, kst('2026-12-31T16:00:00'))).toBe('2027-01-02')
    expect(stayYmd(0, kst('2026-12-23T00:10:00'))).toBe('2026-12-23')
    expect(defaultStaysQs(kst('2026-12-23T22:00:00'))).toContain('check_in=2026-12-24&check_out=2026-12-25')
  })
  it('예약 서버가 마감된 오늘과 지난 날을 다른 말로 거절한다', () => {
    expect(stayCheckInClosed('2026-12-23', kst('2026-12-23T12:00:00'))).toBeNull()
    expect(stayCheckInClosed('2026-12-24', kst('2026-12-23T23:00:00'))).toBeNull()
    expect(stayCheckInClosed('2026-12-23', kst('2026-12-23T16:00:00'))).toContain('오후 4시에 마감')
    expect(stayCheckInClosed('2026-12-22', kst('2026-12-23T12:00:00'))).toContain('지난 날짜')
  })
  it('가용 조회 · 결제 이어 하기도 같은 첫날을 쓴다', () => {
    const src = read('src/features/group-buy/api/stays-public.routes.ts')
    expect(read('src/features/group-buy/api/stay-nights.ts')).toContain('calRow?.is_blocked || ds < firstDay ? 0')
    expect(src).toContain("b.status === 'pending' && b.check_in_date && String(b.check_in_date) < stayYmd(0)")
    expect(read('src/pages/MyStaysPage.tsx')).toContain("(b.check_in_date || '9') >= stayYmd(0)")
  })
  it('자주 묻는 질문의 시각이 실제 마감 시각과 같다', () => {
    expect(CONCEPT_FAQ.find((f) => f.key === 'faq.q18')?.answer).toContain(`오후 ${STAY_SAME_DAY_CUTOFF_HOUR - 12}시까지`)
  })
})

function db() {
  const raw = new DatabaseSync(':memory:')
  raw.exec(`CREATE TABLE stay_bookings (id INTEGER, product_id INT, room_id INT, seller_id INT, user_id INT, check_in_date TEXT, check_out_date TEXT, guest_name TEXT, guest_phone TEXT, check_in_code TEXT, status TEXT);
    CREATE TABLE products (id INT, name TEXT); CREATE TABLE product_stay_rooms (id INT, name TEXT); CREATE TABLE sellers (id INT, phone TEXT);
    CREATE TABLE product_stay_info (product_id INT, check_in_time TEXT, address TEXT, address_detail TEXT);
    CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INT, user_type TEXT, type TEXT, title TEXT, message TEXT, link TEXT, created_at TEXT);
    INSERT INTO products VALUES (9,'바다집'); INSERT INTO product_stay_rooms VALUES (1,'독채'); INSERT INTO product_stay_info VALUES (9,'16:00','부산시 영도구 목련길 48','1층');
    INSERT INTO stay_bookings VALUES (1,9,1,3,7,'2026-12-23','2026-12-24','가','','A','confirmed'),(2,9,1,3,8,'2026-12-24','2026-12-25','나','','B','confirmed'),(3,9,1,3,9,'2026-12-23','2026-12-24','다','','C','cancelled');`)
  const prepare = (sql: string) => {
    let args: never[] = []
    const o = {
      bind: (...a: never[]) => { args = a; return o },
      run: async () => ({ meta: { changes: Number(raw.prepare(sql).run(...args).changes) } }),
      all: async () => ({ results: raw.prepare(sql).all(...args) }),
      first: async () => raw.prepare(sql).get(...args) ?? null,
    }
    return o
  }
  return { raw, DB: { prepare } as unknown as D1Database }
}

describe('체크인 안내', () => {
  it('아침엔 오늘 오는 손님에게만, 저녁엔 내일 오는 손님에게만, 한 번씩 보낸다', async () => {
    const { raw, DB } = db()
    const now = kst('2026-12-23T09:20:00')
    await runStayReminderCron({ DB }, 'today', now)
    await runStayReminderCron({ DB }, 'today', now)
    const all = () => raw.prepare('SELECT user_id, title, message, link FROM notifications ORDER BY id').all() as Array<{ user_id: number; title: string; message: string; link: string }>
    expect(all()).toHaveLength(1)
    expect(all()[0]).toMatchObject({ user_id: 7, title: '오늘 체크인이에요', link: '/my-stays' })
    expect(all()[0].message).toContain('16:00부터 입실')
    expect(all()[0].message).toContain('부산시 영도구 목련길 48 1층')
    await runStayReminderCron({ DB }, 'tomorrow', kst('2026-12-23T18:40:00'))
    expect(all()).toHaveLength(2)
    expect(all()[1]).toMatchObject({ user_id: 8, title: '내일 체크인이에요' })
  })
  it('당일 안내는 아침 9시 20분, 전날 안내는 저녁 6시 40분 자리에서 돈다', () => {
    const s = read('src/worker/scheduled.ts')
    expect(s).toMatch(/slotCron\('20 0 \* \* \*'\)\('stay-reminder-today'[\s\S]{0,220}'today'\)/)
    expect(s).toMatch(/slotCron\('40 9 \* \* \*'\)\('stay-reminder'[\s\S]{0,220}'tomorrow'\)/)
  })
  it('숙소 이용권 기한 · 사용 확인 알림도 누르면 이동하고 쉬운 말로 쓴다', () => {
    const v = read('src/worker/cron/stay-voucher-expire.ts')
    expect(v).toContain("'/my-stays', datetime('now')")
    expect(v).not.toContain('`🎫 voucher')
    expect(v).toContain('숙소 이용권 기한이 ${daysLeft}일 남았어요')
    expect(read('src/features/group-buy/api/voucher-dispute.routes.ts')).toContain("'/my-vouchers', datetime('now')")
  })
})
