/**
 * 🔗 사업자등록번호 → 업체 이메일 조회 (2026-12-02 대표 *"ur-team.com 어드민에서 모으고 있을거야. 거기에
 *    이메일정보를 붙혀주면 돼."* → 방법 A "자동 연결").
 *
 *   ur-team.com 의 파워링크 광고주 표는 사업자등록번호를 갖고 있고 이메일은 없다. 유어애즈 업체 풀은 같은 번호로
 *   이메일을 갖고 있다(대부분 통신판매업 신고 공공데이터). 두 DB 는 계정이 달라 직접 못 잇는다 →
 *   **번호를 받아 이메일을 돌려주는 읽기 전용 통로** 하나만 둔다. 쓰기는 없다.
 *
 *   지키는 것
 *     · 열쇠는 번호뿐이다(이름으로 맞추지 않는다 — 비슷한 이름의 다른 업체에 남의 이메일이 붙는다)
 *     · 살아 있는 행만(active=1 · 병합 안 된 행) — 폐업·보류(중국 메일 등)로 내린 행의 이메일은 안 나간다
 *     · 기본은 공공 원부에서 온 이메일만(`PUBLIC_SOURCES`). 홈페이지 수집분은 `all=1` 로 명시해야 나온다
 *     · `company_key` UNIQUE 인덱스를 탄다 — `IN (서브쿼리)` 로 쓰면 active 인덱스로 70만 행을 훑는다(라이브 플랜 실측)
 */
export const LOOKUP_MAX = 500
/** 공공 원부(통신판매업 신고 · 정부 등록부 · 레지스트리)에서 온 이메일. 홈페이지·카카오 수집분은 여기 없다. */
export const PUBLIC_SOURCES = ['commerce', 'govreg', 'registry'] as const

export interface EmailLookupHit { business_no: string; email: string; source: string | null; company_name: string }

/** 숫자 10자리만 남긴다. 10자리가 아니면 버린다(중복 제거 · 입력 순서 유지). */
export function normalizeBusinessNos(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  for (const v of input) {
    if (typeof v !== 'string' && typeof v !== 'number') continue
    const d = String(v).replace(/\D/g, '')
    if (d.length === 10) seen.add(d)
  }
  return [...seen]
}

export const EMAIL_LOOKUP_SQL = `SELECT substr(l.company_key, 3) AS business_no, l.email AS email, l.contact_source AS source, l.company_name AS company_name
  FROM json_each(?) j CROSS JOIN ad_company_leads l ON l.company_key = 'b:' || j.value
  WHERE l.active = 1 AND l.merged_into IS NULL AND l.email IS NOT NULL AND l.email != ''
    AND (? = 1 OR l.contact_source IN ('commerce', 'govreg', 'registry'))`

export async function lookupEmailsByBusinessNo(DB: D1Database, nos: string[], includeAll: boolean): Promise<EmailLookupHit[]> {
  if (!nos.length) return []
  const r = await DB.prepare(EMAIL_LOOKUP_SQL).bind(JSON.stringify(nos), includeAll ? 1 : 0).all<EmailLookupHit>()
  return r.results || []
}
