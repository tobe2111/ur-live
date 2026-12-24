// ============================================================
// Order Routes - Multi-Seller Support
// POST /api/orders            - Create order for one seller
// GET  /api/orders            - List user's orders  
// GET  /api/orders/:id        - Get order detail
// POST /api/orders/:id/cancel - Cancel order (+ Toss Payments cancel)
// ============================================================

import { Hono } from 'hono'; import { SHOPPING_TAB_HIDDEN } from '../../shared/feature-flags'
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { rateLimit } from '../middleware/rate-limit';
import { tracedEndpoint } from '../utils/request-tracing';
import type { Env } from '../types/env';
import { OrderRepository } from '../repositories/order.repository';
import { ProductRepository } from '../repositories/product.repository';
import { QueryBuilder } from '../repositories/query-builder';
import { computeCouponDiscount } from '../../features/coupons/coupon-discount';
import { couponAppliesToOrder } from '../../shared/coupon-scope'; import { orderHasLiveStay, STAY_REFUND_ELSEWHERE, voucherOrderSelfCancelBlock } from '../utils/order-refund-guards';
// 🎟️ [gb-price-wiring 2026-07-29] 공구가 결제 배선 + 구 tier cap. 배경/이중할인 주의는 헬퍼 헤더 참조.
import { loadGbOrderPricing, computeGroupBuyCap } from '../utils/gb-order-pricing';
// 📦 픽업 = 배송 없음. 주문생성·견적이 **같은 판정**을 쓴다(헬퍼 헤더에 근거).
import { loadNoShippingCheck, resolveNoShipping } from '../utils/pickup-flags';
import { ensureOrdersDealUsed } from '../utils/ensure-order-columns';
import { revokeReferralCommissionsForOrder } from '../utils/referral-commission-revoke';
import { swallow } from '../utils/swallow';
import { hideOrder } from '../utils/hidden-orders';
import { requireUserType, type AuthUser } from '../middleware/auth';
import { calculateShippingFee, generateId } from '../../shared/utils';
import type { CreateOrderRequest } from '../../shared/types';
import { tossCancelPayment } from '../utils/toss-payments';
import { reverseOrderAncillaryOnRefund } from '../utils/order-refund';
import { tryVoucherPartialRefund } from '../utils/voucher-partial-refund'
import { notifyOrderCancelled } from '../utils/order-cancel-notify'
import { safeError } from '../utils/safe-error';
import { orderHasGiftedVoucher, GIFTED_REFUND_BLOCKED, orderHasPendingGift, GIFT_PENDING_REFUND_BLOCKED } from '../utils/voucher-gift'; import { PARTIAL_SELF_REFUND_BLOCKED } from '../utils/order-self-refund';
import { createDashboardNotification } from '../../features/notifications/api/dashboard-notifications.routes';
// AuthVariables compatible with auth.ts AuthUser
type AuthVariables = { user: AuthUser };

const ordersRouter = new Hono<{ Bindings: Env; Variables: AuthVariables }>(); export const ADMIN_ORDER_PATH = /^\/api\/orders\/[^/]+(\/cancel)?$/;

// All order routes require authentication (Firebase + JWT support)
ordersRouter.use('*', requireUserType('user', 'admin')); // 🔐 2026-11-17 셀러·에이전시 토큰의 id 를 유저 id 로 읽던 것(주문 PII) — 셀러 주문은 /api/seller/orders
ordersRouter.use('*', async (c, next) => (c.get('user')?.type === 'admin' && !ADMIN_ORDER_PATH.test(c.req.path) ? c.json({ success: false, error: 'Forbidden' }, 403) : next())); // 관리자는 개별 조회·취소만 — '내 주문 목록'은 admins.id 를 users.id 로 읽는다

/**
 * 🛡️ Order ID 포맷 검증 (스키마 이중화: INTEGER or TEXT/nanoid).
 * 영숫자 + 하이픈 + 언더스코어, 1~64자만 허용 — 제어문자/SQL 메타문자 차단.
 */
function isValidOrderId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 64 && /^[A-Za-z0-9_-]+$/.test(id);
}

/**
 * Firebase UID → DB user_id 변환 헬퍼
 * users 테이블에서 firebase_uid로 정수 id를 조회
 * 없으면 Firebase UID 자체를 fallback으로 사용 (새 스키마 호환)
 */
async function getUserDbId(db: D1Database, firebaseUid: string): Promise<string> {
  try {
    const row = await (db
      .prepare('SELECT id FROM users WHERE firebase_uid = ? LIMIT 1')
      .bind(firebaseUid)
      .first() as Promise<{ id: string | number } | null>);
    if (row?.id != null) return String(row.id);
  } catch {
    // users 테이블에 firebase_uid 컬럼이 없는 경우 (새 스키마) → Firebase UID 직접 사용
  }
  return firebaseUid; // fallback: 새 스키마에서는 Firebase UID = users.id
}

const createOrderSchema = z.object({
  seller_id: z.string().optional().default(''),
  order_number: z.string().min(1),
  items: z.array(z.object({
    product_id: z.string().min(1),
    quantity: z.number().int().positive().max(99),
    options: z.record(z.string(), z.string()).optional(),
    // 🛡️ 2026-07-02 (쇼핑 전수조사): 옵션 상품은 option_id 전달 → 서버가 price_adjustment 를 권위
    //   재계산(클라 snapshot 불신) + 옵션별 재고 CAS 차감. 없으면 기본 상품(옵션 없음).
    option_id: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]).nullish(),
  })).min(1),
  shipping_address: z.object({
    postal_code: z.string(),
    address1: z.string(),
    address2: z.string().optional(),
    city: z.string().optional(),
    country: z.string().default('KR'),
    recipient_name: z.string().optional(),
  }),
  shipping_name: z.string(),
  shipping_phone: z.string(),
  shipping_memo: z.string().optional(),
  idempotency_key: z.string().min(1),
  // 💸 2026-06-17: 할인 입력 — 서버가 재계산/검증하는 '입력값'일 뿐, 신뢰하지 않음.
  //   coupon_id → 서버가 쿠폰 규칙으로 재계산 + 1회 소비. deal_used → 잔액 검증 후 적용.
  //   discount_amount/coupon_discount → 공구할인 portion(= 총할인 − 쿠폰 − 딜) 분리용 입력(클램프).
  //   (구버전 zod 가 이 필드를 strip 해 total_amount 에서 할인 누락 → confirm 금액불일치 400.)
  coupon_id: z.number().int().positive().nullish(),
  deal_used: z.number().int().nonnegative().max(1_000_000_000).optional(),
  discount_amount: z.number().int().nonnegative().max(1_000_000_000).optional(),
  coupon_discount: z.number().int().nonnegative().max(1_000_000_000).optional(),
});

