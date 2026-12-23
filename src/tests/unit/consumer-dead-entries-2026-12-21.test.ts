/**
 * 🧹 2026-12-21 대표 "화면 전체 더 쉽게" 4번 — 손님 마이·홈에서 꺼진 기능의 입구를 감춘다.
 *   장바구니(담을 것 없음) · 쿠폰(쇼핑 결제에서만 씀) · 내 견적 요청(생활 서비스 닫힘). 플래그를 되돌리면 저절로 돌아온다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CART_ENTRY_VISIBLE, COUPON_ENTRY_VISIBLE, LIFE_REQUESTS_ENTRY_VISIBLE } from '@/shared/consumer-entry-visibility'
import { SHOPPING_TAB_HIDDEN, VOUCHER_CART_UI_ENABLED, SHIPPING_DEALS_OPEN } from '@/shared/feature-flags'
import { LIFE_PUBLIC_CLOSED } from '@/shared/life-closed'

const R = (p: string) => readFileSync(resolve(__dirname, '../../', p), 'utf8')

describe('꺼진 기능의 입구 (2026-12-21)', () => {
  it('판정은 플래그를 따라간다', () => {
    expect(CART_ENTRY_VISIBLE).toBe(!SHOPPING_TAB_HIDDEN || VOUCHER_CART_UI_ENABLED || SHIPPING_DEALS_OPEN)
    expect(COUPON_ENTRY_VISIBLE).toBe(!SHOPPING_TAB_HIDDEN)
    expect(LIFE_REQUESTS_ENTRY_VISIBLE).toBe(!LIFE_PUBLIC_CLOSED)
  })
  it('홈 머리 둘은 같은 판정식을 바로 계산한다(홈 청크 규칙 — 모듈 import 금지)', () => {
    const expr = 'const CART_ENTRY_VISIBLE = !SHOPPING_TAB_HIDDEN || VOUCHER_CART_UI_ENABLED || SHIPPING_DEALS_OPEN'
    for (const f of ['pages/mobile-home/MobileHomePage.tsx', 'components/main/DesktopTopNav.tsx']) {
      const src = R(f)
      expect(src).toContain(expr)
      expect(src).not.toContain('consumer-entry-visibility\'')
    }
  })
  it('네 화면이 판정을 쓴다', () => {
    expect(R('pages/mobile-home/MobileHomePage.tsx')).toMatch(/\{CART_ENTRY_VISIBLE && \(\s*\n\s*<button onClick=\{\(\) => navigate\('\/cart'\)\}/)
    expect(R('components/main/DesktopTopNav.tsx')).toMatch(/\(CART_ENTRY_VISIBLE \|\| cartCount > 0\) && \(\s*\n\s*<button\s*\n\s*data-cart-icon/)
    const stats = R('pages/user-profile/MyStats.tsx')
    expect(stats).toContain('{COUPON_ENTRY_VISIBLE && <Cell compact={inline} label="쿠폰"')
    expect(stats).toContain("{COUPON_ENTRY_VISIBLE && row(CouponIcon, '쿠폰'")
    expect(R('pages/user-profile/ShoppingGroup.tsx')).toMatch(/LIFE_REQUESTS_ENTRY_VISIBLE \? \[\{ Icon: HomeServiceLineIcon/)
  })
})
