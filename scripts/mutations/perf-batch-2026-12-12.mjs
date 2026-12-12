/**
 * 🧬 주입 — 2026-12-12 라이브 속도·밀림 묶음.
 * 가드: upload-no-data-url-fallback · fcfs-reserve-slot · seller-seed-products (각 2026-12-12)
 */
export default [
  {
    name: '📤 사진 편집기가 업로드 실패를 data URL 로 칸에 넣는다(상품 행에 base64 수백 KB — /pass/3123 첫 글자 2초)',
    file: 'src/components/seller/PhotoGalleryEditor.tsx',
    find: '          // 칸을 비운 채 둔다',
    replace: '          added.push(await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(compressed) }))\n          // 칸을 비운 채 둔다',
    test: 'src/tests/unit/upload-no-data-url-fallback-2026-12-12.test.ts',
    why: 'data URL 히어로는 서버 첫 화면이 못 그려 로더로 폴백하고, HTML 이 상품 사진만큼 커진다.',
  },
  {
    name: '📏 추첨 응모 칸이 응답 전 자리를 비워 두지 않는다(/pass 밀림 0.037)',
    file: 'src/features/group-buy/FcfsApplyBlock.tsx',
    find: '  if (reserve && pending) return <FcfsApplyPlaceholder',
    replace: '  if (false && reserve && pending) return <FcfsApplyPlaceholder',
    test: 'src/tests/unit/fcfs-reserve-slot-2026-12-12.test.tsx',
    why: '응답 때 100px 칸이 끼어들어 팔아보기·구역 탭·본문이 통째로 밀린다.',
  },
  {
    name: '🛍️ /s/ 셀러 유어샵이 시드에 실린 상품을 첫 렌더에 안 쓴다(밀림 0.088)',
    file: 'src/pages/SellerPublicPage.tsx',
    find: ': (embeddedProductsOf(seller) ?? [])))',
    replace: ': []))',
    test: 'src/tests/unit/seller-seed-products-2026-12-12.test.ts',
    why: '상품 요청 응답 때 헤더 숫자 줄과 목록이 한꺼번에 끼어든다.',
  },
]
