/**
 * 🔎 상품별 외부 검색(구글·네이버 등) 노출 — 2026-12-14 대표
 *   *"검색 노출이라는 건 구글이나 외부 사이트에 노출되는걸 얘기하는거야."*
 *
 * 숨김 한 키(`product_supply_meta.search_noindex='1'`)가 세 곳에서 같은 뜻이어야 한다:
 *   ① 상세 서버 메타 noindex ② 화면 `<SEO noindex>` ③ sitemap 제외(IndexNow 는 sitemap 을 읽는다).
 *   그리고 사이트 **안** 목록·검색은 건드리지 않는다(외부 색인만).
 * ⚠️ 못 막는 것: 엣지 HTML 캐시가 바뀐 메타를 늦게 내보내는 시간(상세 캐시 TTL 몫).
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { buildProductMeta, buildDetailMeta, buildStayDetailMeta } from '@/worker/utils/detail-ssr-meta'
import { isSearchHidden, searchHiddenExcludeSql, SEARCH_HIDDEN_META_KEY } from '@/shared/search-visibility'
import { stripComments } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const src = (p: string) => stripComments(readFileSync(p, 'utf8'))
const O = 'https://urdeal.kr'
const pay = (extra: Record<string, unknown>) => JSON.stringify({ success: true, data: { id: 9001, name: '택배 상품', price: 10000, stock: 5, category: 'food', ...extra } })

describe('판정 하나', () => {
  it("값이 정확히 '1' 일 때만 숨김 — 없음·빈값·'0' 은 노출(종전과 같다)", () => {
    expect(isSearchHidden({ [SEARCH_HIDDEN_META_KEY]: '1' })).toBe(true)
    const cases: Array<Record<string, string> | null | undefined> = [null, undefined, {}, { [SEARCH_HIDDEN_META_KEY]: '' }, { [SEARCH_HIDDEN_META_KEY]: '0' }]
    for (const m of cases) expect(isSearchHidden(m)).toBe(false)
  })
})

describe('① 상세 서버 메타', () => {
  it('search_hidden=true 면 noindex, 아니면 그대로 색인', () => {
    expect(buildProductMeta(pay({ search_hidden: true }), O, '/products/9001')?.noindex).toBe(true)
    expect(buildProductMeta(pay({ search_hidden: false }), O, '/products/9001')?.noindex).toBe(false)
    expect(buildProductMeta(pay({}), O, '/products/9001')?.noindex).toBe(false)
  })
  it('상세 API 가 search_hidden 을 실어 보낸다(서버 메타·화면이 같은 값을 본다)', () => {
    expect(src('src/features/products/api/products.routes.ts')).toMatch(/\.search_hidden\s*=\s*isSearchHidden\(/)
  })
})

describe('② 화면', () => {
  it('ProductDetailPage 의 <SEO> 가 search_hidden 으로 noindex', () => {
    expect(src('src/pages/ProductDetailPage.tsx')).toMatch(/noindex=\{\(product as \{ search_hidden\?: boolean \}\)\.search_hidden === true\}/)
  })
})

describe('③ sitemap — 실제 SQLite 로 걸러지는지', () => {
  it('제외 조각이 숨김 상품만 뺀다', () => {
    const db = new DatabaseSync(':memory:')
    db.exec(`CREATE TABLE products (id INTEGER PRIMARY KEY);
      CREATE TABLE product_supply_meta (product_id INTEGER, key TEXT, value TEXT, PRIMARY KEY(product_id, key));
      INSERT INTO products(id) VALUES (1),(2),(3),(4);
      INSERT INTO product_supply_meta VALUES (2,'${SEARCH_HIDDEN_META_KEY}','1'),(3,'${SEARCH_HIDDEN_META_KEY}','0'),(4,'other','1');`)
    const rows = db.prepare(`SELECT id FROM products WHERE ${searchHiddenExcludeSql('products.id')} ORDER BY id`).all() as Array<{ id: number }>
    expect(rows.map((r) => r.id)).toEqual([1, 3, 4])
  })
  it('sitemap 의 상품 쿼리가 그 조각을 쓴다', () => {
    expect(src('src/worker/routes/sitemap.routes.ts')).toMatch(/AND \$\{searchHiddenExcludeSql\('products\.id'\)\}/)
  })
})

describe('판매자 설정 — 남의 상품은 못 바꾼다', () => {
  it('GET/PUT 둘 다 ownedProduct(소유권) 뒤에서만 저장', () => {
    const s = src('src/features/seller/api/seller-gb.routes.ts')
    const put = s.slice(s.indexOf("app.put('/:id/search-visibility'"))
    expect(put.indexOf('ownedProduct(')).toBeGreaterThan(0)
    expect(put.indexOf('ownedProduct(')).toBeLessThan(put.indexOf('setSupplyMeta('))
    expect(s).toMatch(/app\.get\('\/:id\/search-visibility'[\s\S]*?ownedProduct\(/)
  })
  it('사이트 안 검색·목록은 건드리지 않는다 — 상품 목록 라우트에 제외 조각이 없다', () => {
    expect(src('src/features/products/api/products.routes.ts')).not.toMatch(/searchHiddenExcludeSql/)
  })
})

describe('이용권(/pass)·숙소(/stays) 도 같은 스위치를 따른다 — 스위치는 모든 상품 수정 화면에 보인다', () => {
  const gb = (extra: Record<string, unknown>) => JSON.stringify({ data: { id: 2823, name: '불족발 세트', price: 36600, category: 'meal_voucher', restaurant_name: '안서방왕족발', ...extra } })
  const stay = (extra: Record<string, unknown>) => JSON.stringify({ data: { product: { id: 2887, name: '그랑블루', region_sido: '강원', ...extra }, rooms: [] } })
  it('서버 메타 noindex', () => {
    expect(buildDetailMeta(gb({ search_hidden: true }), O, '/pass/2823')?.noindex).toBe(true)
    expect(buildDetailMeta(gb({}), O, '/pass/2823')?.noindex).toBe(false)
    expect(buildStayDetailMeta(stay({ search_hidden: true }), O, '/stays/2887')?.noindex).toBe(true)
    expect(buildStayDetailMeta(stay({}), O, '/stays/2887')?.noindex).toBe(false)
  })
  it('상세 API 가 숨김일 때만 search_hidden 을 싣는다', () => {
    expect(src('src/features/group-buy/api/group-buy-public.routes.ts')).toMatch(/isSearchHidden\(metaMap\?\.get\(Number\(id\)\) \?\? null\) \? \{ search_hidden: true \}/)
    expect(src('src/features/group-buy/api/stays-public.routes.ts')).toMatch(/if \(isSearchHidden\(meta\.get\(productId\)\)\) \(product as Record<string, unknown>\)\.search_hidden = true/)
  })
  it('화면 <SEO noindex> 와 sitemap 의 이용권 쿼리', () => {
    expect(src('src/pages/GroupBuyDetailPage.tsx')).toMatch(/noindex=\{\(detail as \{ search_hidden\?: boolean \}\)\.search_hidden === true\}/)
    expect(src('src/pages/StayDetailPage.tsx')).toMatch(/noindex=\{\(stay as \{ search_hidden\?: boolean \}\)\.search_hidden === true\}/)
    expect(src('src/worker/routes/sitemap.routes.ts').match(/AND \$\{searchHiddenExcludeSql\('products\.id'\)\}/g)?.length).toBe(2)
  })
})
