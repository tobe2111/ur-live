/**
 * 📦 배송 공구 입구 상수 — **import 0 인 잎 모듈**.
 *   홈 탭 줄(`deal-cats`)·PC 상단(`pc-topnav-first`)이 이것만 읽는다. `shipping-deals.ts`(판정)는
 *   `product-flow` 를 끌고 오므로 홈 청크에서 그걸 import 하면 청크 순환(lz-common → app-home → lz-gbDetail…)이 생긴다(2026-12-12 CI 실측).
 */
export const SHIPPING_DEALS_PATH = '/shipping-deals'
export const SHIPPING_DEALS_LABEL = '배송 공구'
