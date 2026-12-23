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
    file: 'src/pages/RestaurantMapPage.tsx', find: 'const startAt = useMemo(() => displayList.find(', replace: 'const startAt = useMemo(() => filtered.find(', test: TEST,
    why: '입점 매장이 첫 줄일 때 둘이 어긋난다.',
  },
  {
    name: '[지도 첫 자리] 지도가 서기 전에는 전체 순서로 그린다(둘째 줄이 나중에 바뀐다)',
    file: 'src/pages/RestaurantMapPage.tsx', find: 'pickViewportList(displayList, guess).viewportList', replace: 'displayList', test: TEST,
    why: '지도가 서는 순간 읽던 줄이 바뀐다(밀림 0.04).',
  },
  {
    name: '[지도 첫 자리] 서버 첫 줄은 보이는 매장을 앞에 안 둔다',
    file: 'src/worker/utils/map-first-screen.ts', find: 'return [...inView, ...rest].slice(0, MAP_FS_ROWS)', replace: 'return sorted.slice(0, MAP_FS_ROWS)', test: TEST,
    why: '서버 그림과 앱 목록의 둘째 줄이 갈린다.',
  },
]