// POST /api/orders
// 🛡️ 2026-05-23: tracedEndpoint — 1% 샘플링 + 500 무조건 보존 (재현 곤란 영구 제거)
ordersRouter.post('/', rateLimit({ action: 'create_order', max: 10, windowSec: 60 }), tracedEndpoint('orders:create'), async (c) => {
  // 🛡️ 2026-05-23: stage 추적 — 500 발생 시 어느 단계에서 실패했는지 _debug 에 노출.
  //   사용자 신고 후 운영 _debug 만 보고 진짜 원인 (auth? schema? stock? insert?) 즉시 식별.
  let stage = 'init';
  if (SHOPPING_TAB_HIDDEN) return c.json({ success: false, error: '지금은 쇼핑 주문을 받지 않아요', code: 'SHOPPING_CLOSED' }, 410); // 🔒 2026-11-25 숨긴 탭의 서버 문 — 이 길은 이용권을 발급하지 않는다(shopping-rail-closed 시험)
  try {
    stage = 'auth';
    const firebaseUid = String(c.get('user').id);
    const userId = await getUserDbId(c.env.DB, firebaseUid);
    stage = 'parse-body';
    const body = await c.req.json();

    // 🛡️ Idempotency-Key 헤더가 있으면 body 의 idempotency_key 보다 우선 적용 (HTTP 표준 호환)
    const headerIdempotencyKey = c.req.header('Idempotency-Key') || c.req.header('idempotency-key');
    if (headerIdempotencyKey && typeof headerIdempotencyKey === 'string' && headerIdempotencyKey.length > 0 && headerIdempotencyKey.length <= 128) {
      body.idempotency_key = headerIdempotencyKey;
    }

    stage = 'validate-schema';
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({
        success: false,
        error: '입력 데이터가 올바르지 않습니다',
        details: parsed.error.issues,
      }, 400);
    }

    const request: CreateOrderRequest = parsed.data;
    const orderRepo = new OrderRepository(c.env.DB);
    const productRepo = new ProductRepository(c.env.DB);

    // Idempotency check - return existing order if already created
    // ✅ BUG #43 FIX: Scope to current user to prevent cross-user idempotency collisions.
    stage = 'idempotency-lookup';
    const existingOrder = await orderRepo.findByIdempotencyKey(request.idempotency_key, userId);
    if (existingOrder) {
      if (import.meta.env.DEV) console.log('[ORDERS] Idempotent request, returning existing order:', existingOrder.id);
      return c.json({ success: true, data: existingOrder }, 200);
    }

    // Fetch seller info
    // Note: old schema (migration 0003 + 0035) uses 'shipping_fee' column
    //       new schema (001_initial.sql) uses 'base_shipping_fee' column
    //       Try new schema first, fall back to old schema column name
    stage = 'seller-lookup';
    const qb = new QueryBuilder(c.env.DB);
    type SellerRow = { id: string; name: string; base_shipping_fee: number; free_shipping_threshold: number | null; status: string };
    let seller: SellerRow | null = null;
    if (request.seller_id) {
      try {
        seller = await qb.queryOne<SellerRow>(
          'SELECT id, name, base_shipping_fee, free_shipping_threshold, status FROM sellers WHERE id = ?',
          [request.seller_id]
        );
      } catch {
        // Old schema: 'base_shipping_fee' column doesn't exist, try 'shipping_fee'
        try {
          const row = await qb.queryOne<Omit<SellerRow, 'base_shipping_fee'> & { shipping_fee: number }>(
            'SELECT id, name, shipping_fee, free_shipping_threshold, status FROM sellers WHERE id = ?',
            [request.seller_id]
          );
          if (row) seller = { ...row, base_shipping_fee: row.shipping_fee ?? 3000 };
        } catch {
          console.warn('[ORDERS] Seller query failed for seller_id:', request.seller_id, '— using default shipping fee');
        }
      }
    }

    // seller_id 없거나 ACTIVE 아닌 경우 기본값 사용 (주문 차단 대신 경고 로그)
    if (!seller) {
      console.warn('[ORDERS] Seller not found or inactive:', request.seller_id, '— using default shipping fee');
    }

    // Block orders targeting a suspended/unapproved seller.
    // Defensive: only enforce when a seller row was actually fetched (skip for
    // seller-less legacy orders where `seller` stays null).
    if (seller && request.seller_id) {
      try {
        const gate = await qb.queryOne<{ id: string }>(
          "SELECT id FROM sellers WHERE id = ? AND status = 'approved' AND (is_active IS NULL OR is_active = 1)",
          [request.seller_id]
        );
        if (!gate) {
          return c.json(
            { success: false, error: '판매자가 정지되었거나 존재하지 않습니다.' },
            400
          );
        }
      } catch {
        // If is_active column doesn't exist, fall back to status-only check
        try {
          const gate = await qb.queryOne<{ id: string }>(
            "SELECT id FROM sellers WHERE id = ? AND status = 'approved'",
            [request.seller_id]
          );
          if (!gate) {
            return c.json(
              { success: false, error: '판매자가 정지되었거나 존재하지 않습니다.' },
              400
            );
          }
        } catch { /* defensive — skip gate if schema doesn't support it */ }
      }
    }

    // Validate and fetch products
    stage = 'product-lookup';
    const productIds = request.items.map(i => i.product_id);
    const products = await productRepo.findByIds(productIds);

    if (products.length !== productIds.length) {
      const missingIds = productIds.filter(id => !products.find(p => p.id === id));
      return c.json({ success: false, error: `일부 상품을 찾을 수 없습니다 (ID: ${missingIds.join(', ')})` }, 400);
    }

    // seller_id가 빈 문자열이면 null로 치환 (FK 위반 방지)
    // 상품에 seller_id가 없는 경우 (null) 주문 생성 시 seller_id도 null 허용
    const effectiveSellerId = request.seller_id || null;

    // Verify all products belong to the specified seller (skip if seller_id is empty/null)
    if (effectiveSellerId) {
      const wrongSeller = products.find(p => p.seller_id !== effectiveSellerId);
      if (wrongSeller) {
        return c.json({
          success: false,
          error: `상품 "${wrongSeller.name}"은 해당 판매자의 상품이 아닙니다`,
        }, 400);
      }
    }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): 옵션 서버 권위 조회 — option_id 있는 아이템의 price_adjustment/
    //   stock 을 서버가 직접 읽어 단가 재계산 + 옵션 소유권 검증. 클라가 보낸 가격은 신뢰 안 함.
    stage = 'option-lookup';
    const optionIds = request.items
      .map(i => (i.option_id != null ? Number(i.option_id) : null))
      .filter((v): v is number => Number.isFinite(v) && (v as number) > 0);
    const optionMap = new Map<number, { id: number; product_id: number; option_value: string; price_adjustment: number; stock: number }>();
    if (optionIds.length > 0) {
      try {
        const ph = optionIds.map(() => '?').join(',');
        const { results: optRows } = await c.env.DB.prepare(
          `SELECT id, product_id, option_value, COALESCE(price_adjustment,0) AS price_adjustment, COALESCE(stock,0) AS stock
             FROM product_options WHERE id IN (${ph})`,
        ).bind(...optionIds).all<{ id: number; product_id: number; option_value: string; price_adjustment: number; stock: number }>();
        for (const r of optRows ?? []) optionMap.set(Number(r.id), r);
      } catch { /* product_options 부재 env — 옵션 없이 진행(가격조정 0) */ }
    }

    // 🎟️ linkOnly 세션은 ?ref 경유일 때만 공구가 — 아래 referrerId 해석부와 같은 소스. 👤 2026-12-13 같은 소개자 id 로 그 사람 전용 특가도(낮추는 방향만, 자기 링크 제외).
    const gbRefRaw = String(body.referrer_id || body.ref || getCookie(c, 'affiliate_ref') || '');
    const gbPricing = await loadGbOrderPricing(c.env.DB, productIds.map(Number), Boolean(gbRefRaw), Date.now(), gbRefRaw && gbRefRaw !== String(userId) ? gbRefRaw : null);

    if (products.some(p => Number((p as { deal_only?: number | null }).deal_only) === 1)) { const kt = await import('../../features/group-buy/api/kt-balance-gate'); if (!(await kt.canSendKt(c.env, request.items.map(i => ({ productId: i.product_id, qty: i.quantity }))))) return c.json(kt.VOUCHER_PAUSED, 409); } // 🔋 KT 잔액 부족이면 주문도 안 만든다
    const orderItems = [];
    let subtotal = 0;

    for (const reqItem of request.items) {
      const product = products.find(p => p.id === reqItem.product_id);
      if (!product) {
        return c.json({ success: false, error: `상품을 찾을 수 없습니다: ${reqItem.product_id}` }, 400);
      }

      // Pre-flight 재고 체크 (낙관적 락 전 조기 실패 - UX 개선)
      // DB 스키마: stock (구) / stock_quantity (신) 양쪽 호환
      const currentStock = product.stock ?? product.stock_quantity ?? 0;
      if (currentStock < reqItem.quantity) {
        return c.json({
          success: false,
          error: `"${product.name}" 재고가 부족합니다 (남은 수량: ${currentStock})`,
        }, 400);
      }

      // 🎯 2026-07-04 (FCFS 당첨자 전용 결제 게이트 — fcfs-gate.ts): 추첨(체험단) 상품은
      //   당첨자만 주문 가능. 비-FCFS 상품은 메타 1조회 후 통과(fail-open — 소프트 접근제어).
      {
        const { checkFcfsPurchasable } = await import('../utils/fcfs-gate');
        const fcfsGate = await checkFcfsPurchasable(c.env.DB, Number(product.id), userId);
        if (!fcfsGate.ok) {
          return c.json({ success: false, error: `"${product.name}" — ${fcfsGate.error}`, code: fcfsGate.code }, 403);
        }
      }

      // 🛡️ 옵션 처리 — option_id 가 오면 소유권 검증 + **서버 권위 price_adjustment** + 옵션 재고 체크.
      //   그동안 클라(ProductDetailPage:262 · 장바구니)는 option_id 를 보냈고 상세 API 는
      //   price_adjustment 를 내려줬는데, 여기서는 `product.price * quantity` 로만 계산해
      //   **유료 옵션 추가금이 한 번도 청구되지 않았다**(옵션 재고도 안 봤다).
      const optId = reqItem.option_id != null ? Number(reqItem.option_id) : null;
      let priceAdjustment = 0;
      let optionValue: string | null = null;
      if (optId != null && Number.isFinite(optId) && optId > 0) {
        const opt = optionMap.get(optId);
        if (!opt || Number(opt.product_id) !== Number(product.id)) {
          return c.json({ success: false, error: `"${product.name}"의 옵션을 찾을 수 없습니다` }, 400);
        }
        if (Number(opt.stock) > 0 && Number(opt.stock) < reqItem.quantity) {
          return c.json({ success: false, error: `"${product.name} - ${opt.option_value}" 옵션 재고가 부족합니다 (남은 수량: ${opt.stock})` }, 400);
        }
        priceAdjustment = Math.trunc(Number(opt.price_adjustment) || 0);
        optionValue = opt.option_value;
      }

      // 단가 = (공구가 또는 상품가) + 옵션 조정(서버 권위). 음수 방지.
      const unitPrice = Math.max(0, gbPricing.basePrice(Number(product.id), Number(product.price) || 0) + priceAdjustment);
      const itemSubtotal = unitPrice * reqItem.quantity;
      subtotal += itemSubtotal;

      orderItems.push({
        product_id: product.id,
        seller_id: product.seller_id,
        product_name: product.name,
        product_thumbnail: product.thumbnail_url,
        product_sku: product.sku,
        unit_price: unitPrice,
        quantity: reqItem.quantity,
        subtotal: itemSubtotal,
        // options: option_value 를 저장해 주문/셀러 화면에서 어떤 옵션인지 표시.
        options: optionValue ? { ...(reqItem.options ?? {}), value: optionValue, option_id: String(optId) } : reqItem.options,
        // 옵션 재고 CAS 차감 대상(옵션 있고 재고 관리 중인 경우만 — stock=0 은 무제한 취급).
        option_id: (optId != null && optionMap.get(optId) && Number(optionMap.get(optId)!.stock) > 0) ? optId : null,
      });
    }

    // 🛡️ 2026-05-25 (migration 0279): 배송비 V2 — 지역별 추가비 적용.
    //   기존 V1 (base+threshold) 결과 + regional_shipping_fees 테이블 조회 → 제주/도서산간 가산.
    //   tracker.delivery 시스템과는 별개 — 결제 단계 비용 계산.
    const { calculateShippingFeeV2 } = await import('../../shared/utils/shipping')
    let regionRules: Array<{ region_code: string; postal_code_pattern: string; extra_fee: number }> = []
    try {
      const { results } = await c.env.DB.prepare(
        `SELECT region_code, postal_code_pattern, extra_fee FROM regional_shipping_fees WHERE is_active = 1`,
      ).all<any>()
      regionRules = results ?? []
    } catch { /* fallback to hardcoded — calculateShippingFeeV2 가 처리 */ }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): 비배송 주문(교환권 deal_only=1 / 이용권 voucher 카테고리 — 매장 사용)은
    //   배송비 0. 클라(CheckoutPage allVoucher)와 동일 SSOT 신호 — 이전엔 서버만 V2 로 부과해
    //   confirm 금액 불일치 400 (threshold=0 버그와 상쇄돼 숨어있던 짝 — 반드시 같은 커밋).
    // 📦 2026-08-11 — **픽업이 판정에 추가됐다**(그전까진 픽업 상품에 배송비 3,000원). 견적도 같은 헬퍼.
    let noShipping = false
    try { noShipping = await resolveNoShipping(c.env.DB, products as unknown as Parameters<typeof resolveNoShipping>[1]) }
    catch { noShipping = false }

    const feeCalc = noShipping
      ? { baseFee: 0, regionFee: 0, totalFee: 0, region: 'normal' as const, freeShippingApplied: false }
      : calculateShippingFeeV2({
          subtotal,
          baseFee: seller?.base_shipping_fee ?? 3000,
          freeShippingThreshold: seller?.free_shipping_threshold ?? null,
          postalCode: body.shipping_address?.postal_code ?? null,
          regionRules,
        })
    const shippingFee = feeCalc.totalFee
    const regionCode = feeCalc.region
    const extraShippingFee = feeCalc.regionFee

    // V1 호환 — 기존 호출 시그니처 확인용 (deprecated 안 함, 향후 검증 테스트가 V1 참조 가능)
    void calculateShippingFee

    // ── 동시성 안전 재고 차감 (Optimistic Lock) ─────────────────
    // D1 batch()는 원자적으로 실행됩니다.
    // 각 UPDATE에 `AND stock >= qty` 조건을 포함하여
    // 동시 주문으로 인한 초과 판매를 방지합니다.
    stage = 'reserve-stock';
    const stockResult = await orderRepo.reserveStock(
      orderItems.map(i => ({
        product_id: i.product_id,
        quantity: i.quantity,
        product_name: i.product_name,
      }))
    );

    if (!stockResult.success) {
      return c.json({
        success: false,
        error: `"${stockResult.insufficientProduct}" 재고가 부족합니다 (동시 주문으로 인해 품절 처리되었습니다)`,
        code: 'OUT_OF_STOCK',
      }, 409);
    }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): 옵션별 재고 CAS 차감 — 상품 재고 예약 성공 후.
    //   option_id 는 재고관리 중인 옵션(stock>0)만 세팅됨. 부족하면 상품 재고를 되돌리고 실패 반환
    //   (머니 룰 #1 — 사전 SELECT 만으론 동시요청 못 막음 → WHERE stock >= ? CAS + changes 검사).
    stage = 'reserve-option-stock';
    const optionReserveItems = orderItems.filter(i => i.option_id != null) as Array<typeof orderItems[number] & { option_id: number }>;
    if (optionReserveItems.length > 0) {
      const optStmts = optionReserveItems.map(i =>
        c.env.DB.prepare('UPDATE product_options SET stock = stock - ? WHERE id = ? AND stock >= ?')
          .bind(i.quantity, i.option_id, i.quantity)
      );
      const optResults = await c.env.DB.batch(optStmts).catch(() => null);
      const optFailedIdx = optResults ? optResults.findIndex(r => (r?.meta?.changes ?? 0) === 0) : 0;
      if (!optResults || optFailedIdx >= 0) {
        // 옵션 재고 부족 → 상품 재고 예약 원복(보상) 후 실패 반환.
        await orderRepo['qb'].batch(orderItems.map(item => ({
          sql: `UPDATE products SET stock = stock + ?, updated_at = datetime('now') WHERE id = ?`,
          params: [item.quantity, item.product_id],
        }))).catch(e => console.error('[ORDERS] option-fail stock restore failed:', e));
        // 이미 차감된 옵션 재고도 원복(부분 성공분).
        if (optResults) {
          const restored = optionReserveItems.slice(0, optFailedIdx);
          if (restored.length > 0) {
            await c.env.DB.batch(restored.map(i =>
              c.env.DB.prepare('UPDATE product_options SET stock = stock + ? WHERE id = ?').bind(i.quantity, i.option_id)
            )).catch(e => console.error('[ORDERS] option restore failed:', e));
          }
        }
        const failedName = optResults ? optionReserveItems[optFailedIdx]?.product_name : '옵션';
        return c.json({ success: false, error: `"${failedName}" 옵션 재고가 부족합니다 (동시 주문으로 품절되었습니다)`, code: 'OPTION_OUT_OF_STOCK' }, 409);
      }
    }

    // ── 💸 2026-06-17 서버 권위 할인 (validate-by-cap) ──────────────────────
    //   클라가 보낸 할인액을 '서버 권위 최대치(cap)' 이하로만 인정 + 실제 소비/차감.
    //   설계: 정직한 클라(쿠폰=실값·딜≤잔액)는 서버 total 이 클라 totalAmount 와 정확히 일치
    //         → confirm 통과. 악의적 클라는 각 항목이 권위 상한에 클램프 → 머니 구멍 차단.
    //   ① 쿠폰: 클라 coupon_discount 를 computeCouponDiscount(권위 상한) 이하로 인정 + coupon_uses
    //          UNIQUE 1회 소비(멀티셀러 동일쿠폰은 첫 그룹만). order_id 는 생성 후 링크.
    //   ② 딜: 클라 deal_used 를 잔액·잔여로 클램프. 실제 잔액 차감은 결제 성공(/confirm) claim 에서 멱등.
    //   ③ 공구할인 portion(=총할인−쿠폰−딜): 회귀 이전과 동일한 클라-신뢰(클램프) — 신규 구멍 X.
    //   total = 소계+배송 − (couponDiscount + dealUsed + groupBuyPortion).
    stage = 'compute-discount';
    const discountBase = subtotal + shippingFee;
    const clientDiscount = Math.max(0, Math.floor(Number((request as { discount_amount?: number | null }).discount_amount) || 0));
    const clientCoupon = Math.max(0, Math.floor(Number((request as { coupon_discount?: number | null }).coupon_discount) || 0));
    const reqDeal = Math.max(0, Math.floor(Number((request as { deal_used?: number | null }).deal_used) || 0));

    // ① 쿠폰 — 클라 coupon_discount 를 권위 cap 이하로 인정 + 1회 소비.
    const couponIdRaw = (request as { coupon_id?: number | string | null }).coupon_id;
    const couponIdNum = couponIdRaw != null ? Number(couponIdRaw) : NaN;
    let couponDiscount = 0;
    let couponConsumed = false;
    if (Number.isFinite(couponIdNum) && couponIdNum > 0 && clientCoupon > 0) {
      try {
        const coupon = await c.env.DB.prepare(
          'SELECT type, value, max_discount, min_order_amount, total_count, used_count, expires_at, starts_at, seller_id FROM coupons WHERE id = ? AND is_active = 1'
        ).bind(couponIdNum).first<{ type: string; value: number; max_discount: number | null; min_order_amount: number | null; total_count: number | null; used_count: number | null; expires_at: string | null; starts_at: string | null; seller_id: number | null }>();
        if (coupon) {
          const now = Date.now();
          const expired = coupon.expires_at ? new Date(coupon.expires_at).getTime() < now : false;
          const notStarted = coupon.starts_at ? new Date(coupon.starts_at).getTime() > now : false;
          const soldOut = (coupon.total_count ?? 0) > 0 && (coupon.used_count ?? 0) >= (coupon.total_count ?? 0);
          const belowMin = discountBase < Number(coupon.min_order_amount ?? 0);
          // 🔐 2026-11-18: 매장 쿠폰은 그 매장 상품에만(shared/coupon-scope) — 종전엔 번호만 맞으면 아무 매장 상품에 통했다.
          const inScope = couponAppliesToOrder(coupon, orderItems.map(i => i.seller_id), now);
          if (!expired && !notStarted && !soldOut && !belowMin && inScope) {
            // 권위 상한 — 클라가 이보다 더 주장해도 cap 으로 잘림(과다할인 차단).
            const cap = computeCouponDiscount(coupon, discountBase);
            const claimed = Math.min(clientCoupon, cap);
            if (claimed > 0) {
              // 🛡️ 2026-07-11 (pre-launch audit R6 — 한정수량 쿠폰 초과발급): 게이트를 원자
              //   UPDATE 로 '선행' + meta.changes 검사(머니룰 #1). 이전: coupon_uses INSERT 가
              //   먼저 + used_count 증가 결과 미검사 → 동시 사용자 N명이 soldOut 사전검사(stale
              //   SELECT)를 함께 통과하면 total_count 초과 발급. changes==0 = 소진 → 쿠폰 미적용
              //   (주문은 할인 없이 진행). NULL/0 total_count = 무제한(기존 soldOut 판정과 정합).
              //   할인 금액 계산(claimed/cap)은 무변경 — 발급 가능 여부 게이트만 원자화.
              try {
                const gate = await c.env.DB.prepare(
                  'UPDATE coupons SET used_count = COALESCE(used_count, 0) + 1 WHERE id = ? AND (total_count IS NULL OR total_count = 0 OR COALESCE(used_count, 0) < total_count)'
                ).bind(couponIdNum).run();
                if ((gate.meta?.changes ?? 0) > 0) {
                  // 원자 소비 — UNIQUE(coupon_id,user_id). order_id 는 생성 후 링크(아래 best-effort).
                  try {
                    const ins = await c.env.DB.prepare(
                      'INSERT INTO coupon_uses (coupon_id, user_id, order_id, discount_amount) VALUES (?, ?, NULL, ?)'
                    ).bind(couponIdNum, userId, claimed).run();
                    if ((ins.meta?.changes ?? 0) > 0) {
                      couponDiscount = claimed;
                      couponConsumed = true;
                    } else {
                      // 소비 미발생 → 게이트 증가분 보상 복원 (used_count 과대계상 방지, 원자 감소)
                      await c.env.DB.prepare(
                        'UPDATE coupons SET used_count = used_count - 1 WHERE id = ? AND used_count > 0'
                      ).bind(couponIdNum).run().catch(swallow('order'));
                    }
                  } catch {
                    // UNIQUE 위반 = 이미 사용 → 게이트 증가분 보상 복원 + couponDiscount 0 (할인 없음)
                    await c.env.DB.prepare(
                      'UPDATE coupons SET used_count = used_count - 1 WHERE id = ? AND used_count > 0'
                    ).bind(couponIdNum).run().catch(swallow('order'));
                  }
                }
              } catch { /* 게이트 실패 → couponDiscount 0 (할인 없음, 주문 차단 안 함) */ }
            }
          }
        }
      } catch { /* 쿠폰 조회 실패 → 할인 없이 진행 (주문 차단 안 함) */ }
    }

    // ② 딜 포인트 — 클라 deal_used 를 잔액·잔여로 클램프 (실제 잔액 차감은 /confirm 성공 시).
    let dealUsed = 0;
    if (reqDeal > 0) {
      try {
        const bal = await c.env.DB.prepare('SELECT balance FROM user_points WHERE user_id = ?')
          .bind(userId).first<{ balance: number }>();
        const balance = Math.max(0, Number(bal?.balance ?? 0));
        const remaining = Math.max(0, discountBase - couponDiscount);
        dealUsed = Math.min(reqDeal, balance, remaining);
      } catch { dealUsed = 0; }
    }

    // ③ 공구할인 portion = 총할인 − 클라쿠폰 − 클라딜 (클램프). 잔액/쿠폰 차감 후 남은 한도 내.
    //   🔒 2026-06-27 (결제 정확성 감사 — 그룹바이 할인 클라-신뢰 구멍): 클라 discount_amount 만 믿지
    //      않고 상품별 authoritative tier(maxTierDiscount)로 서버 cap 재계산 → 조작 과소청구 차단.
    //      cap = Σ 항목( quantity × (단가 − round(단가 × (1 − md/100))) ) — group-buy-public 의 current_price
    //      와 동일 공식이라 정직한 클라는 byte-일치(confirm 통과), 부풀린 클라만 cap 으로 잘림.
    //      tiers 없는 상품(즉시판매 단일가/일반상품)은 md=0 → cap=0(그룹바이 할인 미인정 — price 가 곧 최종가).
    const groupBuyCap = await computeGroupBuyCap(c.env.DB, orderItems, gbPricing.applied);
    const groupBuyPortion = Math.min(
      Math.max(0, clientDiscount - clientCoupon - reqDeal),
      groupBuyCap,
      Math.max(0, discountBase - couponDiscount - dealUsed),
    );

    const serverDiscount = Math.min(discountBase, couponDiscount + dealUsed + groupBuyPortion);

    // Create order (재고 차감 완료 후 주문 생성)
    // Note: repository 내부에서 seller_id 빈 문자열 → null 변환 처리
    stage = 'create-order';
    let order;
    try {
      order = await orderRepo.createOrder(userId, request, orderItems, subtotal, shippingFee, { discountAmount: serverDiscount });
      // 🛡️ 2026-05-25 (migration 0279): region_code + extra_shipping_fee 부착 (best-effort).
      //   createOrder 시그니처는 V1 호환 유지. 후속 UPDATE 로 신규 컬럼만 채움.
      if (order?.id && (regionCode !== 'normal' || extraShippingFee > 0)) {
        await c.env.DB.prepare(
          `UPDATE orders SET region_code = ?, extra_shipping_fee = ? WHERE id = ?`,
        ).bind(regionCode, extraShippingFee, order.id).run().catch(swallow('order'))
      }
      // 💸 딜 사용분 저장(/confirm 성공 시 이 값만큼 잔액 차감) + 쿠폰 사용행을 주문에 링크(환불 역전용).
      if (order?.id && dealUsed > 0) {
        await ensureOrdersDealUsed(c.env.DB);
        await c.env.DB.prepare('UPDATE orders SET deal_used = ? WHERE id = ?').bind(dealUsed, order.id).run().catch(swallow('order'))
      }
      if (order?.id && couponConsumed) {
        await c.env.DB.prepare('UPDATE coupon_uses SET order_id = ? WHERE coupon_id = ? AND user_id = ? AND order_id IS NULL')
          .bind(order.id, couponIdNum, userId).run().catch(swallow('order'))
      }
    } catch (createErr) {
      // 💸 쿠폰 소비 롤백 (주문 실패 → 쿠폰 미사용 복원). 딜은 아직 미차감(/confirm)이라 복원 불필요.
      if (couponConsumed) {
        await c.env.DB.prepare('DELETE FROM coupon_uses WHERE coupon_id = ? AND user_id = ? AND order_id IS NULL').bind(couponIdNum, userId).run().catch(swallow('order'))
        await c.env.DB.prepare('UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE id = ?').bind(couponIdNum).run().catch(swallow('order'))
      }
      // 주문 생성 실패 시 이미 차감한 재고를 복구 (보상 트랜잭션)
      console.error('[ORDERS] createOrder failed, restoring stock:', createErr);
      const restoreStmts = orderItems.map(item => ({
        sql: `UPDATE products
              SET stock      = stock + ?,
                  updated_at = datetime('now')
              WHERE id = ?`,
        params: [item.quantity, item.product_id],
      }));
      await orderRepo['qb'].batch(restoreStmts).catch(e =>
        console.error('[ORDERS] stock restore failed:', e)
      );
      throw createErr; // 상위 catch로 전달
    }

    if (import.meta.env.DEV) console.log('[ORDERS] Created:', {
      orderId: order.id,
      orderNumber: order.order_number,
      sellerId: order.seller_id,
      total: order.total_amount,
    });

    // Dashboard notification: notify admin about new order
    createDashboardNotification(
      c.env.DB, 'admin', null, 'new_order',
      '새 주문',
      `주문번호: ${order.order_number}`,
      '/admin/orders'
    ).catch(swallow('order:notify-admin-new'));

    // 셀러에게도 알림 (seller_id가 있는 경우)
    if (order.seller_id) {
      createDashboardNotification(c.env.DB, 'seller', String(order.seller_id), 'new_order', '새 주문', `주문번호: ${order.order_number}`, '/seller/orders').catch(swallow('order:notify-seller-new'));

      // 🛡️ 2026-04-28: 셀러 본인에게 카카오 알림톡 (새 주문 즉시 통지)
      try {
        const seller = await c.env.DB.prepare(
          'SELECT name, phone FROM sellers WHERE id = ?'
        ).bind(order.seller_id).first<{ name: string; phone: string | null }>();
        if (seller?.phone) {
          const { sendSystemAlimtalk } = await import('../../lib/system-alimtalk');
          sendSystemAlimtalk(c.env, seller.phone, 'new_order',
            `[유어딜] ${seller.name}님,\n새 주문이 들어왔어요.\n주문번호: ${order.order_number}\n대시보드에서 확인 후 빠르게 발송 처리해주세요.`
          ).catch(swallow('order:new-order-alimtalk'));
        }
      } catch { /* ignore */ }
    }

    // 재고 부족 체크
    for (const item of orderItems) {
      const product = products.find(p => p.id === item.product_id);
      if (product && ((product.stock ?? product.stock_quantity ?? 0) - item.quantity) <= 5) {
        createDashboardNotification(c.env.DB, 'seller', String(product.seller_id || ''), 'low_stock', '재고 부족', `${product.name}: ${(product.stock ?? product.stock_quantity ?? 0) - item.quantity}개 남음`, '/seller/inventory').catch(swallow('order:notify-low-stock'));
      }
    }

    // 📨 2026-10-12: 여기 있던 '셀러 자체 채널 주문확인 알림톡'(lib/alimtalk-auto — 알리고 전용, 셀러 계정 0곳)은
    //   알리고와 함께 걷어냈다. 손님 주문완료 알림은 결제 확정 시 유어딜 채널로 나간다(payment.routes /confirm).

    // 제휴 마케팅 수수료 추적 (ref 파라미터)
    // 🧭 2026-07-11 (감사 §R2 어트리뷰션 생존성): body 에 ref 가 없을 때만 `affiliate_ref` 쿠키를
    //   fallback 으로 읽음 — 클라 localStorage 가 유실돼도(인앱 브라우저 → 외부 브라우저 재방문 등)
    //   affiliate-track.ts 가 심은 SameSite=Lax 쿠키는 이미 서버로 전송되고 있었는데 안 읽고 있었음.
    //   검증은 클라(storeAffiliateRef :14)와 동일: 숫자 1~12자리 + 본인(user_id) 구매 skip.
    //   ⚠️ body 에 referrer_id/ref 가 있으면 기존과 byte-동일(순수 additive fallback SOURCE).
    //   커미션 계산/적립 로직(affiliate-credit.ts 등)은 무변경 — intent 저장 입력값만 보강.
    let referrerId = body.referrer_id || body.ref
    if (!referrerId) {
      try {
        const cookieRef = getCookie(c, 'affiliate_ref')
        if (cookieRef && /^\d{1,12}$/.test(cookieRef) && cookieRef !== String(userId)) {
          referrerId = cookieRef
        }
      } catch { /* 쿠키 파싱 실패 — fallback 없이 기존 동작 */ }
    }
    if (referrerId && referrerId !== String(userId)) {
      // 🏁 2026-06-12 (전 플로우 감사 🔴): 기존 내부 fetch('/api/affiliate/track') 는
      //   ① 인증 헤더 없음 → requireAuth 401 ② 주문이 아직 PENDING → 상태검사 차단 — 이중 사망으로
      //   물리상품 추천 적립이 0 이었음(dead call). 의도를 사이드 테이블에 저장하고, 결제 확정
      //   (/confirm)이 creditAffiliateFromIntent 로 소비 — 검증/멱등은 /track 과 동일 SSOT 헬퍼.
      c.executionCtx?.waitUntil?.((async () => {
        const { saveReferrerIntent } = await import('../utils/affiliate-credit')
        await saveReferrerIntent(c.env.DB, {
          orderId: typeof order.id === 'number' ? order.id : parseInt(String(order.id), 10),
          referrerId: String(referrerId),
          productId: request.items?.[0]?.product_id != null ? Number(request.items[0].product_id) : null,
          productName: (request.items?.[0] as { product_name?: string })?.product_name ?? null,
          buyerIp: c.req.header('CF-Connecting-IP') || null,
        })
      })().catch(swallow('order:affiliate-intent')))

      // 추천 트리 등록 (안전망: 카카오 콜백에서 등록 안 된 경우 대비)
      try {
        const { registerInReferralTree } = await import('../../features/referral/api/referral-tree.routes');
        await registerInReferralTree(c.env.DB, String(userId), 'user', referrerId);
      } catch { /* non-critical */ }
    }

    return c.json({ success: true, data: order }, 201);

  } catch (err) {
    // 🛡️ 2026-05-23: stage 포함 — _debug 가 어느 단계에서 깨졌는지 즉시 표시.
    //   prod 에선 generic 메시지만. console.error 는 항상 full stack + stage 로깅.
    return safeError(c, err, '주문 생성에 실패했습니다. 잠시 후 다시 시도해주세요.', `[orders:create:${stage}]`);
  }
});

