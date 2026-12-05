/**
 * 🏦 정산일 아침 이체 준비 알림 (2026-12-05 대표 *"2번 자동화도 해줘"*).
 *   ① 알림이 세는 건과 어드민 [이체 파일 받기]가 싣는 건이 **같다**(같은 `buildTransferBatch`)
 *   ② 계좌 재확인 전 매장은 파일·알림 모두에서 빠지고 "먼저 확인" 으로 이유가 적힌다
 *   ③ 알림에 계좌번호가 안 실린다(이메일·디스코드는 밖으로 나가는 통로)
 *   ④ 이 작업은 돈을 안 움직인다(실행 전후 payouts 상태 그대로)
 *   ⑤ 도는 요일이 정산 요일 상수와 맞는다
 * 못 보는 것: 실제 이메일·디스코드 발송, 은행 업로드.
 */
import { describe, it, expect } from 'vitest'
import { Hono } from 'hono'
import { readFileSync } from 'node:fs'
import { sign } from 'hono/jwt'
import { d1, openLiveSchema, insert, q, makeCtx, SECRET } from '../helpers/live-d1'
import { buildTransferReadyReport, transferReadySlot, handlePayoutTransferReady } from '@/worker/cron/payout-transfer-ready'
import { adminPayoutsRoutes } from '@/features/admin/api/admin-payouts.routes'

describe('정산일 이체 준비 알림', () => {
  it('파일과 알림이 같은 건을 세고, 막힌 건은 이유와 함께 빠진다', async () => {
    const raw = openLiveSchema()
    const DB = d1(raw)
    const okStore = insert(raw, 'sellers', { username: 'pay-ok', password_hash: '', name: '김사장', email: 'ok@example.test', business_name: '확인된가게', status: 'approved', seller_type: 'store_owner',
      bank_name: '국민은행', bank_account: '111-22-333', account_holder: '김사장', is_verified: 1 })
    const unverified = insert(raw, 'sellers', { username: 'pay-new', password_hash: '', name: '이사장', email: 'nv@example.test', business_name: '계좌바꾼가게', status: 'approved', seller_type: 'store_owner',
      bank_name: '신한은행', bank_account: '999-88-777', account_holder: '이사장', is_verified: 0 })
    for (const sid of [okStore, unverified]) {
      insert(raw, 'ledger_entries', { event_type: 'voucher_used', reference_id: `voucher:${sid}`, debit_account: 'platform:escrow', credit_account: `merchant:${sid}`, amount: 50000, fee_amount: 0 })
    }
    const P1 = insert(raw, 'payouts', { payee_type: 'store_owner', payee_id: String(okStore), amount: 45000, period_start: '2026-11-23', period_end: '2026-11-29', status: 'approved', bank_name: '국민은행', account_number: '111-22-333', account_holder: '김사장' })
    insert(raw, 'payouts', { payee_type: 'store_owner', payee_id: String(unverified), amount: 30000, period_start: '2026-11-23', period_end: '2026-11-29', status: 'approved', bank_name: '신한은행', account_number: '999-88-777', account_holder: '이사장' })
    insert(raw, 'payouts', { payee_type: 'store_owner', payee_id: String(okStore), amount: 1000, period_start: '2026-11-30', period_end: '2026-12-06', status: 'pending', bank_name: '국민은행', account_number: '111-22-333', account_holder: '김사장' })

    const before = q(raw, 'SELECT id, status FROM payouts ORDER BY id')
    const r = await buildTransferReadyReport(DB)
    expect(r.approved).toBe(1)
    expect(r.total).toBe(45000)
    expect(r.blocked).toBe(1)
    expect(r.pending).toBe(1)
    expect(r.title).toContain('이체할 1건')
    expect(r.body).toContain('먼저 확인')
    // ③ 계좌번호는 알림에 없다
    expect(r.body).not.toContain('111-22-333')
    expect(r.body).not.toContain('999-88-777')

    // ① 어드민 이체 파일이 같은 건을 싣는다
    const app = new Hono()
    app.route('/api', adminPayoutsRoutes)
    const tok = await sign({ sub: '10', admin_id: 10, adminId: 10, id: 10, role: 'super_admin', type: 'admin', user_type: 'admin', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }, SECRET)
    insert(raw, 'admins', { id: 10, email: 'a@example.test', password_hash: 'x', name: '관리', role: 'super_admin', is_active: 1 })
    const { ctx, drain } = makeCtx()
    const res = await app.request('/api/admin/payouts/transfer-csv?status=approved', { headers: { Authorization: `Bearer ${tok}`, 'User-Agent': 'Mozilla/5.0 test' } }, { DB, JWT_SECRET: SECRET, ENVIRONMENT: 'development' }, ctx)
    await drain()
    expect(res.status).toBe(200)
    const csv = await res.text()
    expect(csv.trim().split('\r\n').slice(1).length).toBe(r.approved)
    expect(csv).toContain(`유어딜정산-${P1}`)
    expect(res.headers.get('X-Blocked-Count')).toBe(String(r.blocked))

    // ④ 돈을 안 움직인다
    await handlePayoutTransferReady({ DB } as never).catch(() => undefined)
    expect(q(raw, 'SELECT id, status FROM payouts ORDER BY id')).toEqual(before)
  })

  it('보낼 것도 막힌 것도 없으면 알림을 안 보낸다', async () => {
    const raw = openLiveSchema()
    expect(await handlePayoutTransferReady({ DB: d1(raw) } as never)).toBe('nothing to transfer')
  })

  it('⑤ 도는 시각 = 정산 요일 한국시간 08:05 — 스케줄러 등록과 상수가 맞다', () => {
    const slot = transferReadySlot()
    const src = readFileSync('src/worker/scheduled.ts', 'utf8')
    expect(src).toContain(`slotOpen({ minute: ${slot.minute}, hour: ${slot.hour}, dow: ${slot.dow} })`)
    expect(src).toContain(`slotCron('${slot.minute} ${slot.hour} * * ${slot.dow}')('payout-transfer-ready'`)
  })
})
