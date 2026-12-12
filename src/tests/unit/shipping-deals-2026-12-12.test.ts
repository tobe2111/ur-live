/**
 * 📦 배송 공구 1단계 가드 (2026-12-12 대표 확정 — 결재 docs/decisions/2026-12-12-shipping-group-buy.md).
 *
 * 고정하는 것:
 *  ① 상품 종류 판정 — 이용권·교환권·도매 상품은 배송 공구가 아니다(서비스 분리).
 *  ② 보여 주는 가격 = 청구하는 가격 — 공개 API 가 주문과 같은 `loadGbOrderPricing` 으로 가격을 만든다.
 *  ③ 본진 스코프 — 공구 서비스(운영자 몰) 상품이 유어딜 목록에 새지 않는다.
 *  ④ 상세 화면 — 진행 중 공구가를 표시가·바로구매 단가 양쪽에 쓴다(종전: 표시 상시가 · 청구 공구가).
 *  ⑤ 입구 스위치 — 꺼져 있으면 홈·PC 네비 어디에도 칸이 없다(빈 화면으로 가는 문 금지).
 *
 * 이 테스트가 못 막는 것: 어드민이 실제 특가를 걸었을 때 라이브 결제 금액(= staging 실결제), 장바구니 화면의 단가 표시.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { isShippingDealProduct, remainingLabel } from '@/shared/shipping-deals'
import { SHIPPING_DEALS_OPEN } from '@/shared/feature-flags'
import { HOME_EXTRA_TABS } from '@/shared/deal-cats'
import { PC_TOPNAV_SERVICES } from '@/shared/pc-topnav-first'

const read = (p: string) => readFileSync(p, 'utf-8')
const API = read('src/features/shipping-deals/api/shipping-deals.routes.ts')
const DETAIL = read('src/pages/ProductDetailPage.tsx')
const INDEX = read('src/worker/index.ts')

describe('① 상품 종류', () => {
  it('일반 택배 상품은 배송 공구 대상', () => {
    expect(isShippingDealProduct({ category: 'fashion', deal_only: 0 })).toBe(true)
  })
  it('이용권·교환권·도매는 아니다', () => {
    expect(isShippingDealProduct({ category: 'meal_voucher', deal_only: 0 })).toBe(false)
    expect(isShippingDealProduct({ category: 'fashion', deal_only: 1 })).toBe(false)
    expect(isShippingDealProduct({ category: 'fashion', deal_only: 0, is_supply_product: 1 })).toBe(false)
  })
  it('남은 시간 글자', () => {
    const now = Date.parse('2026-12-12T00:00:00Z')
    expect(remainingLabel('2026-12-14T03:00:00Z', now)).toBe('2일 3시간 남음')
    expect(remainingLabel('2026-12-12T01:30:00Z', now)).toBe('1시간 30분 남음')
    expect(remainingLabel('2026-12-11T00:00:00Z', now)).toBeNull()
    expect(remainingLabel(null, now)).toBeNull()
  })
})

describe('② ③ 공개 API', () => {
  it('가격은 주문과 같은 헬퍼로 만든다', () => {
    expect(API).toMatch(/loadGbOrderPricing\(db, rowIds, false, nowMs\)/)
    expect(API).toMatch(/pricing\.basePrice\(id, list\)/)
  })
  it('본진 스코프 + 정지 셀러 제외', () => {
    expect(API).toMatch(/mainScopeFor\(db, 'products', 'p'\)/)
    expect(API).toMatch(/sx\.is_active = 0/)
  })
  it('라우트가 마운트돼 있다', () => {
    expect(INDEX).toMatch(/app\.route\('\/api\/shipping-deals', shippingDealsRoutes\)/)
  })
})

describe('④ 상세 화면', () => {
  it('표시가와 바로구매 단가가 같은 공구가를 쓴다', () => {
    expect(DETAIL).toMatch(/const displayPrice = gbDeal\?\.price \?\? /)
    expect(DETAIL).toMatch(/const unitPrice = \(gbDeal\?\.price \?\? /)
  })
})

describe('⑤ 입구 스위치', () => {
  it('꺼져 있으면 칸이 없고, 켜져 있으면 폰·PC 둘 다 있다', () => {
    const pcHas = PC_TOPNAV_SERVICES.some(x => x.path === '/shipping-deals')
    expect(HOME_EXTRA_TABS.length > 0).toBe(SHIPPING_DEALS_OPEN)
    expect(pcHas).toBe(SHIPPING_DEALS_OPEN)
  })
})
