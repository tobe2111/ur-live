/**
 * 🚧 택배 상품은 이용권과 한 목록에 뜨지 않는다 — 2026-12-14 대표 *"이용권이랑 같이 뜨면 안돼."*
 *
 * 홈 피드·지도·지역·검색은 이미 서버에서 이용권 카테고리만 내보낸다(그쪽 가드는 따로 있다).
 * 섞일 수 있던 네 곳(2026-12-14 전수 조사): ① 유어샵 핀(+담기·추천) ② 매장 페이지·유어샵의 내 상품
 * ③ 찜 ④ 홈 수동 섹션. 판정은 SQL 짝 `notShippingProductSql` 하나 — `isShippingDealProduct` 와 **실제 SQLite 로** 대조한다.
 * ⚠️ 못 막는 것: 새 목록 표면이 생길 때 이 조각을 안 쓰는 경우(그 표면 작성자가 붙여야 한다).
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { isShippingDealProduct } from '@/shared/shipping-deals'
import { notShippingProductSql } from '@/shared/shipping-deals-sql'
import { ALL_VOUCHER_CATEGORY_KEYS } from '@/shared/constants/voucher-categories'
import { stripComments } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const src = (p: string) => stripComments(readFileSync(p, 'utf8'))

describe('SQL 판정 = 코드 판정', () => {
  it('카테고리·교환권·도매·빈 카테고리 모든 조합에서 같은 답', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('CREATE TABLE products (id INTEGER PRIMARY KEY, category TEXT, deal_only INTEGER, is_supply_product INTEGER)')
    const cats: Array<string | null> = [...ALL_VOUCHER_CATEGORY_KEYS, 'food', 'fashion', '', null]
    const rows: Array<{ id: number; category: string | null; deal_only: number | null; is_supply_product: number | null }> = []
    let id = 1
    for (const category of cats) for (const deal_only of [0, 1, null]) for (const is_supply_product of [0, 1, null]) rows.push({ id: id++, category, deal_only, is_supply_product })
    const ins = db.prepare('INSERT INTO products VALUES (?,?,?,?)')
    for (const r of rows) ins.run(r.id, r.category, r.deal_only, r.is_supply_product)
    const kept = new Set((db.prepare(`SELECT id FROM products p WHERE ${notShippingProductSql('p')}`).all() as Array<{ id: number }>).map((r) => r.id))
    for (const r of rows) expect(kept.has(r.id), JSON.stringify(r)).toBe(!isShippingDealProduct(r))
    // 섹션 담기 거절은 **부정형**(`NOT …`)으로 쓴다 — NULL 이 끼면 NOT 도 NULL 이 되어 택배가 새어 든다.
    const ship = new Set((db.prepare(`SELECT id FROM products p WHERE NOT ${notShippingProductSql('p')}`).all() as Array<{ id: number }>).map((r) => r.id))
    for (const r of rows) expect(ship.has(r.id), `NOT ${JSON.stringify(r)}`).toBe(isShippingDealProduct(r))
  })
})

describe('섞일 수 있던 네 곳이 그 조각을 쓴다', () => {
  it('① 유어샵 — 핀 목록·추천 SQL + 담기 거절', () => {
    const s = src('src/worker/routes/curator.routes.ts')
    expect(s.match(/AND \$\{notShippingProductSql\('p'\)\}/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
    expect(s).toMatch(/if \(isShippingDealProduct\(product\)\) \{\s*return c\.json\(\{ success: false/)
  })
  it('② 매장 페이지·유어샵 동봉 상품 — 서버 동봉분과 화면 fetch 둘 다', () => {
    expect(src('src/worker/utils/linkshop-seller-products.ts')).toMatch(/filter\(\(p\) => !isShippingDealProduct\(/)
    expect(src('src/pages/SellerPublicPage.tsx')).toMatch(/\.filter\(\(p: Product\) => isVoucherCategory\(p\.category\) \|\| Number\(p\.deal_only\) === 1\)/)
  })
  it('③ 찜 — 목록 SQL 두 곳 + 택배 상세엔 찜 버튼이 없다', () => {
    expect(src('src/features/wishlists/api/wishlists.routes.ts').match(/AND \$\{notShippingProductSql\('p'\)\}/g)?.length).toBe(2)
    expect(src('src/pages/ProductDetailPage.tsx')).toMatch(/onToggleWishlist=\{isShippingDealProduct\(product\) \? undefined : handleToggleWishlist\}/)
  })
  it('④ 홈 수동 섹션 — 목록 SQL + 담을 때 거절(지우기 전에)', () => {
    const s = src('src/features/sections/api/sections.routes.ts')
    expect(s).toMatch(/AND \$\{notShippingProductSql\('p'\)\}/)
    const route = s.slice(s.indexOf("sectionsRoutes.post('/:id/products'"))
    const guard = route.indexOf('택배 상품은 홈 섹션에 담을 수 없어요')
    expect(guard).toBeGreaterThan(0)
    expect(guard).toBeLessThan(route.indexOf("DELETE FROM section_products WHERE section_id = ?"))
  })
})

describe('그 밖의 길 — 추천어·유어샵 담기 화면·관리자 목록', () => {
  it('검색 추천어: 카테고리 빈 상품 허용 제거 + 옛 추천어 경로도 택배 제외', () => {
    expect(src('src/features/products/api/search-suggestions.ts')).not.toMatch(/category IS NULL OR category IN/)
    expect(src('src/features/products/api/products.routes.ts')).toMatch(/AND \$\{notShippingProductSql\('products'\)\}/)
  })
  it('유어샵 담기 화면에 \'상품\'(택배·쇼핑) 탭이 없다 — 담아도 서버가 거절하는 것을 보여 주지 않는다', () => {
    const s = src('src/pages/curator-page/LinkshopPinPicker.tsx')
    // 2026-12-23: 탭 자체를 걷었다 — 불러오는 목록이 이용권·교환권 둘뿐인지로 본다.
    expect(s).toContain("api.get('/api/products?deal_only=1&sort=popular&limit=100')")
    expect(s.match(/api\.get\(/g)?.length).toBe(2)
    expect(s).not.toContain("'shop'")
  })
  it('오픈 예정·선착순 목록도 택배 제외', () => {
    expect(src('src/features/group-buy/api/prelaunch.routes.ts')).toMatch(/AND \$\{notShippingProductSql\('p'\)\}/)
    expect(src('src/features/group-buy/api/fcfs.routes.ts')).toMatch(/AND \$\{notShippingProductSql\('p'\)\}/)
  })
})

