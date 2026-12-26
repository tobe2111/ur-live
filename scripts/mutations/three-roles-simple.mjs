/** 되돌려-검증 — 세 역할 화면 정리(2026-12-23) */
const test = 'src/tests/unit/three-roles-simple-2026-12-23.test.tsx'
export default [
  { name: '[세 역할] 같은 예약 시간이 또 쌓인다', file: 'src/pages/seller-booking-slots/model.ts', find: 'times.filter(([s, e]) => !have.has(`${d}|${s}|${e}`))', replace: 'times.filter(() => have.size >= 0)', test, why: '두 번 누르면 손님 화면에 같은 시간이 두 개 뜬다.' },
  { name: '[세 역할] 매장 찾기에 주인 없는 예시가 다시 섞인다', file: 'src/features/group-buy/api/marketing/discovery.ts', find: "JOIN sellers s ON s.id = p.seller_id AND s.status = 'approved'", replace: 'LEFT JOIN sellers s ON s.id = p.seller_id', test, why: '소개비 요청을 누르면 오류로 끝난다.' },
  { name: '[세 역할] 매장 등록 버튼이 다시 안 보인다', file: 'src/pages/SellerProspectsPage.tsx', find: ' data-testid="prospect-add"', replace: ' hidden', test, why: '안내에는 있는데 화면엔 없는 버튼 — 등록할 길이 없다.' },
  { name: '[세 역할] 아직 안 파는 이용권이 담기 화면에 다시 나온다', file: 'src/pages/curator-page/LinkshopPinPicker.tsx', find: '(!it.fcfs?.alert || pinMap.has(it.id))', replace: 'true', test, why: '담아도 손님이 살 수 없다.' },
  { name: '[세 역할] 꺼진 제도의 소개비 2% 를 다시 약속한다', file: 'src/pages/curator-page/LinkshopPinPicker.tsx', find: 'meta={p?.my_deal_pct != null ?', replace: 'meta={(item as { referral_commission_rate?: number }).referral_commission_rate ?', test, why: '끝난 제도의 비율을 적으면 지급되지 않는 돈을 약속한다.' },
]
