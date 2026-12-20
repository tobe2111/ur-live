/**
 * 🖼️ 숙소 '전체 사진' 에 객실 사진·상세 이미지가 함께 나온다 (2026-12-20 플레이가비 — 현정 보고)
 *
 * 🩸 사장님이 상세 이미지·객실 사진을 3장씩 넣었는데 손님 화면에 하나도 안 나왔다. 원인 셋:
 *   ① 상세 API 가 `detail_images` 를 SELECT 하지 않았다 ② 객실 사진(`product_stay_rooms.image_urls`)은 어디서도 안 그렸다
 *   ③ `StayDetailPage` 가 공용 SSOT(`detailGalleryImages`) 대신 자기 병합(대표 사진만)을 썼다.
 *
 * ## 못 막는 것
 * - 사진 URL 자체가 깨진 경우(업로드 문제) · 30장 넘게 넣은 경우는 앞 30장만.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { detailGalleryImages, STAY_GALLERY_MAX, stayRoomPhotosJson } from '@/shared/detail-hero-image'
import { readCode } from '../helpers/source-text'

describe('숙소 전체 사진', () => {
  it('① 대표 → 객실 → 상세 순서로 합치고 중복을 뺀다 (8장 상한에 잘리지 않는다)', () => {
    const rep = Array.from({ length: 5 }, (_, i) => `https://x/rep${i}.webp`)
    const room = ['https://x/room0.webp', 'https://x/room1.webp', 'https://x/room2.webp']
    const detail = ['https://x/d0.webp', 'https://x/d1.webp', 'https://x/room1.webp']
    const got = detailGalleryImages({
      image_url: rep[0], images: JSON.stringify(rep), image_urls: JSON.stringify(room), detail_images: JSON.stringify(detail),
    }, STAY_GALLERY_MAX)
    expect(got).toEqual([...rep, ...room, 'https://x/d0.webp', 'https://x/d1.webp'])
    expect(STAY_GALLERY_MAX).toBeGreaterThan(8)
  })

  it('② 상세 API 가 상세 이미지를 싣고 객실 사진을 image_urls 로 모은다', () => {
    const s = readCode('src/features/group-buy/api/stays-public.routes.ts')
    expect(s).toContain('p.restaurant_name, p.images, p.detail_images,')
    expect(s).toContain('const rp = stayRoomPhotosJson(rooms.results); if (rp) (product as Record<string, unknown>).image_urls = rp')
    expect(stayRoomPhotosJson([{ image_urls: '["a","b"]' }, { image_urls: 'broken' }, { image_urls: null }, { image_urls: '["c"]' }])).toBe('["a","b","c"]')
    expect(stayRoomPhotosJson([])).toBeNull()
  })

  it('③ 화면과 서버 첫 화면이 같은 함수·같은 상한을 쓴다', () => {
    expect(readCode('src/pages/StayDetailPage.tsx')).toContain('detailGalleryImages(stay, STAY_GALLERY_MAX)')
    expect(readCode('src/worker/utils/stay-detail-ssr-body.ts')).toContain('detailGalleryImages(p as Record<string, unknown>, STAY_GALLERY_MAX)')
    // 자기 병합으로 되돌아가지 않는다.
    expect(readFileSync('src/pages/StayDetailPage.tsx', 'utf8')).not.toContain('JSON.parse(stay.images)')
  })
})
