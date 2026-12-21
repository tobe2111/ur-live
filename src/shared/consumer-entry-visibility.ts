/**
 * 🧹 2026-12-21 (대표 "화면 전체 더 쉽게" 4번) — 꺼진 기능의 **입구**를 손님 화면에서 같이 끈다.
 *
 * 기능을 끈 플래그는 그 기능의 본 화면만 숨겼고, 다른 화면에 있던 입구(장바구니 아이콘·쿠폰 칸·견적 요청 줄)는
 * 남아 **들어가면 빈 화면**이었다. 입구마다 조건을 따로 적으면 다시 갈리므로 여기 한 곳에서 정한다.
 * 플래그를 되돌리면(쇼핑·담기·배송 공구·생활 서비스 재개) 입구도 저절로 돌아온다 — 화면·라우트는 지우지 않았다.
 */
import { SHOPPING_TAB_HIDDEN, VOUCHER_CART_UI_ENABLED, SHIPPING_DEALS_OPEN } from '@/shared/feature-flags'
import { LIFE_PUBLIC_CLOSED } from '@/shared/life-closed'

/** 장바구니 아이콘 — 담을 수 있는 물건(쇼핑 상품 · 이용권 담기 · 배송 공구)이 하나라도 열려 있을 때만. */
export const CART_ENTRY_VISIBLE = !SHOPPING_TAB_HIDDEN || VOUCHER_CART_UI_ENABLED || SHIPPING_DEALS_OPEN

/** 쿠폰 칸 — 쿠폰은 쇼핑 결제(`CheckoutPage`)에서만 쓴다. 이용권·교환권·숙소 결제엔 쿠폰 칸이 없다. */
export const COUPON_ENTRY_VISIBLE = !SHOPPING_TAB_HIDDEN

/** 마이 '내 견적 요청' 줄 — 생활 서비스가 공개돼 있을 때만. */
export const LIFE_REQUESTS_ENTRY_VISIBLE = !LIFE_PUBLIC_CLOSED
