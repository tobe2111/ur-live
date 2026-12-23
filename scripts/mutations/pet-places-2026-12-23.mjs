const T = 'src/tests/unit/pet-places-2026-12-23.test.tsx'
const C = 'src/features/pet-places/api/pet-places-sync.ts', F = 'src/worker/utils/pet-places-first-screen.ts', R = 'src/features/pet-places/api/pet-places.routes.ts'
export default [
  { name: '애견동반: 다른 장소의 조건을 붙인다', file: C, find: ".find((x) => field(x, 'contentid') === id) ?? {}", replace: '[0] ?? {}', test: T, why: '들어갈 수 없는 곳을 들어갈 수 있다고 적는다.' },
  { name: '애견동반: 다른 지역이 섞여도 저장한다', file: C, find: "if (p.foreign > p.count * 0.1) return fail('FOREIGN')", replace: '', test: T, why: '지역 조건이 무시된 응답을 부산 목록으로 믿는다.' },
  { name: '애견동반: 쉬는 시간을 안 지킨다', file: C, find: "if (now < Number(st.next_at || 0)) return 'WAIT'", replace: '', test: T, why: '하루 요청 한도를 금방 다 쓴다.' },
  { name: '애견동반: 동반 불가인 곳을 싣는다', file: C, find: "banned: guideOnly || /불가|금지/.test(scopeRaw || '')", replace: 'banned: false', test: T, why: '손님이 가서 못 들어간다.' },
  { name: '애견동반: 조건을 안 본 곳도 싣는다', file: R, find: ' AND checked_at IS NOT NULL`', replace: '`', test: T, why: '조건 없이 갈 수 있다고만 말한다.' },
  { name: '애견동반: 판매자 없는 예시 상품을 싣는다', file: R, find: ' AND p.seller_id IS NOT NULL', replace: '', test: T, why: '살 수 없는 예시가 섞인다.' },
  { name: '애견동반: 장소 이름을 그대로 HTML 로 넣는다', file: F, find: '${esc(p.name)}', replace: '${p.name}', test: T, why: '밖에서 온 글자가 화면 코드가 된다.' },
  { name: '애견동반: 빈 화면도 검색에 내보낸다', file: 'src/shared/pet-places-page.ts', find: '!!r && Number(r.total || 0) < PET_INDEX_MIN', replace: 'false', test: T, why: '빈 안내 화면이 색인된다.' },
  { name: '애견동반: 앱이 시드를 안 읽는다', file: 'src/pages/PetBusanPage.tsx', find: 'useState<PetPlacesResp | null>(readSeed)', replace: 'useState<PetPlacesResp | null>(null)', test: T, why: '서버가 그린 화면이 사라졌다 다시 뜬다.' },
  { name: '애견동반: 변경 금지 사진도 쓴다', file: C, find: "if (field(o, 'cpyrhtDivCd') !== 'Type1') return null", replace: '', test: T, why: '저작권 조건을 어기고 잘라 쓴다.' },
]
