/**
 * 📦 2026-12-14 교환 신청 · 준비중 취소 요청 (쇼핑 기본 기능 갭 #2 · #4).
 *
 * 지키는 것
 * - 판정: 취소 요청은 준비중(PREPARING)에서만 · 끝난 신청(환불·거절·철회·발송 끝난 교환)은 '진행 중'이 아니다.
 * - 💸 머니: 취소 승인은 반품 건을 **먼저 선점**하고 `refundOrderFully` 로만 환불하며, 실패하면 선점을 되돌린다.
 *   교환·취소 건은 기존 '환불 처리' 버튼(`/:id/refund`)으로 돈이 나가지 않는다 · 취소 건은 일반 '승인'으로 넘어가지 않는다.
 * - 배선: 새 라우트가 `/api/returns` 배럴에 붙어 있다 · 7일 자동 구매확정이 같은 '진행 중' 판정을 쓴다.
 *
 * 이 테스트가 못 막는 것: 실제 D1 에서의 동시성(두 판매자 탭이 동시에 누르는 경우)과 Toss 실응답 — staging 실결제 몫.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { canRequestCancel, returnStatusLabel, isReturnClosed, normalizeRequestType, requestTypeName } from '@/shared/return-request'

const read = (p: string) => readFileSync(p, 'utf8')

describe('판정 (shared/return-request)', () => {
  it('취소 요청은 준비중에서만', () => {
    expect(canRequestCancel('PREPARING').ok).toBe(true)
    expect(canRequestCancel('preparing').ok).toBe(true)
    for (const s of ['PAID', 'SHIPPING', 'DELIVERED', 'CANCELLED', '']) expect(canRequestCancel(s).ok).toBe(false)
  })
  it('종류는 셋 중 하나로만 — 모르는 값은 반품', () => {
    expect(normalizeRequestType('exchange')).toBe('exchange')
    expect(normalizeRequestType('cancel')).toBe('cancel')
    expect(normalizeRequestType('refund')).toBe('return')
    expect(normalizeRequestType(null)).toBe('return')
    expect(requestTypeName('exchange')).toBe('교환')
  })
  it('끝난 신청 — 환불·거절·철회·발송 끝난 교환', () => {
    expect(isReturnClosed({ status: 'refunded' })).toBe(true)
    expect(isReturnClosed({ status: 'rejected' })).toBe(true)
    expect(isReturnClosed({ status: 'inspected', request_type: 'exchange', exchanged_at: '2026-12-14 01:00:00' })).toBe(true)
    expect(isReturnClosed({ status: 'inspected', request_type: 'exchange' })).toBe(false)
    expect(isReturnClosed({ status: 'requested', request_type: 'cancel' })).toBe(false)
  })
  it('문구 — 교환·취소는 반품 문구를 쓰지 않는다', () => {
    expect(returnStatusLabel({ status: 'inspected', request_type: 'exchange' }).label).toBe('교환 상품 준비중')
    expect(returnStatusLabel({ status: 'inspected', request_type: 'exchange', exchanged_at: 'x' }).label).toBe('교환 상품 발송')
    expect(returnStatusLabel({ status: 'refunded', request_type: 'cancel' }).label).toBe('취소 완료')
    expect(returnStatusLabel({ status: 'refunded' }).label).toBe('환불 완료')
  })
})

describe('💸 머니 경로', () => {
  const kind = read('src/features/returns/api/return-kind.routes.ts')
  const core = read('src/features/returns/api/returns.routes.ts')
  it('취소 승인: 준비중 확인 → 선점 → refundOrderFully → 실패 시 되돌림', () => {
    const iPrep = kind.indexOf("!== 'PREPARING'")
    const iClaim = kind.indexOf("SET status = 'approved', approved_at = datetime('now') WHERE id = ? AND status = 'requested'")
    const iRefund = kind.indexOf('await refundOrderFully(')
    const iRevert = kind.indexOf("SET status = 'requested', approved_at = NULL WHERE id = ? AND status = 'approved'")
    expect(iPrep).toBeGreaterThan(0)
    expect(iClaim).toBeGreaterThan(iPrep)
    expect(iRefund).toBeGreaterThan(iClaim)
    expect(iRevert).toBeGreaterThan(iRefund)
    expect(kind).toMatch(/expectSellerId: user\.id/)
    expect(kind).not.toMatch(/api\.tosspayments\.com|tossCancelPayment/)
  })
  it('교환 발송은 한 번만(CAS) · 돈을 만지지 않는다', () => {
    expect(kind).toMatch(/WHERE return_id = \? AND exchanged_at IS NULL/)
    const ship = kind.slice(kind.indexOf("returnKindRoutes.put('/:id/exchange-ship'"))
    expect(ship).not.toMatch(/refundOrderFully|refund_amount/)
  })
  it('기존 환불 버튼은 반품만 · 기존 승인은 취소 요청을 넘기지 않는다', () => {
    expect(core).toMatch(/request_type !== 'return'\) return c\.json\(\{ success: false, error: '교환·취소 요청은 이 버튼으로 환불하지 않습니다/)
    expect(core).toMatch(/if \(kind === 'cancel'\) return c\.json\(\{ success: false, error: "취소 요청은 '취소 승인'으로/)
  })
  it('새 경로에도 어드민 역할 검사가 걸린다', () => {
    expect(kind).toMatch(/for \(const p of \['\/:id\/approve-cancel', '\/:id\/exchange-ship'\]\) returnKindRoutes\.use\(p, adminRbacMiddleware\(\)\)/)
  })
})

describe('배선', () => {
  it('배럴이 새 라우트를 붙인다', () => {
    expect(read('src/features/returns/api/index.ts')).toMatch(/\.route\('\/', returnKindRoutes\)/)
  })
  it('중복 신청 차단 · 7일 자동 구매확정이 같은 진행 중 판정을 쓴다', () => {
    expect(read('src/features/returns/api/returns.routes.ts')).toMatch(/WHERE r\.order_id = \? AND \$\{OPEN_RETURN_SQL\}/)
    const cron = read('src/worker/cron/shipping-auto-confirm.ts')
    expect(cron).toMatch(/AND \$\{OPEN_RETURN_SQL\}/)
    expect(cron.indexOf('await ensureReturnKindTable(DB)')).toBeLessThan(cron.indexOf('OPEN_RETURN_SQL})'))
  })
  it('주문 목록: 준비중엔 취소 요청 · 끝난 신청은 진행중 칩에서 빠진다', () => {
    expect(read('src/components/mypage/OrdersTab.tsx')).toMatch(/const canCancelRequest = kind === 'product' && s === 'preparing'/)
    expect(read('src/pages/MyOrdersPage.tsx')).toMatch(/!isReturnClosed\(r\)/)
  })
})
