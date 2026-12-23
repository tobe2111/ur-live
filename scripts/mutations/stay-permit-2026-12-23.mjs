/** 🧬 주입: 숙소 영업신고 확인 · 예시 숙박 내리기 (2026-12-23) · 가드: src/tests/unit/stay-permit-2026-12-23.test.ts */
const T = 'src/tests/unit/stay-permit-2026-12-23.test.ts'
const P = 'src/shared/stay-permit.ts'
const H = 'src/worker/utils/hide-demo-stays.ts'
const S = 'src/features/group-buy/api/stays-public.routes.ts'
const A = 'src/features/admin/api/admin-stays/stay-permits.ts'
export default [
  { name: 'staypermit: 목록이 확인 전 숙소를 보여 준다', file: 'src/shared/db/consumer-visible-product.ts',
    find: ' AND ${stayPermitOkSql(alias)})`', replace: ')`', test: T, why: '서류를 확인하지 않은 숙소가 손님 목록에 뜬다.' },
  { name: 'staypermit: 숙소 검색이 확인을 건너뛴다', file: S,
    find: "         AND p.is_active = 1 AND ${stayPermitOkSql('p')}\n", replace: '         AND p.is_active = 1\n', test: T, why: '숙소 검색에만 확인 전 숙소가 남는다.' },
  { name: 'staypermit: 이용권 결제 길이 뚫린다', file: 'src/worker/utils/fcfs-gate.ts',
    find: 'if (await isStayPermitBlocked(DB, Number(productId)))', replace: 'if (false)', test: T, why: '먼저 판매형 숙소가 확인 없이 결제된다.' },
  { name: 'staypermit: 결제 직전 확인이 빠진다', file: S,
    find: 'if (await isStayPermitBlocked(c.env.DB, pid))', replace: 'if (false)', test: T, why: '예약을 만든 뒤 멈춘 숙소가 카드 청구까지 간다.' },
  { name: 'staypermit: 반려해도 옛 숙소는 계속 팔린다', file: P,
    find: " AND NOT ${has('rejected')}))`", replace: '))`', test: T, why: '사람이 멈춘 숙소가 그대로 팔린다.' },
  { name: 'staypermit: 서류 없이 확인 완료', file: A,
    find: 'if (verify && (!m[K.url] || !m[K.no]))', replace: 'if (false)', test: T, why: '서류를 안 본 숙소가 확인 완료가 된다.' },
  { name: 'staypermit: 남의 숙소에 서류를 낸다', file: 'src/features/seller/api/stay-permit.routes.ts',
    find: "WHERE id = ? AND seller_id = ? AND category = 'stay_voucher'`", replace: "WHERE id = ? AND ? > 0 AND category = 'stay_voucher'`", test: T, why: '다른 매장이 서류를 바꿔 판매를 멈출 수 있다.' },
  { name: 'demostay: 입점 숙소까지 내린다', file: H,
    find: "WHERE category = 'stay_voucher' AND seller_id IS NULL AND is_active = 1 AND ${demoSlugSql('products')}`", replace: "WHERE category = 'stay_voucher' AND is_active = 1`", test: T, why: '진짜 매장 숙소의 판매가 멈춘다.' },
]