// GET /api/orders
ordersRouter.get('/', async (c) => {
  try {
    const firebaseUid = String(c.get('user').id);
    const userId = await getUserDbId(c.env.DB, firebaseUid);
    const { page = '1', limit = '20' } = c.req.query();
    const orderRepo = new OrderRepository(c.env.DB);

    // 🛡️ 2026-05-22: NaN 방어 — parseInt 실패 시 default 사용, 음수 방어.
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(parseInt(limit, 10) || 20, 100));

    const { orders, total } = await orderRepo.findByUserId(userId, pageNum, limitNum);
    // 🏪 2026-08-12: "어느 가게에서 산 것인가" — 주문 내역엔 세션 흔적이 없어 **서버가** 찍는다(fail-soft).
    await (await import('../utils/mall-consumer')).stampOrdersMall(c.env.DB, orders as unknown as Array<Record<string, unknown>>);

    return c.json({
      success: true,
      data: {
        items: orders,
        total,
        page: parseInt(page, 10),
        limit: Math.min(parseInt(limit, 10), 100),
        has_next: parseInt(page, 10) * Math.min(parseInt(limit, 10), 100) < total,
      },
    });
  } catch (err) {
    // 🛡️ 2026-05-16: 영구 안전 — SQL 실패해도 빈 데이터 200 반환 (사용자 UX 우선)
    //   실제 에러는 Sentry / Discord 로 운영자에게만 보고
    const msg = (err as Error).message || 'unknown';
    console.error('[ORDERS] List error (silent fallback):', msg);
    return c.json({
      success: true,
      data: { items: [], total: 0, page: 1, limit: 20, has_next: false },
      _internal_error: msg.slice(0, 200),
    });
  }
});

