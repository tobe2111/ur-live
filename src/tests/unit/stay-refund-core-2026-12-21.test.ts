/**
 * 🏡 2026-12-21 숙소 점검 2차 — 어드민 환불·사장님 취소 공용 뼈대 · 발급 실패 메우기 · 에이전시 오늘 숫자 · 숙소 후기.
 * (설명: src/features/group-buy/api/stay-refund-core.ts 머리말)
 *
 * ## 이 시험이 못 막는 것
 * - 실제 토스 취소 응답(여기선 payment_key 가 없어 '수동 환불 필요' 길만 돈다) · 원장 금액(ledger 시험 몫).
 * - D1 과 node:sqlite 의 차이 · 화면이 보기 좋은지.
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'
import { readCode } from '../helpers/source-text'
import {
  runStayRefund, stayRefundAmountFor, stayWasCounted, stayRefundUserMessage, STAY_REFUND_ALLOWED_FROM, STAY_REFUND_IDEMPOTENCY,
} from '@/features/group-buy/api/stay-refund-core'
import { stayMissingVoucherSelectSql } from '@/features/group-buy/api/stay-voucher-unify'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
type Db = InstanceType<typeof DatabaseSync>

function d1(db: Db) {
  const stmt = (sql: string) => {
    let binds: unknown[] = []
    const self = {
      bind: (...a: unknown[]) => { binds = a; return self },
      first: async () => db.prepare(sql).get(...(binds as never[])) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...(binds as never[])) }),
      run: async () => {
        const r = db.prepare(sql).run(...(binds as never[]))
        return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }
      },
    }
    return self
  }
  return {
    prepare: stmt,
    batch: async (list: Array<{ run: () => Promise<unknown> }>) => { const out = []; for (const s of list) out.push(await s.run()); return out },
  } as unknown as D1Database
}

/** 매장 7 · 예약 1(확정, 이용권 미사용) · 예약 2(체크인, 이용권 사용됨) · 예약 3(다른 매장 8). */
function fresh() {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE products (id INTEGER PRIMARY KEY, seller_id INTEGER, name TEXT, category TEXT, group_buy_current INTEGER)`)
  db.exec(`CREATE TABLE orders (id INTEGER PRIMARY KEY, payment_key TEXT, total_amount INTEGER, refunded_amount INTEGER, status TEXT, updated_at TEXT)`)
  db.exec(`CREATE TABLE stay_bookings (id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, room_id INTEGER, seller_id INTEGER,
    user_id INTEGER, check_in_date TEXT, check_out_date TEXT, total_amount INTEGER, status TEXT, cancelled_at TEXT,
    cancellation_reason TEXT, refund_amount INTEGER, refunded_at TEXT, created_at TEXT, updated_at TEXT)`)
  db.exec(`CREATE TABLE vouchers (id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, user_id TEXT, code TEXT, status TEXT DEFAULT 'unused',
    expires_at TEXT, applied_discount_pct INTEGER, applied_price INTEGER, stay_booking_id INTEGER, used_at TEXT, refund_status TEXT)`)
  db.exec(`CREATE TABLE stay_booking_status_log (id INTEGER PRIMARY KEY, booking_id INTEGER, prev_status TEXT, new_status TEXT,
    changed_by_role TEXT, changed_by_id INTEGER, reason TEXT, created_at TEXT)`)
  db.exec(`INSERT INTO products VALUES (50, 7, '바다 펜션', 'stay_voucher', 3), (51, 8, '산 펜션', 'stay_voucher', 1)`)
  db.exec(`INSERT INTO orders (id, total_amount, refunded_amount, status) VALUES (900, 200000, 0, 'PAID'), (901, 150000, 0, 'PAID'), (902, 90000, 0, 'PAID')`)
  db.exec(`INSERT INTO stay_bookings (id, order_id, product_id, room_id, seller_id, user_id, check_in_date, check_out_date, total_amount, status, created_at) VALUES
    (1, 900, 50, 5, 7, 3, '2027-01-10', '2027-01-11', 200000, 'confirmed', '2026-12-01 00:00:00'),
    (2, 901, 50, 5, 7, 3, '2026-12-20', '2026-12-22', 150000, 'checked_in', '2026-12-01 00:00:00'),
    (3, 902, 51, 6, 8, 4, '2027-01-10', '2027-01-11', 90000, 'confirmed', '2026-12-01 00:00:00')`)
  db.exec(`INSERT INTO vouchers (id, order_id, product_id, user_id, code, status, applied_price, stay_booking_id) VALUES
    (11, 900, 50, '3', 'A1', 'unused', 200000, 1), (12, 901, 50, '3', 'A2', 'used', 150000, 2), (13, 902, 51, '4', 'A3', 'unused', 90000, 3)`)
  return db
}

const base = { tossEnv: {}, actorId: 7, reason: '보일러 고장' }

describe('사장님 취소', () => {
  it('남의 매장 예약은 못 건드린다(403) — 이용권도 그대로', async () => {
    const db = fresh()
    const r = await runStayRefund(d1(db), { ...base, bookingId: 3, actor: 'seller', sellerId: 7 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.httpStatus).toBe(403)
    expect(db.prepare('SELECT status FROM vouchers WHERE id = 13').get()).toEqual({ status: 'unused' })
  })
  it('확정 예약 — 이용권을 먼저 잡고, 예약을 닫고, 전액을 환불액으로 적고, 판매 수를 하나 뺀다', async () => {
    const db = fresh()
    const r = await runStayRefund(d1(db), { ...base, bookingId: 1, actor: 'seller', sellerId: 7, refundAmount: 1000 })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.refundAmount).toBe(200000) // 사장님 취소는 요청 금액을 무시하고 언제나 전액
      expect(r.refundDone).toBe(false) // payment_key 가 없다 → 수동 환불
      expect(r.nextStatus).toBe('cancelled')
    }
    expect(db.prepare('SELECT status FROM vouchers WHERE id = 11').get()).toEqual({ status: 'refunded' })
    expect(db.prepare('SELECT status, refund_amount, cancellation_reason FROM stay_bookings WHERE id = 1').get())
      .toEqual({ status: 'cancelled', refund_amount: 200000, cancellation_reason: '보일러 고장' })
    expect(db.prepare('SELECT group_buy_current AS n FROM products WHERE id = 50').get()).toEqual({ n: 2 })
    expect(db.prepare("SELECT changed_by_role AS r FROM stay_booking_status_log WHERE booking_id = 1").get()).toEqual({ r: 'seller' })
  })
  it('두 번 누르면 두 번째는 실패한다(재고·회수가 두 번 돌지 않는다)', async () => {
    const db = fresh()
    await runStayRefund(d1(db), { ...base, bookingId: 1, actor: 'seller', sellerId: 7 })
    const again = await runStayRefund(d1(db), { ...base, bookingId: 1, actor: 'seller', sellerId: 7 })
    expect(again.ok).toBe(false)
    expect(db.prepare('SELECT group_buy_current AS n FROM products WHERE id = 50').get()).toEqual({ n: 2 })
  })
  it('체크인한 예약은 사장님이 못 취소한다 — 상태도 이용권도 그대로', async () => {
    const db = fresh()
    const r = await runStayRefund(d1(db), { ...base, bookingId: 2, actor: 'seller', sellerId: 7 })
    expect(r.ok).toBe(false)
    expect(db.prepare('SELECT status FROM stay_bookings WHERE id = 2').get()).toEqual({ status: 'checked_in' })
    expect(db.prepare('SELECT status FROM vouchers WHERE id = 12').get()).toEqual({ status: 'used' })
  })
  it('확정 예약인데 이용권을 이미 스캔했으면 409', async () => {
    const db = fresh()
    db.exec("UPDATE vouchers SET status = 'used' WHERE id = 11")
    const r = await runStayRefund(d1(db), { ...base, bookingId: 1, actor: 'seller', sellerId: 7 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.httpStatus).toBe(409)
    expect(db.prepare('SELECT status FROM stay_bookings WHERE id = 1').get()).toEqual({ status: 'confirmed' })
  })
})

describe('손님 취소 (같은 뼈대, 2026-12-21)', () => {
  const u = { tossEnv: {}, actorId: 3, reason: '일정 변경' }
  it('남의 예약은 못 취소한다(403) — 이용권 그대로', async () => {
    const db = fresh()
    const r = await runStayRefund(d1(db), { ...u, bookingId: 3, actor: 'user', userId: 3, refundAmount: 90000 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.httpStatus).toBe(403)
    expect(db.prepare('SELECT status FROM vouchers WHERE id = 13').get()).toEqual({ status: 'unused' })
  })
  it('취소 규정으로 계산한 금액을 그대로 쓴다(사장님처럼 전액으로 올리지 않는다)', async () => {
    const db = fresh()
    const r = await runStayRefund(d1(db), { ...u, bookingId: 1, actor: 'user', userId: 3, refundAmount: 100000 })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.refundAmount).toBe(100000)
    expect(db.prepare("SELECT changed_by_role AS r FROM stay_booking_status_log WHERE booking_id = 1").get()).toEqual({ r: 'user' })
  })
  it('체크인(이용권 사용) 뒤에는 손님이 못 취소한다', async () => {
    const db = fresh()
    db.exec("UPDATE stay_bookings SET status = 'confirmed' WHERE id = 2")
    const r = await runStayRefund(d1(db), { ...u, bookingId: 2, actor: 'user', userId: 3, refundAmount: 150000 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('STAY_VOUCHER_USED')
  })
  it('토스 멱등 키는 종전 그대로(stay-cancel-<id>) — 배포 전후 재시도가 같은 키로 막힌다', () => {
    expect(STAY_REFUND_IDEMPOTENCY.user(7)).toBe('stay-cancel-7')
    expect(STAY_REFUND_IDEMPOTENCY.admin(7)).toBe('admin-stay-refund-7')
    expect(stayRefundUserMessage('user', 0, false)).toContain('환불 정책상')
  })
})

describe('어드민 환불', () => {
  it('체크인 뒤(이용권 사용됨)도 된다 — 이용권은 환불 상태로, 금액은 총액 안으로 자른다', async () => {
    const db = fresh()
    const r = await runStayRefund(d1(db), { ...base, actorId: null, bookingId: 2, actor: 'admin', refundAmount: 999999 })
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.voucherWasUsed).toBe(true); expect(r.refundAmount).toBe(150000) }
    expect(db.prepare('SELECT status FROM vouchers WHERE id = 12').get()).toEqual({ status: 'refunded' })
    expect(db.prepare("SELECT changed_by_role AS r FROM stay_booking_status_log WHERE booking_id = 2").get()).toEqual({ r: 'admin' })
  })
  it('가능 상태표', () => {
    expect(STAY_REFUND_ALLOWED_FROM.seller).toEqual(['confirmed', 'pending'])
    expect(STAY_REFUND_ALLOWED_FROM.admin).toContain('checked_out')
    expect(STAY_REFUND_ALLOWED_FROM.admin).not.toContain('refunded')
  })
})

describe('순수 계산', () => {
  it('환불액', () => {
    expect(stayRefundAmountFor('admin', 200000, 50000)).toBe(50000)
    expect(stayRefundAmountFor('admin', 200000, null)).toBe(200000)
    expect(stayRefundAmountFor('admin', 200000, -5)).toBe(0)
    expect(stayRefundAmountFor('seller', 200000, 50000)).toBe(200000)
  })
  it('판매 수에 들어갔던 예약', () => {
    expect(stayWasCounted('pending')).toBe(false)
    expect(stayWasCounted('confirmed')).toBe(true)
    expect(stayWasCounted('checked_out')).toBe(true)
  })
  it('손님 알림 문구', () => {
    expect(stayRefundUserMessage('seller', 1000, true)).toContain('숙소 사정으로')
    expect(stayRefundUserMessage('admin', 1000, false)).toContain('확인 후')
  })
})

describe('배선', () => {
  const admin = readCode('src/features/admin/api/admin-stays.routes.ts')
  const seller = readCode('src/features/seller/api/seller-stays.routes.ts')
  const core = readCode('src/features/group-buy/api/stay-refund-core.ts')
  const page = readCode('src/pages/SellerStaysBookingsPage.tsx')
  it('어드민 환불과 사장님 취소가 같은 뼈대를 쓴다', () => {
    expect(admin).toMatch(/runStayRefund\(c\.env\.DB, \{\s*bookingId: id, actor: 'admin'/)
    expect(seller).toMatch(/sellerStaysRoutes\.patch\('\/stays\/bookings\/:bookingId\/cancel'/)
    expect(seller).toMatch(/actor: 'seller', actorId: sellerId, sellerId/)
    // 종전 어드민 환불의 '금액 생략 = 전체 취소' 가 되살아나면 다객실에서 전액이 나간다
    expect(admin).not.toMatch(/refundAmount < booking\.total_amount \? refundAmount : undefined/)
  })
  it('뼈대 — 이용권 선점 · 다객실 금액 · 주문 장부 · 회수 · 이미 쓴 이용권 원장 뒤집기 · 손님 알림', () => {
    expect(core).toMatch(/holdStayVoucherForCancel\(DB, b\.id\)/)
    expect(core).toMatch(/WHERE id = \? AND status = \?/)
    expect(core).toMatch(/stayCancelAmountFor\(DB, orderId, rate, refundAmount\)/)
    expect(core).toMatch(/bookVoucherRefundOnOrder\(DB, orderId, refundAmount\)/)
    expect(core).toMatch(/if \(refundAmount > 0 && orderId\) \{\s*await \(await import\('\.\/stay-referral'\)\)\.clawbackStayReferral/)
    expect(core).toMatch(/reverseVoucherUsedLedger\(DB, v\.id,/)
    expect(core).toMatch(/afterStayCancelled\(DB, \{/)
    expect(core).toMatch(/notifyUser\(DB, String\(b\.user_id\)/)
  })
  it('사장님 상태 버튼도 CAS', () => {
    expect(seller).toMatch(/WHERE id = \? AND status = \?`\s*\)\.bind\(targetStatus, bookingId, booking\.status\)/)
  })
  it('사장님 화면에 취소 버튼', () => {
    expect(page).toMatch(/\/api\/seller\/stays\/bookings\/\$\{b\.id\}\/cancel/)
  })
})

