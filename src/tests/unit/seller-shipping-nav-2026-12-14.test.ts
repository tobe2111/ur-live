/**
 * 📦 2026-12-14 대표 *"일단 다른 나머지 작업 및 개선할 것들 다 해줘"* — 브랜드 판매자 화면.
 *
 * 셀러 대시보드는 매장 전용 모드(`SELLER_STORE_ONLY_MODE`)라 상품 메뉴가 닫혀 있었다 → 택배 상품을 가진
 * 매장(브랜드)이 자기 상품을 등록·수정·특가 걸 화면에 닿을 수 없었다(결재 2026-12-12 "남은 일" 1).
 * 고정하는 것:
 *   ① 「택배 상품」 메뉴는 `shippingOnly` 로만 열리고, 네비 모델이 그 플래그로 거른다(다른 매장엔 안 보임).
 *   ② 판정 API 는 `/:id` 보다 앞에 등록된다(Hono 는 등록 순서로 매칭 — 뒤에 두면 400).
 *   ③ 판정 SQL 은 `notShippingProductSql` 의 **부정**이다(이용권·교환권·도매를 택배로 세지 않는다).
 *   ④ 상품 화면에서 죽은 도매 '공급 상품' 탭(`/api/supply/products` 404)이 돌아오지 않는다.
 * 이 시험이 못 막는 것: 실제 브랜드 매장의 화면(라이브 로그인 필요) — 배포 뒤 시험 매장으로 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('브랜드 판매자 「택배 상품」 메뉴 (2026-12-14)', () => {
  const nav = read('src/components/seller/seller-nav.ts')
  const model = read('src/components/seller-layout/useSellerNavModel.ts')
  const routes = read('src/features/seller/api/seller-gb.routes.ts')

  it('① 매장 전용 모드에서도 shippingOnly 로 상품 화면 문이 있다', () => {
    expect(nav).toMatch(/SELLER_STORE_ONLY_MODE \? \[\{[\s\S]{0,200}'\/seller\/products', labelKey: 'seller\.nav\.shippingProducts'[^\n]*shippingOnly: true/)
  })

  it('① 네비 모델이 택배 플래그로 거른다', () => {
    expect(model).toContain('useSellerShipsFlag()')
    expect(model).toContain('if (item.shippingOnly && !ships) return false')
  })

  it('② shipping-summary 가 /:id 보다 먼저 등록된다', () => {
    const a = routes.indexOf("app.get('/shipping-summary'")
    const b = routes.indexOf("app.get('/:id'")
    expect(a).toBeGreaterThan(0)
    expect(a).toBeLessThan(b)
  })

  it('③ 판정 SQL 은 notShippingProductSql 의 부정', () => {
    expect(routes).toMatch(/AND NOT \$\{notShippingProductSql\('p'\)\}/)
  })

  it('④ 죽은 도매 공급 상품 탭이 없다', () => {
    expect(read('src/pages/SellerProductsPage.tsx')).not.toContain('/api/supply/products')
  })

  it('6개 언어 라벨', () => {
    for (const l of ['ko', 'en', 'ja', 'zh', 'es', 'fr']) {
      const d = JSON.parse(read(`public/locales/${l}/translation.json`))
      expect(typeof d.seller.nav.shippingProducts).toBe('string')
    }
  })
})
