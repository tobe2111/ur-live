/**
 * 📍 숙소 카카오맵 버튼 핀 링크 (2026-12-20 플레이가비 '검색 결과 없음') — 주입 매니페스트.
 * 가드: src/tests/unit/stay-kakao-pin-link-2026-12-20.test.ts
 */
const TEST = 'src/tests/unit/stay-kakao-pin-link-2026-12-20.test.ts'

export default [
  {
    name: '[카카오 핀] 숙소 상세가 핀 링크를 끈다',
    file: 'src/pages/StayDetailPage.tsx',
    find: '                pinLink\n',
    replace: '',
    test: TEST,
    why: '카카오에 등록 안 된 숙소에서 카카오맵 버튼이 다시 "검색 결과 없음" 이 된다.',
  },
  {
    name: '[카카오 핀] 지도 부품이 pinLink 를 무시한다',
    file: 'src/components/RestaurantMiniMap.tsx',
    find: '    : pinLink && resolvedCoord\n',
    replace: '    : false && resolvedCoord\n',
    test: TEST,
    why: '켜도 검색 링크로 떨어진다.',
  },
  {
    name: '[카카오 핀] 이름 쉼표가 좌표 칸을 민다',
    file: 'src/shared/kakao-place-url.ts',
    find: ".replace(/,/g, ' ')",
    replace: '',
    test: TEST,
    why: '이름에 쉼표가 있으면 카카오가 위도를 이름으로 읽어 엉뚱한 곳에 핀을 꽂는다.',
  },
]
