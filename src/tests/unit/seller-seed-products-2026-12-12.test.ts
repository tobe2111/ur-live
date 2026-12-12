/**
 * 🛍️ `/s/:slug` 셀러 시드 동봉 상품을 화면이 쓴다 (2026-12-12 — 라이브 `/s/store_mt9rvbhg1i6` 밀림 0.088).
 *
 * 사고: 서버는 `/s/` 셀러 시드에 상품을 최대 8개 싣는데(2026-10-14, 크롤러 본문 재료), 화면은 그걸 안 쓰고
 *   `/api/products?seller_id` 를 JS 실행 뒤에 따로 받았다. 그 응답(≈1.9s) 때 헤더 숫자 줄(31px)과 상품 목록이
 *   한꺼번에 끼어들어 밀림 0.088(평소 ≤ 0.005).
 * 고정: ① 동기 초기값으로 소비 ② 상한 미만이면 요청 생략 ③ 서버 상한 리터럴 = 화면 상한 상수.
 * ⚠️ 못 보는 것: 동봉 상품과 `/api/products` 응답의 모양이 갈리는 것(같은 `ProductService` 호출이라는 문자열만 본다).
 */
import { describe, it, expect } from 'vitest'
import { readCode } from '../helpers/source-text'
import { SELLER_PUBLIC_PRODUCTS_CAP } from '@/shared/seller-public-products'

const PAGE = readCode('src/pages/SellerPublicPage.tsx')

describe('/s/ 셀러 시드 동봉 상품', () => {
  it('① 첫 렌더 값으로 쓴다(셀러 시드와 같은 등급 — 효과 뒤 setState 면 한 번 그린 뒤 밀린다)', () => {
    expect(PAGE).toMatch(/: \(embeddedProductsOf\(seller\) \?\? \[\]\)\)\)/)
  })
  it('② 상한 미만이면 그게 전부 — 상품 요청을 생략한다', () => {
    expect(PAGE).toMatch(/const embeddedComplete = !!embedded && embedded\.length < SELLER_PUBLIC_PRODUCTS_CAP/)
    const fn = PAGE.slice(PAGE.indexOf('const fetchSubData = (numericId: number) => {'))
    expect(fn.slice(0, 120)).toMatch(/if \(seededProducts \|\| embeddedComplete\) return/)
  })
  it('③ 서버가 싣는 수 = 화면이 아는 상한 (다르면 상품이 조용히 잘린다)', () => {
    expect(readCode('src/worker/utils/seller-public-payload.ts')).toContain(`Number(sid3), ${SELLER_PUBLIC_PRODUCTS_CAP})`)
  })
})
