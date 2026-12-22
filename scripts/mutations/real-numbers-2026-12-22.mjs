/** 🧬 주입 — 지어낸 숫자·실제 상호·겹친 버튼 (2026-12-22 대표 "응 겹친 버튼이랑 교환권 가짜 후기부터 모두 고쳐줘") */
const U = 'src/tests/unit/'
const PROOF = U + 'real-social-proof-2026-12-22.test.ts'
const ALIAS = U + 'demo-store-alias-2026-12-22.test.ts'
const A = 'src/worker/utils/demo-store-alias.ts'
const P = 'src/worker/utils/real-social-proof.ts'
export default [
  { name: '후기 — 만든 후기를 다시 센다', file: P, find: ' AND COALESCE(${a}is_generated,0) = 0`', replace: '`', test: PROOF, why: '교환권에 지어낸 별점과 후기 수가 되살아난다. 구글 검색 결과에도 나간다.' },
  { name: '후기 — 판매자 상품의 구매 수까지 덮는다', file: P, find: 'WHERE p.seller_id IS NULL AND COALESCE(p.sold_count,0) > 0', replace: 'WHERE COALESCE(p.sold_count,0) > 0', test: PROOF, why: '사장님 상품의 판매 수를 매시간 고쳐 쓴다.' },
  { name: '후기 — DB 정비가 새 트리거를 안 건다', file: 'src/worker/routes/repair-schema/column-repairs.ts', find: '    ...REVIEW_TRIGGER_REPAIRS,\n', replace: '', test: PROOF, why: '라이브의 옛 트리거가 남아 후기가 들어올 때마다 구매 수를 후기 x3 으로 올린다.' },
  { name: '후기 — 상세 목록이 만든 후기를 보여 준다', file: 'src/features/reviews/api/reviews.routes.ts', find: "WHERE product_id = ? AND ${realReviewSql()}\n  `", replace: 'WHERE product_id = ? AND is_visible = 1\n  `', test: PROOF, why: '숫자는 0 인데 요약 별점은 지어낸 값이 나온다.' },
  { name: '시범 — 전화를 안 지운다', file: A, find: 'SET restaurant_phone = NULL', replace: 'SET updated_at = updated_at', test: ALIAS, why: '계약하지 않은 가게의 번호(개인 휴대전화 포함)가 공개된다.' },
  { name: '시범 — 진짜 매장의 전화까지 지운다', file: A, find: "`p.slug LIKE 'demo-%' AND p.seller_id IS NULL`", replace: "`1 = 1`", test: ALIAS, why: '입점한 매장의 전화가 사라진다. 손님이 가게에 연락을 못 한다.' },
  { name: '시범 — 실제 상호로 안 되돌린다', file: A, find: ".filter((r) => (r.name || '').trim())", replace: '.filter(() => false)', test: ALIAS, why: '대표가 되돌리라고 한 지어낸 가게 이름이 그대로 남는다.' },
  { name: '시범 — 그 사이 바뀐 상호를 옛 이름으로 덮는다', file: A, find: " AND m.value = p.restaurant_name", replace: '', test: ALIAS, why: '매장이 바뀐 상품이 엉뚱한 옛 상호로 돌아간다.' },
  { name: '시범 — 숙소 합치기가 화면 이름으로 판정한다', file: 'src/features/admin/api/admin-stays/dedupe-demo-stays.ts', find: "WITH d AS (SELECT p.id, ${demoSrcSql('restaurant_name')} AS restaurant_name", replace: 'WITH d AS (SELECT p.id, p.restaurant_name', test: ALIAS, why: '"경주시 숙소" 가 여럿이라 서로 다른 숙소가 하나로 합쳐지고 나머지가 꺼진다.' },
  { name: '시범 — 매시간 회차가 안 되돌린다', file: 'src/worker/cron/demo-image-rehost.ts', find: 'await restoreDemoStores(DB)', replace: 'await Promise.resolve(0)', test: ALIAS, why: '라이브의 지어낸 이름이 영영 안 바뀐다.' },
  { name: '고정 버튼 — 본문 버튼이 보여도 떠 있다', file: 'src/pages/landing/StickyCta.tsx', find: 'setShown(visible.size === 0)', replace: 'setShown(true)', test: U + 'landing-sticky-cta-2026-12-22.test.tsx', why: '첫 화면에서 같은 버튼이 두 벌 겹친다.' },
  { name: '홈 배너 — 교환권 배너가 다시 나온다', file: 'src/features/banners/api/banners.routes.ts', find: "b.banner_slot === 'strip' && isVouchersLink", replace: 'false && isVouchersLink', test: U + 'exchange-voucher-home-banner-2026-12-22.test.ts', why: '딜이 없어 살 수 없는 화면으로 손님을 보낸다.' },
  { name: '지도 — 첫 줄 순서가 화면과 갈린다', file: 'src/worker/utils/map-first-screen.ts', find: 'boost(b) - boost(a) || priceDisplay(b).discount', replace: 'priceDisplay(b).discount', test: U + 'map-first-screen-2026-11-09.test.tsx', why: '서버가 그린 첫 상품이 앱이 켜질 때 다른 상품으로 바뀐다.' },
]
