/** 🧬 주입 — 에이전시 화면 합치기(2026-12-26). 가드: src/tests/unit/agency-merge-2026-12-26.test.ts */
const T = 'src/tests/unit/agency-merge-2026-12-26.test.ts'
const CS = 'src/features/agency-console/api/channel-sales.ts'
export default [
  { name: '🧩 에이전시 합치기 — 판매 목록이 매장 범위를 안 본다', file: CS,
    find: "        WHERE p.seller_id IN (${scope.sql}) AND COALESCE(v.is_experience, 0) = 0 ${sinceSql}\n        GROUP BY", replace: "        WHERE (1 = 1 OR p.seller_id IN (${scope.sql})) AND COALESCE(v.is_experience, 0) = 0 ${sinceSql}\n        GROUP BY", test: T,
    why: '배정 안 된 매장의 판매가 모든 매장 목록에 섞인다. 에러 0.' },
  { name: '🧩 에이전시 합치기 — 석 장을 석 줄로 늘어놓는다', file: CS,
    find: 'GROUP BY o.id, v.product_id, v.status', replace: 'GROUP BY v.id', test: T, why: '한 번 팔린 것이 여러 번 팔린 것처럼 보인다.' },
  { name: '🧩 에이전시 합치기 — 모든 매장 창구가 매장 전부를 연다', file: 'src/features/agency-console/api/agency-store-sales.ts',
    find: 'activeStoreScopeSql(me.staffId, me.agencyId, MAX_STORES), me.agencyId', replace: "{ sql: 'SELECT id FROM sellers', binds: [] }, me.agencyId", test: T, why: '직원에게 안 맡긴 매장까지 보인다.' },
  { name: '🧩 에이전시 합치기 — 비밀번호 줄이 설정에 또 생긴다', file: 'src/pages/agency-console/AgencyMyPage.tsx',
    find: '          <ListRow icon={<MessageIcon', replace: '          <ListRow icon={null} label="비밀번호 바꾸기" />\n          <ListRow icon={<MessageIcon', test: T, why: '같은 일이 두 곳에 있으면 다시 헷갈린다.' },
  { name: '🧩 에이전시 합치기 — 다크에서 고르는 칸 글자가 안 보인다', file: 'src/pages/agency-console/AgencyAuthShell.tsx',
    find: '`${inputCls} dark:text-white ', replace: '`${inputCls} ', test: T, why: '직원인지 관리자인지 안 보인 채 초대한다.' },
  { name: '🧩 에이전시 합치기 — 예약 높이가 줄 둘 몫으로 돌아간다', file: 'src/pages/agency-console/AgencyStoresPanel.tsx',
    find: 'const PLATE_FIRST_PX = 156', replace: 'const PLATE_FIRST_PX = 204', test: T, why: '마이를 열 때마다 아래가 48px 딸려 올라간다.' },
]