describe('이용권 발급 실패 메우기', () => {
  it('결제 확정 뒤 이용권 없는 예약만, 1시간 지난 것만 고른다', () => {
    const db = fresh()
    db.exec(`INSERT INTO stay_bookings (id, order_id, product_id, room_id, seller_id, user_id, total_amount, status, created_at) VALUES
      (20, 903, 50, 5, 7, 3, 1000, 'checked_in', '2026-12-01 00:00:00'),
      (21, 904, 50, 5, 7, 3, 1000, 'pending', '2026-12-01 00:00:00'),
      (22, 905, 50, 5, 7, 3, 1000, 'confirmed', datetime('now')),
      (23, 906, 50, 5, 7, 3, 1000, 'cancelled', '2026-12-01 00:00:00')`)
    const ids = (db.prepare(stayMissingVoucherSelectSql()).all() as Array<{ id: number }>).map((r) => r.id)
    expect(ids).toEqual([20])
  })
  const unify = readCode('src/features/group-buy/api/stay-voucher-unify.ts')
  const cron = readCode('src/worker/cron/stay-no-show.ts')
  it('손 체크인이 이용권 없으면 먼저 만든다 · 마감 cron 이 맨 앞에서 채운다 · 실패를 어드민에 알린다', () => {
    expect(unify).toMatch(/if \(!any\) \{[\s\S]{0,300}issueStayVouchers\(DB, \{ orderId: Number\(b\.order_id\)/)
    expect(cron).toMatch(/backfillMissingStayVouchers\(DB\)\s*const rows = await DB\.prepare\(stayNoShowSelectSql\(\)\)/)
    expect(unify).toMatch(/notifyAdmin\(DB, 'stay_voucher_issue_failed'/)
  })
})

describe('에이전시 오늘 숫자 · 숙소 후기', () => {
  it('에이전시 오늘 매출에 숙소 예약을 더한다', () => {
    const today = readCode('src/features/agency-console/api/agency-store-today.ts')
    expect(today).toMatch(/JOIN stay_bookings sb ON sb\.order_id = o\.id \$\{mineStay\}/)
    expect(today).toMatch(/for \(const r of stayToday\.results/)
  })
  it('내 리뷰 · 사장님 후기 목록이 숙소 후기도 읽고, 답글이 숙소 표로 간다', () => {
    const sr = readCode('src/features/reviews/api/stay-reviews.ts')
    expect(sr).toMatch(/FROM stay_booking_reviews r\s+LEFT JOIN products p ON r\.product_id = p\.id\s+WHERE r\.user_id = \?/)
    expect(sr).toMatch(/FROM stay_booking_reviews r\s+JOIN products p ON r\.product_id = p\.id/)
    expect(sr).toMatch(/UPDATE stay_booking_reviews SET seller_reply = \?[\s\S]{0,200}product_id IN \(SELECT id FROM products WHERE seller_id = \?\)/)
    expect(readCode('src/features/reviews/api/reviews.routes.ts')).toMatch(/sr\.myStayReviews\(DB, user\.id\)/)
    const an = readCode('src/features/seller/api/seller-analytics.routes.ts')
    expect(an).toMatch(/sr\.sellerStayReviews\(c\.env\.DB, sellerId\)/)
    expect(an).toMatch(/if \(reviewId\.startsWith\('stay-'\)\) \{[\s\S]{0,200}replyStayReview\(/)
  })
})
