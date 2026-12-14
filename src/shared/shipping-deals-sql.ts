// 서버(SQL) 전용 — 화면 번들에 안 실리게 `shipping-deals.ts` 와 나눴다(2026-12-14 첫 화면 무게 예산).
import { VOUCHER_CATEGORY_SQL_IN } from './constants/voucher-categories'
/**
 * 🚧 2026-12-14 대표 *"이용권이랑 같이 뜨면 안돼."* — 이용권이 함께 뜨는 소비자 목록(유어샵 핀·매장 페이지·
 *   찜·홈 수동 섹션)에서 **택배 상품을 빼는** SQL 조각. `isShippingDealProduct` 의 SQL 짝이다
 *   (택배 = 도매 아님 · 교환권 아님 · 이용권 카테고리 아님 ⇒ 그 부정). 택배 상품은 `/shipping-deals` 에만 뜬다.
 *   가드 `shipping-voucher-separation-2026-12-14.test.ts`.
 */
export function notShippingProductSql(alias: string): string {
  const a = alias ? `${alias}.` : ''
  return `(COALESCE(${a}is_supply_product, 0) = 1 OR COALESCE(${a}deal_only, 0) = 1 OR COALESCE(${a}category, '') IN (${VOUCHER_CATEGORY_SQL_IN}))`
}
