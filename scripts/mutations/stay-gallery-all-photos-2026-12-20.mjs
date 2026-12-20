/**
 * 🖼️ 숙소 전체 사진 = 대표 + 객실 + 상세 (2026-12-20 플레이가비) — 주입 매니페스트.
 * 가드: src/tests/unit/stay-gallery-all-photos-2026-12-20.test.ts
 */
const TEST = 'src/tests/unit/stay-gallery-all-photos-2026-12-20.test.ts'

export default [
  {
    name: '[숙소 전체 사진] 상세 API 가 상세 이미지를 안 싣는다',
    file: 'src/features/group-buy/api/stays-public.routes.ts',
    find: 'p.restaurant_name, p.images, p.detail_images,',
    replace: 'p.restaurant_name, p.images,',
    test: TEST,
    why: '사장님이 넣은 상세 이미지가 손님 화면에 다시 안 나온다.',
  },
  {
    name: '[숙소 전체 사진] 객실 사진을 안 모은다',
    file: 'src/features/group-buy/api/stays-public.routes.ts',
    find: '(product as Record<string, unknown>).image_urls = JSON.stringify(roomPhotos)',
    replace: 'void roomPhotos',
    test: TEST,
    why: '객실 사진이 어디에도 안 보인다.',
  },
  {
    name: '[숙소 전체 사진] 화면이 8장 상한으로 돌아간다',
    file: 'src/pages/StayDetailPage.tsx',
    find: 'detailGalleryImages(stay, STAY_GALLERY_MAX)',
    replace: 'detailGalleryImages(stay)',
    test: TEST,
    why: '대표 5장 + 객실 3장에서 차서 상세 이미지가 잘리고, 서버 첫 화면과 장수가 갈린다.',
  },
]