// POST /api/orders/:id/hide — 구매 내역 삭제(숨김). 실제 DELETE 금지, 사용자 뷰에서만 숨김.
ordersRouter.post('/:id/hide', async (c) => {
  try {
    const firebaseUid = String(c.get('user').id);
    const userId = await getUserDbId(c.env.DB, firebaseUid);
    const orderId = c.req.param('id')!;
    if (!isValidOrderId(orderId)) {
      return c.json({ success: false, error: 'Invalid order ID' }, 400);
    }
    const orderRepo = new OrderRepository(c.env.DB);
    const order = await orderRepo.findById(orderId);
    if (!order) {
      return c.json({ success: false, error: 'Order not found' }, 404);
    }
    // IDOR: 본인 주문만 숨김
    if (String(order.user_id) !== String(userId)) {
      return c.json({ success: false, error: 'Forbidden' }, 403);
    }
    // 진행 중 주문은 숨김 불가 (배송/결제 추적 손실 방지) — 종료 상태만 허용
    const terminal = ['DELIVERED', 'DONE', 'CANCELLED', 'REFUNDED'];
    if (!terminal.includes(String(order.status).toUpperCase())) {
      return c.json({ success: false, error: '진행 중인 주문은 삭제할 수 없습니다' }, 400);
    }
    await hideOrder(c.env.DB, orderId, userId);
    return c.json({ success: true });
  } catch (err) {
    return safeError(c, err, '주문 삭제 중 오류가 발생했습니다', '[orders.hide]');
  }
});

