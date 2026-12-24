/** 2026-12-25 — 링크를 받아 여는 화면 */
const T = 'src/tests/unit/link-landing-2026-12-25.test.tsx'
export default [
  { name: '📩 링크 화면 — 에이전시를 두 번 말한다', file: 'src/shared/agency-store-invite.ts', find: "return n.endsWith('에이전시') ? n : `${n} 에이전시`", replace: 'return `${n} 에이전시`', test: T, why: '"부산로컬 에이전시 에이전시가" 로 돌아간다.' },
  { name: '📩 링크 화면 — 맡긴 뒤 버튼이 셀러 로그인 벽으로 간다', file: 'src/pages/StoreAgencyInvitePage.tsx', find: "<LandingButton to={storeGoPath(picked[0], 'agency')}>", replace: "<LandingButton to=\"/seller/operators?who=agency\">", test: T, why: '카톡으로 온 사장님에겐 매장 좌석이 없다.' },
  { name: '📩 링크 화면 — 유어딜 수수료를 빼고 합계를 말한다', file: 'src/pages/link-landing/InviteTerms.tsx', find: '{urdealPct != null && <span className="text-[24px]', replace: '{true && <span className="text-[24px]', test: T, why: '모르는 요율을 0 으로 보고 적은 합계를 말한다.' },
  { name: '📩 링크 화면 — 막힌 코드에 나갈 버튼이 없다', file: 'src/pages/link-landing/CollabView.tsx', find: '<LandingButton to="/influencer/discover">소개할 매장 찾기</LandingButton>', replace: '', test: T, why: '막다른 길.' },
  { name: '📩 링크 화면 — 승인 전에 링크부터 권한다', file: 'src/pages/link-landing/CollabView.tsx', find: 'const showLink = !!link && !waiting', replace: 'const showLink = !!link', test: T, why: '소개비가 안 쌓이는 링크를 돌리게 한다.' },
  { name: '📩 링크 화면 — 판매 현황이 식사 이용권만 연다', file: 'src/features/group-buy/api/group-buy-voucher.routes.ts', find: 'category IN (${VOUCHER_CATEGORY_SQL_IN}) AND store_owner_token = ?', replace: "category = 'meal_voucher' AND store_owner_token = ?", test: T, why: '뷰티·숙소 사장님이 받은 링크가 403.' },
  { name: '📩 링크 화면 — 하단 탭이 버튼 자리를 되찾는다', file: 'src/lib/consumer-chrome.ts', find: ", '/store/stats', '/i']", replace: ", '/store/stats']", test: T, why: '바닥 버튼과 탭이 겹친다.' },
]
