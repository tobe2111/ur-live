/**
 * 📦 2026-12-14 대표 *"계속 끝까지 해줘 모두 다"* — 택배 쇼핑 기본기 보강 1차.
 *   ① 배송완료 ≠ 구매확정(두 단계) ② 추정 배송완료는 손님에게 알린다 ③ 카드 영수증을 주문 내역에서 다시 연다
 *   ④ 반품·교환 내역 입구 ⑤ 마이 주문 카드의 송장 줄(`courier` 가 안 내려와 한 번도 안 떴다).
 * 이 시험이 못 막는 것: Toss 가 실제로 `receipt.url` 을 주는지(라이브 결제 필요), cron 이 실제로 도는지.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { canConfirmPurchase, isPurchaseConfirmed, AUTO_PURCHASE_CONFIRM_DAYS } from '@/shared/purchase-confirm'
import { canRequestReturn } from '@/shared/pickup'

const read = (p: string) => fs.readFileSync(p, 'utf8')

describe('배송완료 ≠ 구매확정 판정', () => {
  it('배송중·배송완료(미확정)에서 확정할 수 있고, 확정된 뒤엔 못 한다', () => {
    expect(canConfirmPurchase({ status: 'SHIPPING' })).toBe(true)
    expect(canConfirmPurchase({ status: 'DELIVERED', settlement_status: null })).toBe(true)
    expect(canConfirmPurchase({ status: 'DELIVERED', settlement_status: 'pending' })).toBe(true)
    expect(canConfirmPurchase({ status: 'DELIVERED', settlement_status: 'confirmed' })).toBe(false)
    expect(canConfirmPurchase({ status: 'DELIVERED', settlement_status: 'completed' })).toBe(false)
    expect(canConfirmPurchase({ status: 'PAID' })).toBe(false)
    expect(canConfirmPurchase({ status: 'PREPARING' })).toBe(false)
  })
  it('옛 자동 처리값 completed 도 확정으로 읽는다', () => {
    expect(isPurchaseConfirmed({ settlement_status: 'completed' })).toBe(true)
    expect(isPurchaseConfirmed({ settlement_status: 'COMPLETED' })).toBe(true)
    expect(isPurchaseConfirmed(null)).toBe(false)
  })
  it('자동 확정은 반품 창과 같은 7일', () => {
    expect(AUTO_PURCHASE_CONFIRM_DAYS).toBe(7)
  })
  it('구매확정한 택배 주문은 셀프 반품을 받지 않는다(이용권·픽업엔 영향 없음)', () => {
    const now = Date.parse('2026-12-14T00:00:00Z')
    const basis = '2026-12-12T00:00:00Z'
    expect(canRequestReturn({ status: 'DELIVERED', isPickup: false, basisIso: basis, nowMs: now }).ok).toBe(true)
    const r = canRequestReturn({ status: 'DELIVERED', isPickup: false, basisIso: basis, nowMs: now, purchaseConfirmed: true })
    expect(r.ok).toBe(false)
    expect(canRequestReturn({ status: 'DELIVERED', isPickup: true, basisIso: basis, nowMs: now, purchaseConfirmed: true }).ok).toBe(true)
  })
})

describe('배선', () => {
  const confirm = read('src/features/orders/api/orders.routes.ts')
  const cron = read('src/worker/cron/scheduled-cleanup.ts') + read('src/worker/cron/shipping-auto-confirm.ts')
  const repo = read('src/worker/repositories/order.repository.ts')
  const card = read('src/components/mypage/OrdersTab.tsx')
  const modal = read('src/pages/my-orders/OrderDetailModal.tsx')
  const page = read('src/pages/MyOrdersPage.tsx')
  const returns = read('src/features/returns/api/returns.routes.ts')

  it('구매확정 라우트가 판정 SSOT 를 쓰고 CAS 로 한 번만 바꾼다', () => {
    expect(confirm).toMatch(/if \(!canConfirmPurchase\(order\)\)/)
    expect(confirm).toMatch(/WHERE id = \? AND status = 'DELIVERED' AND COALESCE\(settlement_status, ''\) NOT IN \('confirmed', 'completed'\)/)
  })
  it('추정 배송완료는 확정을 겸하지 않고 손님에게 알린다', () => {
    expect(cron).not.toMatch(/SET status = 'DELIVERED', delivered_at = datetime\('now'\),\s*settlement_status = 'completed'/)
    expect(cron).toMatch(/배송완료로 처리했어요/)
    expect(cron).toMatch(/AND NOT EXISTS \(SELECT 1 FROM returns r WHERE r\.order_id = orders\.id/)
  })
  it('주문 목록이 courier·settlement_status 를 내려준다', () => {
    expect(repo).toMatch(/courier: row\['courier'\]/)
    expect(repo).toMatch(/settlement_status: row\['settlement_status'\]/)
  })
  it('카드: 배송완료에서도 확정 버튼, 확정 뒤엔 반품 버튼 없음', () => {
    expect(card).toMatch(/canConfirmPurchase\(order as/)
    expect(card).toMatch(/&& !confirmed && !!onRequestReturn/)
  })
  it('상세: 영수증 버튼이 서버 엔드포인트를 부른다 · 목록: 반품·교환 입구', () => {
    expect(modal).toMatch(/\/api\/orders\/\$\{order\.id\}\/receipt/)
    expect(confirm).toMatch(/ordersRoutes\.get\('\/:id\/receipt'/)
    expect(confirm).toMatch(/tossGetPayment\(key/)
    expect(page).toMatch(/navigate\('\/my-returns'\)/)
  })
  it('반품 접수가 확정 여부를 판정에 넘긴다', () => {
    expect(returns).toMatch(/purchaseConfirmed: isPurchaseConfirmed\(order\)/)
  })
})
