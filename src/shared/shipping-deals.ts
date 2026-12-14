/**
 * 📦 배송 공구 — 순수 판정 SSOT (2026-12-12 대표 확정, 결재 `docs/decisions/2026-12-12-shipping-group-buy.md`).
 *
 * 배송 공구 = **택배로 받는 일반 상품**에 **기간 한정 특가 공구 세션**(`shared/gb-session.ts`)이 걸린 것.
 *   새 상품 타입이 아니다 — 이용권에 쓰는 같은 세션 엔진(시작·마감·특가)을 택배 상품에 얹는다.
 *   결제 금액은 이미 `order.routes` 가 `loadGbOrderPricing` 으로 공구가를 청구한다(2026-07-29 배선).
 *
 * 🔑 무엇이 배송 공구 상품인가: 이용권 카테고리가 아니고, 교환권(`deal_only=1`)이 아니고, 픽업(비배송)이 아닌 것.
 *   판정은 `isNoShippingProduct`(product-flow SSOT)를 그대로 쓴다 — 여기서 카테고리를 다시 세지 않는다.
 */
import { isNoShippingProduct } from './product-flow'
import { VOUCHER_CATEGORY_SQL_IN } from './constants/voucher-categories'

export { SHIPPING_DEALS_PATH, SHIPPING_DEALS_LABEL } from './shipping-deals-entry'

export interface ShippingDealCandidate {
  category?: string | null
  deal_only?: number | string | null
  is_supply_product?: number | string | null
}

/** 배송 공구 목록에 올라올 수 있는 상품인가(세션 여부와 별개 — 상품 종류만 본다). */
export function isShippingDealProduct(p: ShippingDealCandidate): boolean {
  if (Number(p.is_supply_product) === 1) return false // 도매(B2B) 상품은 소비자 공구가 아니다
  return !isNoShippingProduct({ category: p.category ?? null, deal_only: Number(p.deal_only) || 0 })
}

/** 마감까지 남은 시간을 사람이 읽는 말로. 지났거나 모르면 null. */
export function remainingLabel(deadlineIso: string | null | undefined, nowMs: number): string | null {
  if (!deadlineIso) return null
  const end = Date.parse(deadlineIso)
  if (!Number.isFinite(end)) return null
  const ms = end - nowMs
  if (ms <= 0) return null
  const min = Math.floor(ms / 60000)
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  if (d > 0) return `${d}일 ${h}시간 남음`
  if (h > 0) return `${h}시간 ${m}분 남음`
  return `${Math.max(1, m)}분 남음`
}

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
