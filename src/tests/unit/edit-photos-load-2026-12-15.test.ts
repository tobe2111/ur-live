/**
 * 📷 상품 수정 화면이 사진 목록을 **받아 와서** 보여 주고, 저장이 사진을 조용히 버리지 않는다 (2026-12-15)
 *
 * 🩸 왜 생겼나: 에이전시가 휴일도 부산점(3123)에 사진 4장을 올리고 저장했는데(저장소엔 12개 파일이 올라갔다)
 *   상품엔 하나도 안 붙었다. 원인이 둘이었다.
 *   ① `GET /api/seller/products/:id` 가 `images` 를 안 돌려줬다 — 수정 화면은 `parseProductPhotos` 로 목록을
 *      세우는데 `images` 가 없으면 대표 1장으로 떨어진다. 사진 5장인 이용권을 열면 1장만 보이고, 저장하면
 *      목록이 그 1장(+새로 올린 것)으로 덮인다. 라이브 기준 사진 2장 이상인 상품 221개가 다 이 길에 있었다.
 *   ② `PUT` 이 `images` 가 10만 자를 넘으면 **그 칸만 조용히 빼고** 나머지를 저장해 "저장됐어요" 가 떴다.
 *      3123 은 대표 사진이 옛 방식(글자로 바꾼 그림 128KB)이라 목록이 한도를 넘었다.
 *
 * ⚠️ 이 시험이 못 막는 것: 화면이 받은 `images` 를 실제로 편집기에 넣는지(그건 `parseProductPhotos` 시험이 본다),
 *   다른 수정 경로(어드민·콕핏)의 같은 결함.
 */
import { describe, it, expect } from 'vitest'
import { readCode } from '../helpers/source-text'
import { parseProductPhotos } from '@/pages/seller-product-edit/ProductPhotoField'
import { productLongTextUpdates } from '@/features/seller/api/product-field-writers'

const ROUTE = readCode('src/features/seller/api/seller-orders.routes.ts')
const getStart = ROUTE.indexOf("sellerOrdersRoutes.get('/products/:id'")
const GET = ROUTE.slice(getStart, ROUTE.indexOf('sellerOrdersRoutes.', getStart + 10))
const putStart = ROUTE.indexOf("sellerOrdersRoutes.put('/products/:id'")
const PUT = ROUTE.slice(putStart, ROUTE.indexOf('sellerOrdersRoutes.', putStart + 10))

describe('📷 상품 수정 — 사진 목록', () => {
  it('앵커가 헛돌지 않는다', () => {
    expect(getStart).toBeGreaterThan(0)
    expect(putStart).toBeGreaterThan(0)
  })

  it('① 수정 화면이 여는 GET 이 사진 목록(images)을 돌려준다', () => {
    expect(GET).toMatch(/\bp\.images\b/)
  })

  it('받은 목록이 있으면 편집기는 그 목록 전부를 쓴다(대표 1장으로 줄이지 않는다)', () => {
    const images = JSON.stringify(['/a.webp', '/b.webp', '/c.webp'])
    expect(parseProductPhotos({ images, image_url: '/a.webp' })).toEqual(['/a.webp', '/b.webp', '/c.webp'])
  })

  it('② PUT 은 한도를 넘는 사진 목록을 조용히 건너뛰지 않고 거절한다', () => {
    expect(PUT).toContain("if ('tooLarge' in longText) return c.json(fieldTooLargeResponse(longText.tooLarge), 400)")
    expect(productLongTextUpdates({ images: 'x'.repeat(100_001), name: 'a' })).toEqual({ tooLarge: 'images' })
    expect(productLongTextUpdates({ images: '["/a.webp"]', detail_images: '[]' })).toEqual({ sets: [['detail_images', '[]'], ['images', '["/a.webp"]']] })
    expect(productLongTextUpdates({ images: null })).toEqual({ sets: [] })
  })
})
