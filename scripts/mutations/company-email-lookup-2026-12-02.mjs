/**
 * 🔗 사업자등록번호 → 업체 이메일 조회 (2026-12-02) — 주입 매니페스트.
 * 가드: src/tests/unit/company-email-lookup-2026-12-02.test.ts
 */
const TEST = 'src/tests/unit/company-email-lookup-2026-12-02.test.ts'
const LIB = 'src/features/marketing/api/company-email-lookup.ts'

export default [
  {
    name: '🔗 이메일 조회가 내린 행(폐업·보류)의 이메일을 내보낸다',
    file: LIB,
    find: 'WHERE l.active = 1 AND l.merged_into IS NULL AND',
    replace: 'WHERE l.merged_into IS NULL AND',
    test: TEST,
    why: '폐업했거나 보류(중국 메일 등)로 내린 업체의 이메일이 다른 서비스로 흘러간다.',
  },
  {
    name: '🔗 이메일 조회가 기본으로 홈페이지 수집분까지 내보낸다',
    file: LIB,
    find: "AND (? = 1 OR l.contact_source IN ('commerce', 'govreg', 'registry'))",
    replace: 'AND (? = 1 OR 1 = 1)',
    test: TEST,
    why: '기본은 공공 원부 이메일만이라는 약속이 깨진다 — 홈페이지에서 긁은 주소는 명시(all)해야 나가야 한다.',
  },
  {
    name: '🔗 이메일 조회가 업체 표를 훑는다',
    file: LIB,
    find: "FROM json_each(?) j CROSS JOIN ad_company_leads l ON l.company_key = 'b:' || j.value\n  WHERE",
    replace: "FROM ad_company_leads l\n  WHERE l.company_key IN (SELECT 'b:' || value FROM json_each(?)) AND",
    test: TEST,
    why: '라이브 플랜 실측: IN(서브쿼리)는 active 인덱스로 70만 행을 훑는다 — 조회 한 번이 D1 읽기 예산을 태운다.',
  },
  {
    name: '🔗 이메일 조회가 통계 캐시 폐기 뒤에 마운트된다',
    file: 'src/features/marketing/api/partner-pool.routes.ts',
    find: "app.use('*', requireAdmin())\napp.route('/', partnerPoolEmailLookupRoutes)",
    replace: "app.use('*', requireAdmin())",
    test: TEST,
    why: 'POST 라서 조회할 때마다 업체 통계 캐시가 폐기된다(또는 마운트가 사라져 통로가 죽는다).',
  },
]
