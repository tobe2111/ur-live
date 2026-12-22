/** 🧬 주입: 판매 끝난 이용권 · 생활 숨김 · 상권 리포트 · 광고 영상 (2026-12-23 대표 "응 모두 고치고 생활 이용권도 숨겨줘"). */
const T = 'src/tests/unit/closed-sale-life-area-2026-12-23.test.tsx'
export default [
  { name: '닫힌것숨김: 내린 이용권이 다시 살 수 있는 척한다', file: 'src/features/group-buy/api/group-buy-public.routes.ts', find: "=== 0 ? { group_buy_status: 'expired', search_hidden: true } : {}", replace: '=== 0 ? {} : {}', test: T, why: '누르고 나서야 오류를 본다.' },
  { name: '닫힌것숨김: 생활 이용권이 지역 통계에 다시 섞인다', file: 'src/features/group-buy/api/regions.routes.ts', find: "      AND ${publicCategorySql('p.category')}\n", replace: '', test: T, why: '심사 동안 숨기기로 한 것이 보인다.' },
  { name: '닫힌것숨김: 상권 리포트에 학원·병원이 섞인다', file: 'src/features/marketing/api/area-report-public.routes.ts', find: 'apv_perm_ymd >= ? AND ${KIND_SQL}`', replace: 'apv_perm_ymd >= ?`', test: T, why: '숫자가 실제 상권과 다르다.' },
  { name: '닫힌것숨김: 광고 대행사 영상이 후기로 뜬다', file: 'src/shared/creator-content.ts', find: "test(String(text ?? '')) || isAdAgencyText(text)", replace: "test(String(text ?? ''))", test: T, why: '손님이 광고로 읽는다.' },
  { name: '닫힌것숨김: 제목 없는 쇼츠가 앞에 온다', file: 'src/features/urshorts/api/urshorts.routes.ts', find: 'data: titledFirst(spreadSameProduct(', replace: 'data: (spreadSameProduct(', test: T, why: '동네 이름만 적힌 카드가 먼저 보인다.' },
]