// GET /api/orders/:id
ordersRouter.get('/:id', async (c) => {
  try {
    const firebaseUid = String(c.get('user').id);
    const userId = await getUserDbId(c.env.DB, firebaseUid);
    const orderId = c.req.param('id')!;
    if (!isValidOrderId(orderId)) {
      return c.json({ success: false, error: 'Invalid order ID' }, 400);
    }
    const orderRepo = new OrderRepository(c.env.DB);

    const order = await orderRepo.findById(orderId);

    if (!order) {
      return c.json({ success: false, error: 'Order not found' }, 404);
    }

    // Security: only owner can view
    if (order.user_id !== userId && c.get('user').type !== 'admin') {
      return c.json({ success: false, error: 'Forbidden' }, 403);
    }

    return c.json({ success: true, data: order });
  } catch (err) {
    console.error('[ORDERS] Detail error:', err);
    return c.json({ success: false, error: 'Failed to fetch order' }, 500);
  }
});

// POST /api/orders/refund  ← useOrder.ts에서 호출
// 환불 요청: Toss Cancel API 호출 후 DB 상태 CANCELLED + 재고 복구
ordersRouter.post('/refund', rateLimit({ action: 'order_refund', max: 5, windowSec: 3600 }), async (c) => {
  try {
    const firebaseUid = String(c.get('user').id);
    const userId = await getUserDbId(c.env.DB, firebaseUid);
    const body = await c.req.json<{
      order_id: string;
      reason: string;
      refund_amount?: number;
    }>();

    if (!body.order_id || !body.reason) {
      return c.json({ success: false, error: 'order_id, reason 필드가 필요합니다' }, 400);
    }
    if (!isValidOrderId(body.order_id)) {
      return c.json({ success: false, error: 'Invalid order ID' }, 400);
    }
    if (typeof body.reason !== 'string' || body.reason.length > 500) {
      return c.json({ success: false, error: 'reason은 500자 이하 문자열이어야 합니다' }, 400);
    }

    const orderRepo = new OrderRepository(c.env.DB);
    const order = await orderRepo.findById(body.order_id);

    if (!order) {
      return c.json({ success: false, error: '주문을 찾을 수 없습니다' }, 404);
    }

    if (order.user_id !== userId) {
      return c.json({ success: false, error: 'Forbidden' }, 403);
    }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): DELIVERED 제거 — 배송완료 상품은 반품 절차(승인→회수→검수)를
    //   거쳐야 환불(상품 회수 없이 셀프 전액환불 방지). 결제완료/미배송 주문만 즉시 환불 허용.
    const refundableStatuses = ['PAID', 'DONE'];
    if (!refundableStatuses.includes(order.status)) {
      return c.json({
        success: false,
        error: `현재 상태(${order.status})에서는 환불 요청할 수 없습니다`,
      }, 400);
    }

    // 🛡️ 2026-04-22: payment_status 추가 검증 — 결제 미완료 주문 환불 차단
    // status 가 PAID 여도 payment_status 가 pending/failed 이면 Toss 호출 시 404/inconsistent → DB 오염.
    const payStatus = (order as any).payment_status;
    if (payStatus && payStatus !== 'approved') {
      return c.json({
        success: false,
        error: `결제가 완료되지 않은 주문입니다 (payment_status: ${payStatus})`,
      }, 400);
    }

    if (await orderHasLiveStay(c.env.DB, order.id)) return c.json({ success: false, error: STAY_REFUND_ELSEWHERE, code: 'STAY_CANCEL' }, 409); // 🔐 2026-11-18 숙소는 취소 규정이 있는 숙소 취소로만
    { const vb = await voucherOrderSelfCancelBlock(c.env.DB, Number(order.id), { cancelAmount: body.refund_amount }); if (vb) return c.json({ success: false, error: vb.error, code: vb.code }, 400) } if (c.get('user').type !== 'admin' && (await orderHasGiftedVoucher(c.env.DB, String(order.id)) || await orderHasPendingGift(c.env.DB, String(order.id)))) return c.json({ success: false, error: GIFTED_REFUND_BLOCKED, code: 'GIFTED' }, 400); if (c.get('user').type !== 'admin' && body.refund_amount != null && Math.round(Number(body.refund_amount)) !== Number(order.total_amount)) return c.json({ success: false, error: PARTIAL_SELF_REFUND_BLOCKED, code: 'PARTIAL_NOT_ALLOWED' }, 400); // 🎁💸 2026-11-25: 선물한 이용권 검사(취소 경로와 같게) · 손님이 금액을 정하는 부분 환불 금지(주문은 PAID 로 남고 정산은 전액이었다) // 🎟️ 이용권은 장 단위 규칙
    // Toss 결제 취소 API 호출 (실제 환불)
    const payInfo = await orderRepo.getPaymentInfo(body.order_id);
    const paymentKey = payInfo?.toss_payment_key;

    if (!paymentKey) {
      return c.json({
        success: false,
        error: '결제 키를 찾을 수 없습니다. 고객센터에 문의해 주세요.',
        code: 'PAYMENT_KEY_MISSING',
      }, 422);
    }

    const tossSecretKey = c.env.TOSS_SECRET_KEY;
    if (!tossSecretKey) {
      return c.json({ success: false, error: 'Payment service unavailable' }, 503);
    }

    // 🛡️ 2026-04-22: Toss 호출 전 CAS 로 refunded_amount 예약 — 동시 환불 race 차단
    // 이전: Toss 먼저 호출 → DB 업데이트. 동시 2건 요청 시 양쪽 다 Toss 성공 후 합이 total 초과 가능.
    // 수정: CAS 로 DB 에 먼저 기록 (total_amount 초과 불가). Toss 실패 시 롤백.
    const refundAmount = body.refund_amount && body.refund_amount > 0 ? Math.round(body.refund_amount) : order.total_amount;
    if (refundAmount <= 0 || refundAmount > order.total_amount) {
      return c.json({ success: false, error: '환불 금액이 유효하지 않습니다' }, 400);
    }

    // CAS: refunded_amount + refund_amount <= total_amount 일 때만 업데이트
    const reserveResult = await c.env.DB.prepare(
      "UPDATE orders SET refunded_amount = COALESCE(refunded_amount, 0) + ? WHERE id = ? AND COALESCE(refunded_amount, 0) + ? <= total_amount"
    ).bind(refundAmount, body.order_id, refundAmount).run().catch(() => null);

    if (!reserveResult || (reserveResult.meta?.changes ?? 0) === 0) {
      return c.json({ success: false, error: '환불 가능 금액을 초과하거나 이미 처리 중입니다' }, 409);
    }

    // 🔒 2026-06-27 (결제 정확성 감사 Low): Toss 취소 금액은 CAS 로 예약한 정수 refundAmount 와 동일해야
    //   함(이전엔 미반올림 body.refund_amount 전달 → 비정수 입력 시 장부 1001 ↔ Toss 1000.6 불일치).
    //   부분환불=정수 refundAmount, 전액환불(body 미지정)=undefined(Toss 전액취소) 유지.
    const tossCancelAmount = (body.refund_amount && body.refund_amount > 0) ? refundAmount : undefined;
    const tossResult = await tossCancelPayment(
      paymentKey,
      tossSecretKey,
      `[환불요청] ${body.reason}`,
      tossCancelAmount,
    );

    if (!tossResult.success) {
      // 🛡️ Toss 실패 시 예약한 refunded_amount 롤백 (CAS — 동시 2건 실패 시 이중 차감 방지)
      await c.env.DB.prepare(
        "UPDATE orders SET refunded_amount = MAX(0, refunded_amount - ?) WHERE id = ? AND refunded_amount >= ?"
      ).bind(refundAmount, body.order_id, refundAmount).run().catch(swallow('order:refund-rollback-CRITICAL'));

      const tossErrorMessages: Record<string, string> = {
        ALREADY_CANCELED_PAYMENT: '이미 취소된 결제입니다',
        EXCEED_CANCEL_AMOUNT: '환불 금액이 결제 금액을 초과합니다',
        NOT_CANCELABLE_PAYMENT: '취소할 수 없는 결제입니다',
      };
      return c.json({
        success: false,
        error: tossErrorMessages[tossResult.code] ?? `환불 처리 실패: ${tossResult.message}`,
        code: tossResult.code,
      }, 422);
    }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): 전액 환불일 때만 상태 CANCELLED 플립 + 재고 복원.
    //   이전엔 부분환불도 무조건 CANCELLED + 전 재고 복원 → 잔여분 취소 불능 + 유령 재고.
    //   (refunded_amount 는 위 CAS 로 이미 누적 기록됨.)
    const isFullRefundNow = (Number((order as any).refunded_amount ?? 0) + refundAmount) >= Number(order.total_amount ?? 0);
    if (isFullRefundNow) {
      await orderRepo.updateStatusById(body.order_id, 'REFUNDED', {
        cancel_reason: `[환불요청] ${body.reason}`,
        cancelled_at: new Date().toISOString(),
        payment_status: 'refunded', // 💸 안 되돌리면 환불된 주문이 계속 매출로 집계된다(머니 룰 #2)
      });
      await orderRepo.restoreStock(body.order_id);
    }

    // ✅ 환불 시 추천 커미션도 회수 (webhook path 동등화)
    // 🛡️ 2026-04-22: CAS 로 이중 회수 방어 — 이미 withdrawn 인 커미션은 포인트 재차감 안 됨.
    // 🛡️ 2026-07-02 (쇼핑 전수조사): 전액 환불일 때만 커미션 전량 회수(부분환불은 매출 일부만 취소).
    try {
      if (!isFullRefundNow) throw { __skipCommission: true };
      // 💸 2026-08-01: CAS+잔액+원장이 한 세트라 `utils/referral-commission-revoke` 로 추출.
      const revokeTs = new Date().toISOString();
      await revokeReferralCommissionsForOrder(c.env.DB, body.order_id, swallow('order:commission-revoke-points'));
      // ⏳ 2026-06-15 (T+7 hold): 미성숙(pending=보류, 잔액 미적립) 추천 커미션은 잔액 회수 없이 상태만 닫음 —
      //   취소 주문이 '대기' 잔여로 남지 않게(성숙 cron 의 주문-status 가드와 이중 안전망, balance 변경 없음).
      await c.env.DB.prepare(
        "UPDATE referral_commissions SET status = 'withdrawn', withdrawn_at = ? WHERE order_id = ? AND status = 'pending'"
      ).bind(revokeTs, body.order_id).run().catch(swallow('order:commission-pending-close'));
    } catch (e) {
      console.warn('[ORDERS] Commission reversal (refund) skipped:', e);
    }

    // 🛡️ 2026-06-26 (소비자 감사 P1): 딜 환급 — 전액 딜결제(deal_points) 또는 혼합결제(deal_used)의 딜분.
    //   (전액 딜결제 주문은 toss_payment_key 가 없어 위 422 에서 막히므로 실질적으로 여기 도달하는 건
    //    혼합결제이나, 양쪽 모두 안전하게 처리.) reserve-CAS(refunded_amount) 가 단일실행 보장.
    try {
      const payMethod = (order as any).payment_method;
      const dealUsedTotal = Math.max(0, Math.round(Number((order as any).deal_used ?? 0)));
      const totalAmt = Number(order.total_amount ?? 0);
      let dealRefund = 0;
      if (payMethod === 'deal_points') {
        dealRefund = Math.max(0, Math.round(refundAmount)); // 전액 딜결제 — 환불액이 곧 딜
      } else if (dealUsedTotal > 0 && totalAmt > 0) {
        dealRefund = Math.min(dealUsedTotal, Math.round(dealUsedTotal * (refundAmount / totalAmt))); // 혼합 — 현금 환불비율만큼 딜 비례
      }
      if (dealRefund > 0) {
        // 💸 2026-07-05 버킷: 원거래 무상 차감분 우선 무상 복원 (refundDealPoints SSOT — 원장 order_id 역산).
        const { refundDealPoints } = await import('../utils/point-buckets');
        await refundDealPoints(c.env.DB, {
          userId: String(order.user_id),
          amount: dealRefund,
          ref: [(order as any).order_number || null, String(order.id ?? body.order_id)],
          type: 'refund',
          description: `[환불] 주문 환불 딜분 (order:${(order as any).order_number || body.order_id})`,
        });
      }
    } catch (e) {
      console.error('[ORDERS] Points refund error:', e);
    }

    // 🛡️ 2026-06-26 (소비자 감사 다): 전액 환불 시 부가 적립·쿠폰·이용권 역전 — refundOrderFully 와
    //   대칭 공유(쿠폰 un-use, affiliate/공급자/영입자/에이전시 커미션, referral_bonus, 이용권 clawback,
    //   디지털 revoke). 인라인 referral_commissions 회수는 위에서 이미 처리. 부분 환불은 전체역전이 틀리므로 제외.
    //   (/:id/cancel 전액취소는 refundOrderFully 경유라 자동 처리 — /refund 만 인라인이라 여기서 배선.)
    if ((Number((order as any).refunded_amount ?? 0) + refundAmount) >= Number(order.total_amount ?? 0)) {
      try {
        await reverseOrderAncillaryOnRefund(c.env.DB, Number((order as any).id ?? body.order_id), String((order as any).order_number || body.order_id), `[환불요청] ${body.reason}`);
      } catch (e) { console.error('[ORDERS] Ancillary reversal (refund) error:', e); }
    }

    // 유저에게 인앱 알림 (환불/주문 취소)
    try {
      const { notifyUser } = await import('../../lib/notifications');
      await notifyUser(c.env.DB, String(order.user_id), 'order_status', '\u274C 주문이 취소되었습니다.', `주문번호: ${(order as any).order_number || body.order_id}`, '/my-orders');
    } catch {} // fire and forget

    const latestCancel = tossResult.data.cancels[tossResult.data.cancels.length - 1];

    return c.json({
      success: true,
      message: '환불이 처리되었습니다. 3~5 영업일 내 반환됩니다.',
      data: {
        order_id: body.order_id,
        cancel_amount: latestCancel?.cancelAmount ?? order.total_amount,
        cancelled_at: latestCancel?.canceledAt ?? new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('[ORDERS] Refund error:', err);
    return c.json({ success: false, error: '환불 요청 처리에 실패했습니다' }, 500);
  }
});

// POST /api/orders/:id/cancel
ordersRouter.post('/:id/cancel', rateLimit({ action: 'order_cancel', max: 10, windowSec: 3600 }), async (c) => {
  try {
    const firebaseUid = String(c.get('user').id);
    const userId = await getUserDbId(c.env.DB, firebaseUid);
    const orderId = c.req.param('id')!;
    if (!isValidOrderId(orderId)) {
      return c.json({ success: false, error: 'Invalid order ID' }, 400);
    }
    const body = await c.req.json<{ reason?: string; cancel_amount?: number; cancel_qty?: number }>();
    const reason = body.reason ?? '고객 요청';
    if (typeof reason !== 'string' || reason.length > 500) {
      return c.json({ success: false, error: 'reason은 500자 이하 문자열이어야 합니다' }, 400);
    }
    const cancelAmount = body.cancel_amount;

    const orderRepo = new OrderRepository(c.env.DB);

    const order = await orderRepo.findById(orderId);
    if (!order) {
      return c.json({ success: false, error: 'Order not found' }, 404);
    }

    // ── 2. 권한 확인 ──────────────────────────────────────────
    if (order.user_id !== userId && c.get('user').type !== 'admin') {
      return c.json({ success: false, error: 'Forbidden' }, 403);
    }

    // ── 3. 취소 가능 상태 검증 ────────────────────────────────
    const cancellableStatuses = ['PENDING', 'AWAITING_PAYMENT', 'PAID', 'DONE'];
    if (!cancellableStatuses.includes(order.status)) {
      return c.json({
        success: false,
        error: `현재 상태(${order.status})에서는 취소할 수 없습니다`,
      }, 400);
    }

    // ── 3-1. v26 CRITICAL: 부분 취소 금액 서버 검증 ────────────
    // 클라이언트 값 신뢰 금지 — Toss API 호출 전 반드시 범위 클램프
    if (cancelAmount !== undefined) {
      if (!Number.isFinite(cancelAmount) || !Number.isInteger(cancelAmount) || cancelAmount <= 0) {
        return c.json({ success: false, error: '유효한 취소 금액을 입력해주세요 (1원 이상 정수)' }, 400);
      }
      const alreadyRefunded = Number(order.refunded_amount ?? 0);
      const remaining = Number(order.total_amount ?? 0) - alreadyRefunded;
      if (cancelAmount > remaining) {
        return c.json({
          success: false,
          error: `취소 가능 금액을 초과합니다 (최대 ${Number(remaining ?? 0).toLocaleString('ko-KR')}원)`,
        }, 400);
      }
    }

    // ── 4. 결제 취소 (Toss Payments) ─────────────────────────
    // PAID / DONE 상태: 실제 결제가 이루어졌으므로 Toss Cancel API 호출
    const paymentMadeStatuses = ['PAID', 'DONE'];
    if (paymentMadeStatuses.includes(order.status)) {
      // 🎁 2026-10-11 대표 결정 "받은 뒤엔 환불 막기": 선물로 넘긴 이용권이 든 주문은 셀프로 못 무른다(어드민은 통과).
      if (c.get('user').type !== 'admin' && await orderHasGiftedVoucher(c.env.DB, orderId)) return c.json({ success: false, error: GIFTED_REFUND_BLOCKED, code: 'GIFTED' }, 400); if (c.get('user').type !== 'admin' && await orderHasPendingGift(c.env.DB, orderId)) return c.json({ success: false, error: GIFT_PENDING_REFUND_BLOCKED, code: 'GIFT_PENDING' }, 409); // 🎁 2026-10-12 선물 중이면 먼저 회수
      // 🎟️ 2026-09-28 이용권은 **장 단위**로만 무른다 — 판정·계산·실행은 voucher-partial-refund.ts · 2026-11-18 셀프는 미사용·7일 규칙(voucherOrderSelfCancelBlock)
      if (c.get('user').type !== 'admin') { const vb = await voucherOrderSelfCancelBlock(c.env.DB, Number(orderId), { cancelAmount, cancelQty: body.cancel_qty }); if (vb) return c.json({ success: false, error: vb.error, code: vb.code }, 400) }
      const vPartial = await tryVoucherPartialRefund(c, order, body.cancel_qty, reason)
      if (vPartial) return vPartial
      // 💸 2026-06-26 셀프취소 머니버그 근본수정 — 전액취소는 refundOrderFully SSOT 경유.
      //   기존 인라인 경로 버그(머니룰 #2 대칭·CAS 멱등): ① 딜 전액결제(toss_key 없음) 422 차단 + 딜환급 dead
      //   ② 혼합결제(카드+딜) deal_used 미복원 ③ 쿠폰·referral_bonus·affiliate/공급/에이전시/영입자 미역전.
      //   refundOrderFully: 카드 Toss취소(또는 딜 환급) + 딜 사용분 복원 + 쿠폰복원 + 전 적립 역전 + CAS 멱등.
      const remaining = Number(order.total_amount ?? 0) - Number(order.refunded_amount ?? 0);
      const isFullCancel = cancelAmount === undefined || cancelAmount >= remaining; if (!isFullCancel && c.get('user').type !== 'admin') return c.json({ success: false, error: PARTIAL_SELF_REFUND_BLOCKED, code: 'PARTIAL_NOT_ALLOWED' }, 400); // 💸 2026-11-25 손님은 전액 취소만(일부는 반품 절차)
      if (isFullCancel) {
        const { refundOrderFully } = await import('../utils/order-refund');
        const r = await refundOrderFully(c.env.DB, c.env, orderId, { reason });
        if (!r.ok) {
          return c.json({ success: false, error: r.error || '환불 처리에 실패했습니다', code: r.code }, r.status as 400 | 402 | 404 | 422);
        }
        createDashboardNotification(c.env.DB, 'admin', null, 'order_cancelled', '주문 취소', `주문번호: ${order.order_number}`, '/admin/orders').catch(swallow('order:notify-admin-cancel-full'));
        if (order.seller_id) {
          createDashboardNotification(c.env.DB, 'seller', String(order.seller_id), 'order_cancelled', '주문 취소', `주문번호: ${order.order_number}`, '/seller/orders').catch(swallow('order:notify-seller-cancel-full'));
        }
        try {
          const { notifyUser } = await import('../../lib/notifications');
          await notifyUser(c.env.DB, String(order.user_id), 'order_status', '❌ 주문이 취소되었습니다.', `주문번호: ${order.order_number}`, '/my-orders');
        } catch {} // fire and forget
        return c.json({
          success: true,
          message: '주문 및 결제가 취소되었습니다',
          data: { order_id: orderId, cancel_amount: remaining > 0 ? remaining : Number(order.total_amount ?? 0), cancelled_at: new Date().toISOString() },
        });
      }

      // ── 부분취소(cancel_amount < 잔여) ──
      // 부분취소 + 딜 전액결제: refundOrderFully 는 전액전용이라 부분 딜 환급만 인라인 처리.
      //   refunded_amount CAS 로 이중환급 0. 부분이라 상태(CANCELLED)·커미션은 유지(미회수).
      if (((order as any).payment_method) === 'deal_points') {
        const refundPoints = Math.max(0, Math.round(cancelAmount ?? 0));
        if (refundPoints <= 0) return c.json({ success: false, error: '취소 가능 금액이 없습니다' }, 400);
        const reserve = await c.env.DB.prepare(
          "UPDATE orders SET refunded_amount = COALESCE(refunded_amount,0) + ? WHERE id = ? AND COALESCE(refunded_amount,0) + ? <= total_amount"
        ).bind(refundPoints, orderId, refundPoints).run().catch(() => null);
        if (!reserve || (reserve.meta?.changes ?? 0) === 0) {
          return c.json({ success: false, error: '취소 가능 금액을 초과하거나 이미 처리 중입니다' }, 409);
        }
        try {
          // 💸 2026-07-05 버킷: 원거래 무상 차감분 우선 무상 복원 (refundDealPoints SSOT).
          const { refundDealPoints } = await import('../utils/point-buckets');
          await refundDealPoints(c.env.DB, {
            userId: String(order.user_id),
            amount: refundPoints,
            ref: [order.order_number, String(orderId)],
            type: 'refund',
            description: `[환불] 주문 부분취소 (order:${order.order_number})`,
          });
        } catch (e) { console.error('[ORDERS] deal partial refund error:', e); }
        createDashboardNotification(c.env.DB, 'admin', null, 'order_cancelled', '부분 취소', `주문번호: ${order.order_number}`, '/admin/orders').catch(swallow('order:notify-admin-deal-partial'));
        return c.json({ success: true, message: '부분 취소되어 딜이 환급되었습니다', data: { order_id: orderId, cancel_amount: refundPoints, cancelled_at: new Date().toISOString() } });
      }

      // 부분취소 + 카드: 기존 Toss 부분취소 경로.
      // toss_payment_key가 있어야 취소 가능
      const payInfo = await orderRepo.getPaymentInfo(orderId);
      const paymentKey = payInfo?.toss_payment_key;

      if (!paymentKey) {
        // payment key 없으면 이상 상태 — 취소 불가 처리
        return c.json({
          success: false,
          error: '결제 키를 찾을 수 없습니다. 고객센터에 문의해 주세요.',
          code: 'PAYMENT_KEY_MISSING',
        }, 422);
      }

      const tossSecretKey = c.env.TOSS_SECRET_KEY;
      if (!tossSecretKey) {
        console.error('[ORDERS] TOSS_SECRET_KEY not configured');
        return c.json({ success: false, error: 'Payment service unavailable' }, 503);
      }

      const tossResult = await tossCancelPayment(
        paymentKey,
        tossSecretKey,
        reason,
        cancelAmount,
      );

      if (!tossResult.success) {
        // Toss에서 취소 거부 → DB 상태는 변경하지 않고 오류 반환
        console.error('[ORDERS] Toss cancel failed:', tossResult.code, tossResult.message);

        // Toss 에러 코드에 따른 한국어 메시지 매핑
        const tossErrorMessages: Record<string, string> = {
          CANCEL_FAILED: '결제 취소 처리 중 오류가 발생했습니다',
          ALREADY_CANCELED_PAYMENT: '이미 취소된 결제입니다',
          EXCEED_CANCEL_AMOUNT: '취소 금액이 결제 금액을 초과합니다',
          INVALID_CANCEL_AMOUNT: '취소 금액이 유효하지 않습니다',
          NOT_CANCELABLE_PAYMENT: '취소할 수 없는 결제입니다',
          NOT_CANCELABLE_AMOUNT: '취소 불가능한 금액입니다',
          FORBIDDEN_CONSECUTIVE_REQUEST: '잠시 후 다시 시도해 주세요',
        };

        const userMessage = tossErrorMessages[tossResult.code]
          ?? `결제 취소 실패: ${tossResult.message}`;

        return c.json({
          success: false,
          error: userMessage,
          code: tossResult.code,
        }, 422);
      }

      // 🛡️ 2026-07-02 (쇼핑 전수조사): 이 블록은 '부분취소' 전용(전액은 위 refundOrderFully 로 분기).
      //   이전엔 부분취소인데도 주문 전체를 CANCELLED 로 플립(잔여 미환불분 취소 영구 불능) + 전 재고
      //   복원(유령 재고) + 커미션 전액 회수 + refunded_amount 미기록 이었음. 수정: Toss 부분취소분만
      //   refunded_amount CAS 누적 + status 유지(잔여분 추가취소 가능). 재고/커미션 전량 회수 제거
      //   (부분취소는 금액 기반이라 어느 품목인지 불명 — 전량 복원은 오류).
      {
        const partialCancelAmt = Math.max(0, Math.round(cancelAmount ?? 0));
        const casRes = await c.env.DB.prepare(
          "UPDATE orders SET refunded_amount = COALESCE(refunded_amount,0) + ?, updated_at = datetime('now') WHERE id = ? AND COALESCE(refunded_amount,0) + ? <= total_amount"
        ).bind(partialCancelAmt, orderId, partialCancelAmt).run().catch(() => null);
        if (!casRes || (casRes.meta?.changes ?? 0) === 0) {
          console.error('[ORDERS] partial cancel refunded_amount CAS failed after Toss success', { orderId, partialCancelAmt });
        }
      }

      // 🛡️ 혼합결제(Toss 카드 + 딜)의 '딜 사용분' 비례 환급 — 부분취소 비율만큼.
      //   deal_used 를 환급분만큼 감액해 이후 전액취소 시 이중환급 방지.
      try {
        const dealUsedTotal = Math.max(0, Math.round(Number((order as any).deal_used ?? 0)));
        const totalAmt = Number(order.total_amount ?? 0);
        const partialCancelAmt = Math.max(0, Math.round(cancelAmount ?? 0));
        if (dealUsedTotal > 0 && totalAmt > 0 && partialCancelAmt > 0) {
          const dealRefund = Math.min(dealUsedTotal, Math.round(dealUsedTotal * (partialCancelAmt / totalAmt)));
          if (dealRefund > 0) {
            // 💸 2026-07-05 버킷: 혼합결제 딜 차감(원장 order_id=orders.id)의 무상분 무상 복원 (refundDealPoints SSOT).
            const { refundDealPoints } = await import('../utils/point-buckets');
            await refundDealPoints(c.env.DB, {
              userId: String(order.user_id),
              amount: dealRefund,
              ref: [String(orderId), order.order_number],
              type: 'refund',
              description: `[환불] 혼합결제 딜분 환급 (order:${order.order_number})`,
            });
          }
        }
      } catch (e) {
        console.error('[ORDERS] Mixed-pay deal partial refund error:', e);
      }

      // 부분취소 알림 (주문 status 는 유지 — '부분 취소'). 3종 한 곳: order-cancel-notify.ts
      await notifyOrderCancelled(c.env.DB, order, '부분 취소');

      const latestCancel = tossResult.data.cancels[tossResult.data.cancels.length - 1];

      if (import.meta.env.DEV) console.info('[ORDERS] Partial cancel success (paid):', {
        orderId,
        paymentKey,
        cancelAmount: latestCancel?.cancelAmount,
        tossStatus: tossResult.data.status,
      });

      return c.json({
        success: true,
        message: '부분 취소되었습니다',
        data: {
          order_id: orderId,
          cancel_amount: latestCancel?.cancelAmount ?? Math.max(0, Math.round(cancelAmount ?? 0)),
          cancelled_at: latestCancel?.canceledAt ?? new Date().toISOString(),
          toss_status: tossResult.data.status,
        },
      });
    }

    // ── 5. 미결제 주문 취소 (PENDING / AWAITING_PAYMENT) ─────
    // 결제가 일어나지 않았으므로 Toss API 불필요
    // 🛡️ 2026-07-02 (쇼핑 전수조사): CAS 전이 + 예약 재고 복원 + 쿠폰 복원.
    //   이전: 무조건 CANCELLED 플립만 → 주문 생성 시 reserveStock 로 차감된 재고가 영구 미복원
    //   (24h cron 은 status='PENDING' 만 대상이라 CANCELLED 로 바뀐 뒤엔 영영 안 돌아옴)
    //   + 생성 시 소진된 쿠폰 미복원(쿠폰 영구 소실). CAS 라 동시 취소/cron 경쟁에도 1회만 복원.
    const unpaidCas = await c.env.DB.prepare(
      "UPDATE orders SET status = 'CANCELLED', cancelled_at = ?, cancel_reason = ?, updated_at = datetime('now') WHERE id = ? AND status IN ('PENDING', 'AWAITING_PAYMENT')"
    ).bind(new Date().toISOString(), reason, order.id).run();
    if ((unpaidCas.meta?.changes ?? 0) > 0) {
      await orderRepo.restoreStock(String(order.id)).catch(swallow('order:cancel-unpaid-stock'));
      try {
        const { restoreCouponsForOrders } = await import('../../features/coupons/api/coupons.routes');
        await restoreCouponsForOrders(c.env.DB, [order.id]);
      } catch { /* best-effort — 쿠폰 미사용 주문이면 no-op */ }
    }

    // 주문 취소 알림
    createDashboardNotification(c.env.DB, 'admin', null, 'order_cancelled', '주문 취소', `주문번호: ${order.order_number}`, '/admin/orders').catch(swallow('order:notify-admin-cancel-pending'));
    if (order.seller_id) {
      createDashboardNotification(c.env.DB, 'seller', String(order.seller_id), 'order_cancelled', '주문 취소', `주문번호: ${order.order_number}`, '/seller/orders').catch(swallow('order:notify-seller-cancel-pending'));
    }

    // 유저에게 인앱 알림 (주문 취소)
    try {
      const { notifyUser } = await import('../../lib/notifications');
      await notifyUser(c.env.DB, String(order.user_id), 'order_status', '\u274C 주문이 취소되었습니다.', `주문번호: ${order.order_number}`, '/my-orders');
    } catch {} // fire and forget

    if (import.meta.env.DEV) console.info('[ORDERS] Cancel success (unpaid):', { orderId, status: order.status });

    return c.json({
      success: true,
      message: '주문이 취소되었습니다',
      data: {
        order_id: orderId,
        cancel_amount: 0,
        cancelled_at: new Date().toISOString(),
      },
    });

  } catch (err) {
    console.error('[ORDERS] Cancel error:', err);
    return c.json({ success: false, error: 'Failed to cancel order' }, 500);
  }
});

// ── POST /api/orders/shipping-quote ──────────────────────────────────────────
// 🛡️ 2026-07-02 (쇼핑 전수조사 — 결제 금액 정합): 체크아웃 표시 금액의 서버 권위 견적.
//   배경: 클라가 배송비를 자체 계산(바로구매 3,000 하드코드 / threshold 의미 / 제주·도서산간
//   지역 추가비 미인지 / 레거시 shipping_fee 컬럼)해 서버 주문 총액과 어긋나면 Toss confirm 이
//   "금액 불일치" 400 으로 정상 결제를 막았음. 이 견적은 주문 생성(POST /)과 동일 함수
//   (calculateShippingFeeV2)·동일 데이터(sellers/regional_shipping_fees/products 현재가)를 쓰므로
//   클라가 그대로 표시/청구하면 구조적으로 일치. 가격도 DB 현재가 반환 — snapshot stale 감지용.
ordersRouter.post('/shipping-quote', rateLimit({ action: 'shipping_quote', max: 30, windowSec: 60 }), async (c) => {
  try {
    const body = await c.req.json<{ items?: Array<{ product_id?: string | number; quantity?: number }>; postal_code?: string | null }>().catch(() => ({} as { items?: never[]; postal_code?: null }));
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 100) : [];
    const items = rawItems
      .map(it => ({
        product_id: String(it?.product_id ?? ''),
        quantity: Math.min(9999, Math.max(1, Math.floor(Number(it?.quantity) || 1))),
      }))
      .filter(it => /^\d+$/.test(it.product_id));
    if (items.length === 0) return c.json({ success: false, error: 'items가 필요합니다' }, 400);
    const postalCode = typeof body.postal_code === 'string' && body.postal_code.length <= 10 ? body.postal_code : null;

    const productRepo = new ProductRepository(c.env.DB);
    const products = await productRepo.findByIds([...new Set(items.map(i => i.product_id))]);
    const productMap = new Map(products.map(p => [String(p.id), p]));

    const { isVoucherCategory } = await import('../../shared/constants/voucher-categories');
    const { calculateShippingFeeV2 } = await import('../../shared/utils/shipping');
    let regionRules: Array<{ region_code: string; postal_code_pattern: string; extra_fee: number }> = [];
    try {
      const { results } = await c.env.DB.prepare(
        `SELECT region_code, postal_code_pattern, extra_fee FROM regional_shipping_fees WHERE is_active = 1`,
      ).all<{ region_code: string; postal_code_pattern: string; extra_fee: number }>();
      regionRules = results ?? [];
    } catch { /* fallback 하드코딩 — calculateShippingFeeV2 가 처리 */ }

    // 셀러(seller_id) 단위 그룹핑 — 주문 생성과 동일 단위.
    type QuoteGroup = { seller_id: string | null; subtotal: number; allNoShip: boolean };
    const groups = new Map<string, QuoteGroup>();
    const quotedItems: Array<{ product_id: string; unit_price: number; quantity: number; available: boolean }> = [];
    // 🎟️📦 2026-08-11 — 견적도 **공구가 + 픽업 비배송**. 그전엔 단가가 `Number(p.price)`(상시가)라
    //   주문 생성과 어긋나 **청구는 공구가인데 화면은 상시가**였다. 이제 같은 헬퍼를 쓴다.
    const qIds = items.map(i => Number(i.product_id));
    const quoteRef = getCookie(c, 'affiliate_ref') || null, quoteGb = await loadGbOrderPricing(c.env.DB, qIds, Boolean(quoteRef), Date.now(), quoteRef); // 👤 2026-12-13 견적도 같은 소개자 전용 특가(자기 링크 판정은 주문 때)
    const qNoShip = await loadNoShippingCheck(c.env.DB, qIds);
    for (const it of items) {
      const p = productMap.get(it.product_id);
      if (!p) {
        // 비활성/삭제/미존재 — 클라가 카트에서 제거하도록 신호.
        quotedItems.push({ product_id: it.product_id, unit_price: 0, quantity: it.quantity, available: false });
        continue;
      }
      const unitPrice = Math.max(0, quoteGb.basePrice(Number(p.id), Number(p.price) || 0));
      quotedItems.push({ product_id: it.product_id, unit_price: unitPrice, quantity: it.quantity, available: true });
      const key = String(p.seller_id ?? '');
      const g = groups.get(key) ?? { seller_id: p.seller_id ? String(p.seller_id) : null, subtotal: 0, allNoShip: true };
      g.subtotal += unitPrice * it.quantity;
      g.allNoShip = g.allNoShip && qNoShip(p);
      groups.set(key, g);
    }

    const qb = new QueryBuilder(c.env.DB);
    const groupQuotes: Array<{
      seller_id: string | null; subtotal: number; shipping_fee: number;
      region: string; region_fee: number; free_shipping_applied: boolean; no_shipping: boolean;
    }> = [];
    for (const g of groups.values()) {
      // 주문 생성(POST /)과 동일한 셀러 배송설정 조회 + 레거시 컬럼 fallback.
      let baseFee = 3000; let threshold: number | null = null;
      if (g.seller_id) {
        try {
          const s = await qb.queryOne<{ base_shipping_fee: number | null; free_shipping_threshold: number | null }>(
            'SELECT base_shipping_fee, free_shipping_threshold FROM sellers WHERE id = ?', [g.seller_id]);
          if (s) { baseFee = s.base_shipping_fee ?? 3000; threshold = s.free_shipping_threshold ?? null; }
        } catch {
          try {
            const s = await qb.queryOne<{ shipping_fee: number | null; free_shipping_threshold: number | null }>(
              'SELECT shipping_fee, free_shipping_threshold FROM sellers WHERE id = ?', [g.seller_id]);
            if (s) { baseFee = s.shipping_fee ?? 3000; threshold = s.free_shipping_threshold ?? null; }
          } catch { /* 기본값 유지 */ }
        }
      }
      const fee = g.allNoShip
        ? { baseFee: 0, regionFee: 0, totalFee: 0, region: 'normal', freeShippingApplied: false }
        : calculateShippingFeeV2({ subtotal: g.subtotal, baseFee, freeShippingThreshold: threshold, postalCode, regionRules });
      groupQuotes.push({
        seller_id: g.seller_id, subtotal: g.subtotal, shipping_fee: fee.totalFee,
        region: fee.region, region_fee: fee.regionFee,
        free_shipping_applied: fee.freeShippingApplied, no_shipping: g.allNoShip,
      });
    }

    const totalSubtotal = groupQuotes.reduce((s, g) => s + g.subtotal, 0);
    const totalShipping = groupQuotes.reduce((s, g) => s + g.shipping_fee, 0);
    return c.json({
      success: true,
      data: { items: quotedItems, groups: groupQuotes, total_subtotal: totalSubtotal, total_shipping_fee: totalShipping },
    });
  } catch (err) {
    return safeError(c, err, '배송비 계산 중 오류가 발생했습니다', '[orders:quote]');
  }
});

export { ordersRouter };
