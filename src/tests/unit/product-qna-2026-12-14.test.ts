/**
 * 💬 2026-12-14 상품 문의(Q&A) — 쇼핑 기본 기능 갭 #3.
 *
 * 지키는 것
 * - 비밀글은 쓴 사람·그 상품 판매자·어드민만 내용이 보인다(나머지는 question/answer 가 null).
 * - 응답은 사람마다 다르므로 캐시 금지(`private, no-store`).
 * - 답변은 그 상품의 판매자(또는 어드민)만 — 남의 상품 문의에 답할 수 없다.
 * - 배선: `/api/products/qna` 가 products 라우터의 다른 경로보다 먼저 붙는다 · 상세 화면·셀러 메뉴에 입구가 있다.
 *
 * 못 막는 것: 실제 D1 에서 users.id ↔ user_id 매칭(카카오 세션의 id 가 DB id 인지) — 배포 뒤 라이브 확인.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { maskAskerName } from '@/shared/product-qna'

const read = (p: string) => readFileSync(p, 'utf8')
const routes = read('src/features/products/api/product-qna.routes.ts')

describe('이름 가리기', () => {
  it('가운데를 가린다', () => {
    expect(maskAskerName('정지원')).toBe('정*원')
    expect(maskAskerName('김철')).toBe('김*')
    expect(maskAskerName('남궁민수')).toBe('남**수')
    expect(maskAskerName(null)).toBe('구매자')
  })
})

describe('🔒 비밀글 · 권한', () => {
  it('비밀글 내용은 쓴 사람·판매자·어드민에게만', () => {
    expect(routes).toMatch(/const canSee = !q\.is_secret \|\| mine \|\| isSeller/)
    expect(routes).toMatch(/question: canSee \? q\.question : null/)
    expect(routes).toMatch(/answer: canSee \? q\.answer : null/)
    expect(routes).toMatch(/viewer\?\.type === 'seller' && Number\(viewer\.id\) === Number\(q\.seller_id\)/)
  })
  it('캐시 금지', () => {
    expect(routes).toMatch(/productQnaRoutes\.use\('\*', async \(c, next\) => \{ await next\(\); c\.header\('Cache-Control', 'private, no-store'\) \}\)/)
  })
  it('답변은 그 상품의 판매자(또는 어드민)만', () => {
    expect(routes).toMatch(/if \(user\.type !== 'admin' && Number\(q\.seller_id\) !== Number\(user\.id\)\) return c\.json\(\{ success: false, error: 'forbidden' \}, 403\)/)
  })
  it('문의는 로그인한 손님만 · 판매자 목록은 판매자 토큰만', () => {
    expect(routes).toMatch(/productQnaRoutes\.post\('\/:productId', rateLimit\([^)]*\), requireUser\(\)/)
    expect(routes).toMatch(/if \(!user \|\| user\.type !== 'seller'\) return c\.json\(\{ success: false, error: 'forbidden' \}, 403\)/)
  })
})

describe('배선', () => {
  it('products 라우터에 먼저 붙는다', () => {
    const p = read('src/features/products/api/products.routes.ts')
    const iQna = p.indexOf("productsRoutes.route('/qna', productQnaRoutes)")
    expect(iQna).toBeGreaterThan(0)
    expect(iQna).toBeLessThan(p.indexOf('productsRoutes.get('))
  })
  it('상세 화면 · 셀러 메뉴 · 셀러 라우트', () => {
    expect(read('src/pages/ProductDetailPage.tsx')).toMatch(/<ProductQna productId=\{product\.id\} isLoggedIn=\{isLoggedIn\} \/>/)
    expect(read('src/pages/ProductDetailPage.tsx')).toMatch(/const ProductQna = lazy\(/)
    expect(read('src/components/seller/seller-tab-groups.ts')).toMatch(/path: '\/seller\/product-questions'/)
    expect(read('src/routes/seller.routes.tsx')).toMatch(/path="\/seller\/product-questions"/)
  })
})
