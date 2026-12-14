/**
 * 🔎 상품별 **외부 검색(구글·네이버 등) 노출** 설정 — 2026-12-14 대표
 *   *"각 제품마다 검색 노출/미노출 정할 수도 있나?"* → *"검색 노출이라는 건 구글이나 외부 사이트에 노출되는걸 얘기하는거야."*
 *
 * 저장: `product_supply_meta` 의 키 하나(`products` 컬럼 추가 금지 — 예산제).
 * 효과(숨김일 때) 세 곳이 **이 파일 하나**를 본다:
 *   ① 상세 서버 메타 `noindex`(`buildProductMeta`) ② 화면 `<SEO noindex>` ③ sitemap 제외(→ IndexNow 도 sitemap 을 읽으니 함께 빠진다).
 * ⚠️ 사이트 **안** 검색·목록·링크 공유는 그대로다 — 외부 검색엔진 색인만 막는다.
 * 가드 `search-visibility-2026-12-14.test.ts`.
 */
export const SEARCH_HIDDEN_META_KEY = 'search_noindex'

/** 메타 레코드(키→값)에서 숨김 여부. 값이 정확히 '1' 일 때만 숨김(없음·빈값 = 노출, 종전과 같다). */
export function isSearchHidden(meta: Record<string, string> | null | undefined): boolean {
  return String(meta?.[SEARCH_HIDDEN_META_KEY] ?? '').trim() === '1'
}

/** SQL 조각 — 숨김 상품을 뺀다. `col` 은 상품 id 컬럼(예: `products.id`). */
export function searchHiddenExcludeSql(col: string): string {
  return `${col} NOT IN (SELECT product_id FROM product_supply_meta WHERE key = '${SEARCH_HIDDEN_META_KEY}' AND value = '1')`
}
