const test = 'src/tests/unit/seller-number-not-user-number-2026-12-24.test.ts'
export default [
  {
    name: '[매장 번호] 일괄 등록이 손님 로그인도 받는다',
    file: 'src/features/bulk-upload/api/bulk-upload.routes.ts',
    find: 'import { requireSellerOrAdmin, getCurrentUser }',
    replace: 'import { requireAuth as requireSellerOrAdmin, getCurrentUser }',
    test,
    why: '손님 번호와 같은 번호의 남의 매장에 상품이 들어간다.',
  },
  {
    name: '[매장 번호] 유튜브 신청 목록이 손님 로그인도 받는다',
    file: 'src/features/youtube-growth/api/youtube-growth.routes.ts',
    find: "youtubeGrowthRoutes.get('/my', requireSeller(),",
    replace: "youtubeGrowthRoutes.get('/my', requireAuth(),",
    test,
    why: '번호가 같은 남의 매장 신청 내역이 보인다.',
  },
]
