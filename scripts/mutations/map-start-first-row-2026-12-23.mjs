/** 지도는 목록 첫 줄의 매장에서 열린다 — src/tests/unit/map-start-first-row-2026-12-23.test.tsx */
const TEST = 'src/tests/unit/map-start-first-row-2026-12-23.test.tsx'
export default [
  {
    name: '[지도 첫 자리] 지도가 목록 첫 줄과 다른 매장에서 열린다',
    file: 'src/pages/restaurant-map/useKakaoMap.ts', find: 'startAtRef.current ?? list[0]', replace: 'list[0]', test: TEST,
    why: '지도가 서는 순간 읽던 목록이 통째로 바뀐다(밀림 0.10).',
  },
  {
    name: '[지도 첫 자리] 화면에 그린 목록이 아니라 정렬만 한 목록을 넘긴다',
    file: 'src/pages/RestaurantMapPage.tsx', find: 'startAt: displayList.find(', replace: 'startAt: filtered.find(', test: TEST,
    why: '입점 매장이 첫 줄일 때 둘이 어긋난다.',
  },
]
