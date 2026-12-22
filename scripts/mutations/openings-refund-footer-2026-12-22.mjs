/** 🧬 주입: 새 가게 목록 · 환불 약속 · 맨 아래 문구 · 블로그 태그 (2026-12-22 대표 "응"). */
const T = 'src/tests/unit/openings-refund-footer-2026-12-22.test.tsx'
const API = 'src/features/marketing/api/new-openings-public.routes.ts'
export default [
  { name: '새가게정리: 업종을 안 거른다', file: API, find: 'apv_perm_ymd >= ? AND ${KIND_SQL}`', replace: 'apv_perm_ymd >= ?`', test: T, why: '학원이 목록을 통째로 차지한다.' },
  { name: '새가게정리: 편의점이 섞인다', file: API, find: " AND COALESCE(uptae, '') != '편의점'", replace: '', test: T, why: '식당·카페·뷰티숍이라는 소개와 다르다.' },
  { name: '새가게정리: 모르는 지역이면 전국을 준다', file: API, find: 'region && !names.length ? []', replace: 'false ? []', test: T, why: '누른 지역과 다른 가게가 나온다.' },
  { name: '새가게정리: 자동환불 예외가 빠진다', file: 'src/worker/utils/guest-first-screen.ts', find: '${esc(c.refundNote)}', replace: '', test: T, why: '숙소와 교환권 손님에게 없는 환불을 약속한다.' },
  { name: '새가게정리: 결제 화면이 숙소에도 자동환불을 약속한다', file: 'src/pages/TossWidgetPayPage.tsx', find: '(숙소·교환권 제외)', replace: '', test: T, why: '숙소도 이 화면에서 결제한다.' },
  { name: '새가게정리: 맨 아래에 배송이 돌아온다', file: 'src/shared/company-info.ts', find: "label: '환불 정책'", replace: "label: '배송 및 환불 정책'", test: T, why: '택배를 팔지 않는데 배송을 말한다.' },
  { name: '새가게정리: 블로그 태그를 전부 늘어놓는다', file: 'src/shared/blog-page.ts', find: '.slice(0, BLOG_TAG_MAX)', replace: '', test: T, why: '누르면 글 하나뿐인 버튼이 수십 개 뜬다.' },
]
