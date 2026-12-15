/**
 * Seller Orders & Products API Routes
 *
 * Endpoints:
 * - GET  /api/seller/orders                   - 셀러 주문 목록 조회
 * - PUT  /api/seller/orders/:id/status        - 주문 상태 업데이트
 * - PATCH /api/seller/orders/:id/status       - 주문 상태 업데이트 (alias)
 * - PUT  /api/seller/orders/:id/tracking      - 송장번호 등록
 * - GET  /api/seller/products                 - 셀러 상품 목록 조회
 * - POST /api/seller/products                 - 셀러 상품 등록
 */

import { Hono } from 'hono';
import { readSellerProductAfterUpdate } from './seller-product-response';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { verifyLogin as verify } from '../../../worker/utils/login-token-policy';
import type { JWTPayload } from 'hono/utils/jwt/types';
import { sendSellerAlimtalk } from '../../alimtalk/send';
import { sensConfigured } from '../../../lib/ncp-sens';
import { safeError } from '../../../worker/utils/safe-error';
import { enrichSellerOrderRows } from '../../../worker/utils/order-list-enrich';
import { rateLimit } from '../../../worker/middleware/rate-limit';
import { buildShippingMessage, buildCancellationMessage } from '../../alimtalk/messages';
import { swallow } from '@/worker/utils/swallow';
import { VOUCHER_CATEGORY_SET, canonicalCategory, isVoucherCategory, voucherMinPriceError } from '@/shared/constants/voucher-categories';
import { writeDigitalProductFields, writeVoucherProductFields, writeProductText } from './product-field-writers';

import { invalidateGroupBuyProductsCache } from '../../group-buy/api/cache-keys';
import { ensureSupplyVisibilitySchema } from '../../supply/api/supply-visibility';
import { ensureTables as ensureGroupBuyColumns } from '../../group-buy/api/helpers';
import { buildSellerProductsQuery } from './seller-products-query';
import { intParam } from '@/shared/pagination'
import { ORDER_STATUS_NOTICE } from '@/shared/order-status-notice'
import { normalizeKakaoPlaceUrl } from '@/shared/kakao-place-url'
import { mallIdForSeller } from '../../../shared/mall/resolve';
import { applySellerPromoRate } from '../../../worker/utils/seller-promo-rate';
import { agencySeatOf, stampAgencyProduct } from '../../../worker/utils/agency-product-scope'; // 🤝 2026-10-24 한 매장 · 여러 에이전시
type Bindings = {
  DB: D1Database;
  JWT_SECRET: string;
  // 📨 2026-10-12 알림톡 = 네이버 클라우드 SENS(NCP_* 4종). 없으면 sendSellerAlimtalk 이 조용히 건너뛴다.
  NCP_ACCESS_KEY?: string;
  NCP_SECRET_KEY?: string;
  NCP_SENS_ALIMTALK_SERVICE_ID?: string;
  NCP_KAKAO_CHANNEL_ID?: string;
  // 🛡️ 2026-05-20: cacheInvalidate / 세션 조회용 KV 들 (전역 wrangler.toml 바인딩).
  //   미사용 라우트는 optional 로 두어 런타임 검사 가능.
  SESSION_KV?: KVNamespace;
  RATE_LIMIT_KV?: KVNamespace;
};

export const sellerOrdersRoutes = new Hono<{ Bindings: Bindings }>();

// 🛡️ 2026-05-13: redundant cors() 제거 — worker/index.ts:243 글로벌 cors 가 처리.
//   서브라우터 wildcard 미들웨어가 같은 prefix 의 다른 라우터 경로 가로채는 버그 (Hono v4) 방지.

async function getSellerIdFromToken(authorization: string | undefined, jwtSecret: string): Promise<string | null> {
  if (!authorization || !authorization.startsWith('Bearer ')) return null;
  try {
    const token = authorization.substring(7);
    const payload = await verify(token, jwtSecret, 'HS256') as JWTPayload & { seller_id?: number | string };
    return payload.seller_id ? String(payload.seller_id) : null;
  } catch {
    return null;
  }
}

/**
 * ✅ BUG #33 FIX: Authorize only approved + active sellers.
 * `getSellerIdFromToken` only proves the JWT was signed by us.  A seller whose
 * account was suspended, rejected, or soft-deleted still holds a valid token
 * and could otherwise keep calling these endpoints.  This helper does the JWT
 * check + a DB status check in one shot.
 */
/** 🪑 좌석 판정 — 사유까지 구분해 돌려준다. 왜 그래야 하는지는 `seller-approval-gate` 머리말. */
async function sellerGate(c: Context<{ Bindings: Bindings }>) {
  const { resolveApprovedSeller } = await import('../../../worker/utils/seller-approval-gate');
  return resolveApprovedSeller(c.env.DB, c.req.header('Authorization'), c.env.JWT_SECRET);
}
async function denySellerGate(c: Context<{ Bindings: Bindings }>, gate: { reason: 'no_token' | 'no_seller' | 'not_approved' }) {
  const { sellerGateDenial } = await import('../../../worker/utils/seller-approval-gate');
  const d = sellerGateDenial(gate);
  return c.json(d.body, d.status);
}

/** DB status 값과 프론트엔드 status 값 매핑 */
const STATUS_MAP: Record<string, string> = {
  PAY_COMPLETE: 'DONE',   // 프론트 → DB
  PAID: 'DONE',
};
const VALID_STATUSES = ['PREPARING', 'SHIPPING', 'DELIVERED', 'CANCELLED']; // 🔒 2026-11-25 DONE·PAID·PENDING 제거 — 사장님이 미결제 주문을 결제 완료로, 환불된 주문을 DONE 으로 바꿀 수 있었다(화면은 이 넷만 보낸다)

// ─── GET /api/seller/orders ────────────────────────────────────────────────
sellerOrdersRoutes.get('/orders', async (c) => {
  try {
    // ✅ BUG #33 FIX: Require approved + active seller (not just a signed JWT).
    const gate = await sellerGate(c);
    if (!gate.ok) return denySellerGate(c, gate);
    const sellerId = gate.sellerId;  // gate.ok 가 보장한다

    const db = c.env.DB;
    const status = c.req.query('status');
    const limit = Math.min(intParam(c.req.query('limit'), 50), 200);
    const offset = intParam(c.req.query('offset'), 0);
    const sort = c.req.query('sort') === 'asc' ? 'ASC' : 'DESC';

    let query = `
      SELECT
        o.id,
        o.order_number,
        o.user_id,
        o.total_amount,
        o.status,
        o.shipping_name,
        o.shipping_phone,
        o.shipping_address,
        o.tracking_number,
        o.courier,
        o.payment_method,
        o.payment_status,
        o.created_at,
        o.updated_at,
        COALESCE(u.name, u.email) AS user_name,
        u.email             AS user_email
      FROM orders o
      LEFT JOIN users u ON o.user_id = u.id
      WHERE o.seller_id = ?
    `;
    // 🛡️ 2026-07-02 (쇼핑 전수조사): payment_method/payment_status 실제 반환(이전 NULL/미포함 →
    //   셀러 화면 결제배지 항상 회색·undefined). SSOT payment_status 는 소문자 'approved'.
    const params: unknown[] = [sellerId];

    if (status) {
      const dbStatus = STATUS_MAP[status] ?? status;
      // PAY_COMPLETE 는 DB에서 PAID 또는 DONE 으로 저장될 수 있음
      if (status === 'PAY_COMPLETE') {
        query += ` AND o.status IN ('PAID', 'DONE')`;
      } else {
        query += ` AND o.status = ?`;
        params.push(dbStatus);
      }
    }

    query += ` ORDER BY o.created_at ${sort} LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    // ⚡ 2026-11-04 — 개수(countP)는 목록과 무관하다 → 목록과 **같은 물결에** 출발. 종전엔 목록·부가정보를 다 받은 뒤에 셌다.
    let countQuery = `SELECT COUNT(*) as total FROM orders o WHERE o.seller_id = ?`;
    const countParams: unknown[] = [sellerId];
    if (status) {
      if (status === 'PAY_COMPLETE') {
        countQuery += ` AND o.status IN ('PAID', 'DONE')`;
      } else {
        countQuery += ` AND o.status = ?`;
        countParams.push(STATUS_MAP[status] ?? status);
      }
    }
    const countP = db.prepare(countQuery).bind(...countParams).first<{ total: number }>();
    countP.catch(() => { /* 목록이 먼저 실패해도 처리 안 된 거절로 남지 않게 — 아래 await 가 진짜 처리한다 */ });
    const orders = await db.prepare(query).bind(...params).all();

    // 🧺 상품 라인 + 📦 픽업일 enrich — `worker/utils/order-list-enrich` 로 추출(2026-08-02).
    //   화면 C 가 "오늘 누가 오나"를 묶으려면 픽업일이 필요하다. 읽기 전용·머니 무접촉.
    const orderRows = (orders.results || []) as Array<Record<string, unknown>>;
    const [, countResult] = await Promise.all([enrichSellerOrderRows(db, orderRows), countP]);

    return c.json({
      success: true,
      data: orders.results || [],
      pagination: {
        total: countResult?.total || 0,
        limit,
        offset,
        has_more: (countResult?.total || 0) > (offset + limit),
      },
    });
  } catch (error: unknown) {
    console.error('Get seller orders error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── PUT /api/seller/orders/:id/status ────────────────────────────────────
async function handleStatusUpdate(c: Context<{ Bindings: Bindings }>) {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const orderId = c.req.param('id');
    const body = await c.req.json<{ status: string }>();
    const rawStatus = body.status?.toUpperCase();
    const dbStatus = STATUS_MAP[rawStatus] ?? rawStatus;

    if (!VALID_STATUSES.includes(dbStatus)) {
      return c.json({
        success: false,
        error: `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}`,
      }, 400);
    }

    const db = c.env.DB;

    // ✅ CONCURRENCY: enforce state machine so a seller cannot regress
    // a DELIVERED order back to PREPARING (or skip steps like PAID → DELIVERED).
    const { statusesThatCanReach } = await import('../../../worker/utils/state-machine');
    const allowedPrev = statusesThatCanReach(dbStatus);
    if (allowedPrev.length === 0) {
      return c.json({ success: false, error: `Invalid status transition to ${dbStatus}` }, 400);
    }
    const prevPh = allowedPrev.map(() => '?').join(',');

    // 🛡️ 2026-06-01 머니플로우 감사 fix (🔴 실금전 손실 차단):
    //   셀러가 status 변경만으로 '결제 완료' 주문을 CANCELLED 처리하면 — Toss 카드취소/딜포인트
    //   환불/커미션 역전이 전혀 일어나지 않아 고객은 돈을 못 돌려받고 '취소' 알림톡만 받음.
    //   결제 캡처된 주문(PAID/DONE/PREPARING/SHIPPING/DELIVERED)의 취소는 반드시 환불 경로
    //   (고객 반품 승인 / 관리자 환불 — Toss cancel + 딜환불 + 커미션 역전 포함)를 거쳐야 함.
    //   여기서는 무환불 CANCELLED 를 차단. (미결제 PENDING/AWAITING_PAYMENT 취소는 그대로 허용)
    if (dbStatus === 'CANCELLED') {
      const cur = await db.prepare(
        `SELECT UPPER(status) AS status FROM orders WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1`
      ).bind(orderId, orderId, sellerId).first<{ status: string }>();
      const CAPTURED = ['PAID', 'DONE', 'PREPARING', 'SHIPPING', 'DELIVERED'];
      if (cur && CAPTURED.includes(cur.status)) {
        return c.json({
          success: false,
          error: '결제 완료된 주문은 상태 변경으로 취소할 수 없습니다. 환불(POST /api/seller/orders/:id/refund) 을 사용하세요.',
          code: 'REFUND_REQUIRED',
        }, 400);
      }
    }

    // 소유권 확인 + 상태 변경 + 전이 검증을 원자적으로 처리
    // 🛡️ 2026-07-02 (쇼핑 전수조사): DELIVERED/SHIPPING 전이 시 타임스탬프 보강(반품 7일 창구·배송추적).
    const extraSet =
      dbStatus === 'DELIVERED' ? `, delivered_at = COALESCE(delivered_at, datetime('now'))`
      : dbStatus === 'SHIPPING' ? `, shipped_at = COALESCE(shipped_at, datetime('now'))`
      : '';
    const result = await db.prepare(
      `UPDATE orders SET status = ?, updated_at = datetime('now')${extraSet}
       WHERE (id = ? OR order_number = ?) AND seller_id = ?
         AND UPPER(status) IN (${prevPh})`
    ).bind(dbStatus, orderId, orderId, sellerId, ...allowedPrev).run();

    // ── 유저에게 인앱 알림 발송 ──
    if (result.meta.changes) {
      try {
        const orderInfo = await db.prepare(
          `SELECT user_id, order_number FROM orders WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1`
        ).bind(orderId, orderId, sellerId).first<{ user_id: string; order_number: string }>();
        if (orderInfo?.user_id) {
          // 🔔 문장이 있는 상태만 알린다 — 사유·금지선은 `ORDER_STATUS_NOTICE` 주석.
          const msg = ORDER_STATUS_NOTICE[dbStatus];
          if (msg) {
            const { notifyUser } = await import('../../../lib/notifications');
            await notifyUser(db, orderInfo.user_id, 'order_status', msg, `주문번호: ${orderInfo.order_number}`, '/my-orders');
          }
        }
      } catch {} // fire and forget
    }

    if (!result.meta.changes) {
      // 주문이 없거나, 다른 셀러의 주문이거나, 상태 전환 불가
      const current = await db.prepare(
        `SELECT seller_id, status FROM orders WHERE (id = ? OR order_number = ?) LIMIT 1`
      ).bind(orderId, orderId).first<{ seller_id: number; status: string }>();
      if (!current) return c.json({ success: false, error: 'Order not found' }, 404);
      if (String(current.seller_id) !== String(sellerId)) {
        return c.json({ success: false, error: 'Forbidden' }, 403);
      }
      return c.json({
        success: false,
        error: `상태 전환 불가: ${current.status} → ${dbStatus}`,
        code: 'INVALID_STATUS_TRANSITION',
      }, 409);
    }

    // ── 주문 취소 알림톡 (fire-and-forget) ──
    if (dbStatus === 'CANCELLED' && sensConfigured(c.env as unknown as Record<string, unknown>)) {
      const order = await db.prepare(
        `SELECT order_number, shipping_phone, shipping_name, seller_id, total_amount,
                (SELECT name FROM order_items oi JOIN products p ON oi.product_id = p.id
                 WHERE oi.order_id = o.id LIMIT 1) AS product_name
         FROM orders o WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1`
      ).bind(orderId, orderId, sellerId).first<{
        order_number: string; shipping_phone: string | null; shipping_name: string | null;
        seller_id: number; total_amount: number; product_name: string | null;
      }>().catch(() => null);

      if (order?.shipping_phone && order.seller_id) {
        const { message } = buildCancellationMessage({
          orderId: order.order_number,
          buyerName: order.shipping_name ?? '고객',
          buyerPhone: order.shipping_phone,
          productName: order.product_name ?? '상품',
          totalAmount: order.total_amount,
        });
        sendSellerAlimtalk({
          DB: db,
          env: c.env,
          sellerId: order.seller_id,
          receiver: order.shipping_phone,
          templateCode: 'order_cancel',
          message,
          orderId: order.order_number,
        }).catch(e => console.warn('[Alimtalk] 주문취소 발송 실패:', e));
      }
    }

    return c.json({ success: true, message: '주문 상태가 업데이트되었습니다.' });
  } catch (error: unknown) {
    return safeError(c, error, '주문 상태 변경 중 오류가 발생했습니다', '[seller-orders]');
  }
}

sellerOrdersRoutes.put('/orders/:id/status', handleStatusUpdate);
sellerOrdersRoutes.patch('/orders/:id/status', handleStatusUpdate);

// ─── POST /api/seller/orders/:id/refund ───────────────────────────────────
// 🛡️ 2026-06-01 머니플로우 감사: 셀러가 결제완료 주문을 '올바르게' 환불(취소).
//   status 변경 무환불 CANCELLED 차단(handleStatusUpdate)의 정식 대체 경로.
//   검증된 공유 루틴 refundOrderFully — Toss취소/딜환불 + CAS + 재고복원 + 커미션/공급자/영입자 역전.
sellerOrdersRoutes.post('/orders/:id/refund', rateLimit({ action: 'seller_order_refund', max: 20, windowSec: 3600 }), async (c) => {
  try {
    const gate = await sellerGate(c);
    if (!gate.ok) return denySellerGate(c, gate);
    const sellerId = gate.sellerId;  // gate.ok 가 보장한다
    const orderId = c.req.param('id');
    if (!orderId) return c.json({ success: false, error: '잘못된 주문 ID' }, 400);
    const body = await c.req.json<{ reason?: string }>().catch(() => ({} as { reason?: string }));
    const reason = (typeof body.reason === 'string' ? body.reason : '판매자 주문 취소').slice(0, 200);

    const { refundOrderFully } = await import('../../../worker/utils/order-refund');
    const r = await refundOrderFully(c.env.DB, c.env as unknown as { TOSS_SECRET_KEY?: string }, orderId, { reason, expectSellerId: sellerId });
    if (!r.ok) return c.json({ success: false, error: r.error, code: r.code }, r.status);

    // 환불 성공 후 구매자 알림 (성공 후에만 — 거짓 취소 알림 방지).
    try {
      const ord = await c.env.DB.prepare(
        'SELECT user_id, order_number FROM orders WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1'
      ).bind(orderId, orderId, sellerId).first<{ user_id: string; order_number: string }>();
      if (ord?.user_id) {
        const { notifyUser } = await import('../../../lib/notifications');
        await notifyUser(c.env.DB, ord.user_id, 'order_status', '❌ 주문이 취소·환불되었습니다.', `주문번호: ${ord.order_number}`, '/my-orders');
      }
    } catch { /* fire and forget */ }

    return c.json({ success: true, message: r.already ? '이미 환불 처리된 주문입니다' : '주문이 취소·환불되었습니다', refund_amount: r.refundAmount ?? 0 });
  } catch (error) {
    return safeError(c, error, '환불 처리 중 오류가 발생했습니다', '[seller-orders]');
  }
});

// ─── PUT /api/seller/orders/:id/tracking ──────────────────────────────────
sellerOrdersRoutes.put('/orders/:id/tracking', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const orderId = c.req.param('id');
    const body = await c.req.json<{ courier: string; tracking_number: string }>();
    const { courier, tracking_number } = body;

    if (!tracking_number) {
      return c.json({ success: false, error: '송장번호를 입력해주세요.' }, 400);
    }

    const db = c.env.DB;

    // 🛡️ 2026-05-25 (migration 0279): tracking_carrier_code 도 동시 저장.
    //   tracker.delivery cron sync 가 본 컬럼으로 carrier 식별.
    const { normalizeCourierKey } = await import('../../../worker/utils/courier-codes')
    const carrierKey = normalizeCourierKey(courier)
    const cleanedTracking = String(tracking_number || '').replace(/\s+/g, '')

    // 🛡️ 2026-07-02 (쇼핑 전수조사): 배송 가능한 status 에서만 SHIPPING 으로 전이.
    //   이전엔 status 무조건 'SHIPPING' → 취소(CANCELLED)/환불(REFUNDED)/미결제(PENDING) 주문에
    //   송장을 넣으면 부활 → 14일 후 auto-confirm cron 이 정산 대상화(환불된 주문이 정산됨).
    //   결제완료(PAID/DONE)·준비중(PREPARING)·이미 배송중(SHIPPING, 재입력) 만 허용.
    const result = await db.prepare(
      `UPDATE orders
       SET tracking_number = ?, courier = ?, tracking_carrier_code = ?,
           shipped_at = COALESCE(shipped_at, datetime('now')),
           status = 'SHIPPING', updated_at = datetime('now')
       WHERE (id = ? OR order_number = ?) AND seller_id = ?
         AND UPPER(status) IN ('PAID','DONE','PREPARING','SHIPPING')`
    ).bind(cleanedTracking, courier || null, carrierKey || null, orderId, orderId, sellerId).run();

    // shipping_tracking_events audit (best-effort)
    if (result.meta.changes) {
      try {
        const orderRow = await db.prepare(
          `SELECT id FROM orders WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1`,
        ).bind(orderId, orderId, sellerId).first<{ id: number }>()
        if (orderRow?.id) {
          await db.prepare(
            `INSERT INTO shipping_tracking_events (order_id, carrier_code, tracking_number, status, status_text, source)
             VALUES (?, ?, ?, 'pending', '셀러 송장 등록', 'manual')`,
          ).bind(orderRow.id, carrierKey, cleanedTracking).run().catch(() => {})
        }
      } catch { /* audit 실패 무시 */ }
    }

    if (!result.meta.changes) {
      // 🛡️ 2026-07-02 (쇼핑 전수조사): 원인 구분 — 미존재(404) / 타 셀러(403) / 배송불가 상태(409).
      const own = await db.prepare(
        `SELECT status FROM orders WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1`
      ).bind(orderId, orderId, sellerId).first<{ status: string }>();
      if (own) {
        return c.json({ success: false, error: `현재 상태(${own.status})에서는 배송 처리할 수 없습니다 (결제완료/준비중 주문만 가능).` }, 409);
      }
      const exists = await db.prepare(
        `SELECT 1 FROM orders WHERE id = ? OR order_number = ? LIMIT 1`
      ).bind(orderId, orderId).first();
      return exists
        ? c.json({ success: false, error: 'Forbidden' }, 403)
        : c.json({ success: false, error: 'Order not found' }, 404);
    }

    // ── 유저에게 인앱 알림 발송 (배송 시작) ──
    try {
      const orderForNotif = await db.prepare(
        `SELECT user_id, order_number FROM orders WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1`
      ).bind(orderId, orderId, sellerId).first<{ user_id: string; order_number: string }>();
      if (orderForNotif?.user_id) {
        const { notifyUser } = await import('../../../lib/notifications');
        await notifyUser(db, orderForNotif.user_id, 'order_status', '\u{1F4E6} 주문하신 상품이 발송되었습니다!', `주문번호: ${orderForNotif.order_number}`, '/my-orders');
      }
    } catch {} // fire and forget

    // ── 배송 시작 알림톡 (fire-and-forget) ──
    if (sensConfigured(c.env as unknown as Record<string, unknown>)) {
      const order = await db.prepare(
        `SELECT order_number, shipping_phone, shipping_name, seller_id,
                (SELECT name FROM order_items oi JOIN products p ON oi.product_id = p.id
                 WHERE oi.order_id = o.id LIMIT 1) AS product_name
         FROM orders o WHERE (id = ? OR order_number = ?) AND seller_id = ? LIMIT 1`
      ).bind(orderId, orderId, sellerId).first<{
        order_number: string; shipping_phone: string | null;
        shipping_name: string | null; seller_id: number; product_name: string | null;
      }>().catch(() => null);

      if (order?.shipping_phone && order.seller_id) {
        const { message } = buildShippingMessage({
          orderId: order.order_number,
          buyerName: order.shipping_name ?? '고객',
          buyerPhone: order.shipping_phone,
          productName: order.product_name ?? '상품',
          courier: courier || '택배사',
          trackingNumber: tracking_number,
        });
        sendSellerAlimtalk({
          DB: db,
          env: c.env,
          sellerId: order.seller_id,
          receiver: order.shipping_phone,
          templateCode: 'shipping_start',
          message,
          orderId: order.order_number,
        }).catch(e => console.warn('[Alimtalk] 배송시작 발송 실패:', e));
      }
    }

    return c.json({ success: true, message: '송장번호가 등록되었습니다.' });
  } catch (error: unknown) {
    console.error('Update tracking error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── GET /api/seller/products ──────────────────────────────────────────────
sellerOrdersRoutes.get('/products', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const db = c.env.DB;
    // SCHEMA-1 cold-start guard: the query below references p.is_supply_product,
    // which only exists after the supply schema ALTERs have run. On a fresh
    // isolate / fresh D1 the column may be missing → "no such column" 500.
    // Memoized (WeakMap-promise) — runs the ALTERs at most once per isolate.
    // 🎟️ 2026-09-15: 목록이 이용권 메타(restaurant_phone·group_buy_current·store_owner_token …)를 읽는데
    //   그 컬럼들은 `ensureTables` 의 ALTER 로 생긴다 — 콜드 D1 에서 안 부르면 "no such column" 500.
    // 🐌 2026-09-17 (대표 *"내 이용권이 너무 늦게 떠"*): 둘을 **나란히** 기다린다. 만지는 컬럼이 안 겹쳐
    //   직렬일 이유가 없었다 — 콜드에서 왕복이 더해지던 것이 최댓값이 된다(순서가 아니라 시작 시점만 바뀐다).
    await Promise.all([ensureSupplyVisibilitySchema(db), ensureGroupBuyColumns(db)]);
    const limit = Math.min(intParam(c.req.query('limit'), 100), 500);
    const offset = intParam(c.req.query('offset'), 0);
    const sort: 'ASC' | 'DESC' = c.req.query('sort') === 'asc' ? 'ASC' : 'DESC';
    const search = c.req.query('search') || '';
    // 🗑️ 2026-09-15 (대표가 삭제를 눌러 보고 드러난 구멍): 삭제분은 기본적으로 계속 숨긴다.
    //   `?include_deleted=1` 을 **명시한 호출만** 삭제분까지 받는다(이용권 관리의 '삭제됨' 세그먼트).
    //   플래그가 없으면 나오는 SQL·결과는 종전과 한 글자도 안 다르다.
    const includeDeleted = c.req.query('include_deleted') === '1';

    // 🧾 목록 SQL 은 순수 빌더로 나가 있다(`seller-products-query.ts`) — 목록과 count 가 같은 필터를
    //   쓰도록 한 곳에서 정하고, 가드가 소스 grep 대신 그 함수를 불러 SQL 을 직접 본다.
    const agencyId = (await agencySeatOf(c.req.header('Authorization'), c.env.JWT_SECRET))?.agencyId ?? null; // 🤝 에이전시는 자기 이용권만
    const { query, params, countQuery, countParams } = buildSellerProductsQuery({
      sellerId, limit, offset, sort, search, includeDeleted, agencyId,
    });

    const products = await db.prepare(query).bind(...params).all();

    const countResult = await db.prepare(countQuery).bind(...countParams).first<{ total: number }>();

    return c.json({
      success: true,
      data: products.results || [],
      pagination: {
        total: countResult?.total || 0,
        limit,
        offset,
        has_more: (countResult?.total || 0) > (offset + limit),
      },
    });
  } catch (error: unknown) {
    console.error('Get seller products error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── GET /api/seller/products/:id ─────────────────────────────────────────
// 🛡️ 2026-05-17: SellerProductEditPage 가 호출하던 endpoint — 부재로 404.
sellerOrdersRoutes.get('/products/:id', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const productId = c.req.param('id');
    const db = c.env.DB;

    // 🛠️ 2026-09-21 (대표 "이용권 편집 및 삭제하려니까 안돼"): `p.live_only_price`/`p.live_price_enabled` 는
    //   **라이브에 없다**(0112 마이그레이션만, repair-schema 가 안 만든다 — D1 실측 `no such column`).
    //   SQLite 는 파싱 단계에서 던져 **쿼리 전체가 죽고** 편집 화면이 안 열렸다(삭제 버튼에도 못 닿았다).
    //   처방은 오늘 `PUT` 에서 같은 사고를 만난 `seller-product-response.ts` 와 같다 — 있으면 읽고 없으면 뺀다.
    const detailSql = (withLive: boolean) => `SELECT
         p.id, p.name, p.description, p.price, p.original_price,
         COALESCE(p.stock, p.stock_quantity, 0) AS stock,
         COALESCE(p.thumbnail_url, p.image_url) AS image_url,
         p.detail_images, p.images, p.category, p.product_type,
         p.live_stream_id,${withLive ? ' p.live_only_price, p.live_price_enabled,' : ''}
         COALESCE(p.status, 'ACTIVE') AS status, COALESCE(p.is_active, 1) AS is_active,
         p.restaurant_name, p.restaurant_address, p.restaurant_phone,
         p.voucher_terms, p.voucher_expiry, p.group_buy_target, p.group_buy_deadline, p.store_verify_pin,
         p.referral_commission_rate, COALESCE(p.referral_enabled, 0) AS referral_enabled,
         p.created_at, p.updated_at
       FROM products p WHERE p.id = ? AND p.seller_id = ?`;
    const product = await db.prepare(detailSql(true)).bind(productId, sellerId)
      .first<Record<string, unknown>>()
      .catch((e: unknown) => {
        // 라이브 스키마 편차만 흡수한다 — 그 외 에러는 그대로 올린다(삼키면 다음 결함이 조용해진다).
        if (!/no such column/i.test(String((e as Error)?.message || ''))) throw e
        return db.prepare(detailSql(false)).bind(productId, sellerId).first<Record<string, unknown>>()
      });

    if (!product) return c.json({ success: false, error: 'Product not found or forbidden' }, 404);

    // options 함께 반환 (있으면)
    // 🛡️ 2026-07-02 (쇼핑 전수조사): 존재하는 컬럼만 SELECT. 이전엔 없는 컬럼(name/price/sort_order)을
    //   조회해 항상 throw → 수정 페이지가 옵션을 [] 로 시드 → 저장 시 무조건 옵션 전멸(DELETE 후 0개).
    //   실제 스키마: option_type/option_value/price_adjustment/stock. ProductOptionForm 필드명과 일치.
    let options: unknown[] = [];
    try {
      const optRes = await db.prepare(
        `SELECT id, option_type, option_value, price_adjustment, COALESCE(stock, 0) AS stock
           FROM product_options
          WHERE product_id = ?
          ORDER BY option_type ASC, option_value ASC, id ASC`
      ).bind(productId).all();
      options = optRes.results || [];
    } catch {
      // product_options 테이블 미존재 시 무시
    }

    // 🎯 2026-07-01 (1인당 한도 수정 prefill): product_supply_meta.max_per_person (0=무제한).
    let max_per_person = 0;
    try {
      const { getSupplyMeta } = await import('../../../worker/utils/product-supply-meta');
      const mm = await getSupplyMeta(db, [Number(productId)]).catch(() => null);
      const raw = mm?.get(Number(productId))?.max_per_person;
      if (raw != null && Number.isFinite(Number(raw)) && Number(raw) > 0) max_per_person = Math.floor(Number(raw));
    } catch { /* fail-soft */ }
    // 🎯 2026-07-01 (카카오맵 매장 페이지): place_url prefill.
    let kakao_place_url: string | null = null; let life_subcat: string | null = null; // 🏠 생활 업종(저장값, 없으면 이름 추정)
    try {
      const { getSupplyMeta } = await import('../../../worker/utils/product-supply-meta');
      const mm = await getSupplyMeta(db, [Number(productId)]).catch(() => null);
      kakao_place_url = normalizeKakaoPlaceUrl(mm?.get(Number(productId))?.kakao_place_url); life_subcat = (await import('../../../shared/life-deal-subcat')).resolveLifeSubcat(mm?.get(Number(productId))?.life_subcat, (product as { name?: string }).name);
    } catch { /* fail-soft */ }

    return c.json({ success: true, data: { ...product, options, max_per_person, kakao_place_url, life_subcat } });
  } catch (error: unknown) {
    console.error('Get seller product detail error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── PATCH /api/seller/orders/bulk-status ─────────────────────────────────
// 주문 일괄 상태변경: { order_ids: number[], status: string }
sellerOrdersRoutes.patch('/orders/bulk-status', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const body = await c.req.json<{ order_ids: number[]; status: string }>();
    const { order_ids, status } = body;

    if (!Array.isArray(order_ids) || order_ids.length === 0) {
      return c.json({ success: false, error: '주문 ID 목록이 필요합니다.' }, 400);
    }
    if (order_ids.length > 100) {
      return c.json({ success: false, error: '한 번에 최대 100건까지 처리 가능합니다.' }, 400);
    }

    const rawStatus = (status || '').toUpperCase();
    const dbStatus = STATUS_MAP[rawStatus] ?? rawStatus;
    if (!VALID_STATUSES.includes(dbStatus)) {
      return c.json({ success: false, error: `유효하지 않은 상태입니다. 가능: ${VALID_STATUSES.join(', ')}` }, 400);
    }

    const db = c.env.DB;
    const placeholders = order_ids.map(() => '?').join(',');

    // 🔐 2026-06-11 머니 감사: 결제 캡처된 주문은 무환불 일괄취소 금지 (단일경로 REFUND_REQUIRED 가드와 정합).
    //   기존 구멍: 일괄 status='CANCELLED' 가 결제완료 주문도 환불/커미션역전 없이 플립 → 고객 미환불 +
    //   출금 누수. 환불은 POST /api/seller/orders/:id/refund (Toss취소 + 전 커미션 역전) 개별 경유.
    if (dbStatus === 'CANCELLED') {
      const captured = await db.prepare(
        `SELECT COUNT(*) AS n FROM orders
           WHERE id IN (${placeholders}) AND seller_id = ?
             AND UPPER(status) IN ('PAID','DONE','PREPARING','SHIPPING','DELIVERED')`
      ).bind(...order_ids, sellerId).first<{ n: number }>();
      if ((captured?.n ?? 0) > 0) {
        return c.json({
          success: false,
          error: '결제 완료된 주문이 포함되어 일괄 취소할 수 없습니다. 주문별 환불(POST /api/seller/orders/:id/refund) 을 사용하세요.',
          code: 'REFUND_REQUIRED',
        }, 400);
      }
    }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): 이행(fulfillment) 상태로의 일괄 전이는 '결제된 주문'에서만 허용.
    //   이전엔 전이 검증이 없어 미결제 PENDING 을 일괄 DELIVERED/DONE 으로 승격(결제 없이 정산 대상화)
    //   하거나 DELIVERED 를 PREPARING 으로 되돌려 정산/반품 창구를 왜곡할 수 있었음.
    //   전이 가능한 이전 상태를 status 별로 제한(PREPARING/SHIPPING/DELIVERED 는 결제완료 이후만).
    const FORWARD_PREV: Record<string, string[]> = {
      PREPARING: ['PAID', 'DONE', 'PREPARING'],
      SHIPPING: ['PAID', 'DONE', 'PREPARING', 'SHIPPING'],
      DELIVERED: ['SHIPPING', 'DELIVERED'], CANCELLED: ['PENDING', 'AWAITING_PAYMENT', 'FAILED', 'CANCELLED'], // 취소는 미결제에서만 — 환불된 주문의 상태를 덮지 않는다
    };
    const allowedPrev = FORWARD_PREV[dbStatus];
    let statusGuardSql = '';
    const statusGuardParams: unknown[] = [];
    if (allowedPrev) {
      statusGuardSql = ` AND UPPER(status) IN (${allowedPrev.map(() => '?').join(',')})`;
      statusGuardParams.push(...allowedPrev);
    }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): DELIVERED 전이 시 delivered_at 기록 — 반품 7일 창구가
    //   delivered_at 기준이라 미기록 시 기한 없이 반품 가능해지던 갭. shipped_at 도 SHIPPING 시 보강.
    const extraSet =
      dbStatus === 'DELIVERED' ? `, delivered_at = COALESCE(delivered_at, datetime('now'))`
      : dbStatus === 'SHIPPING' ? `, shipped_at = COALESCE(shipped_at, datetime('now'))`
      : '';

    // 셀러 소유 확인 + 일괄 업데이트 (atomic)
    const result = await db.prepare(
      `UPDATE orders
         SET status = ?, updated_at = datetime('now')${extraSet}
       WHERE id IN (${placeholders}) AND seller_id = ?${statusGuardSql}`
    ).bind(dbStatus, ...order_ids, sellerId, ...statusGuardParams).run();

    // ── 유저에게 인앱 알림 일괄 발송 ──
    if (result.meta.changes) {
      try {
        // 🔔 단건 경로와 **같은 맵** — 종전엔 따로 들고 있어 `PREPARING` 이 빠져 있었다
        //   (셀렉트에는 있는데 알림은 0건). 사유는 `ORDER_STATUS_NOTICE` 주석.
        const msg = ORDER_STATUS_NOTICE[dbStatus];
        if (msg) {
          const { notifyUser } = await import('../../../lib/notifications');
          const { results: affectedOrders } = await db.prepare(
            `SELECT user_id, order_number FROM orders WHERE id IN (${placeholders}) AND seller_id = ?`
          ).bind(...order_ids, sellerId).all<{ user_id: string; order_number: string }>();
          for (const o of affectedOrders || []) {
            if (o.user_id) {
              notifyUser(db, o.user_id, 'order_status', msg, `주문번호: ${o.order_number}`, '/my-orders').catch(swallow('seller:api:seller-orders'));
            }
          }
        }
      } catch {} // fire and forget
    }

    return c.json({
      success: true,
      updated: result.meta.changes || 0,
      message: `${result.meta.changes || 0}건의 주문 상태가 변경되었습니다.`,
    });
  } catch (error: unknown) {
    console.error('Bulk status update error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── POST /api/seller/products ─────────────────────────────────────────────
// 🧭 2026-06-10 (재발행 복사): 본인 소유 상품 1건 전체 필드 — SellerMealVoucherNewPage 프리필용.
//   공개 상세(/api/group-buy/products/:id)는 active 만 매칭이라 종료/만료 공구 복사가 안 됨 → 소유자 전용.
// 🪦 2026-09-05: 여기 `GET /products/:id` 사본이 하나 더 있었다(위 566줄과 동일 메서드·경로). Hono 는
//   먼저 등록된 쪽이 이겨서 **한 번도 실행된 적이 없다** — 고쳐도 아무 일이 안 일어나는 코드라 지웠다.
//   ⚠️ App.tsx 중복은 check-duplicate-routes 가 잡지만 **Hono 라우트 중복은 아직 아무도 안 본다.**

export type SellerProductCreateBody = {
  name: string;
  life_subcat?: string; // 🏠 2026-10-25 생활 이용권 업종(shared/life-deal-subcat)
  description?: string;
  // 🛡️ 2026-07-02 (쇼핑 전수조사): 상세 설명/이미지 — 이전엔 POST 에서 저장 안 돼 셀러가 쓴 상세가 소실.
  long_description?: string;
  detail_images?: string;
  images?: string | null;  // 🖼️ 2026-09-03 사진 목록 JSON(첫 장=대표) — 카드 캐러셀이 읽는 컬럼
  price: number;
  original_price?: number;
  stock?: number;
  image_url?: string;
  category?: string;
  live_stream_id?: number | null;
  // 이용권 (meal_voucher) 전용 필드 — category=meal_voucher 일 때만 사용
  restaurant_name?: string;
  restaurant_address?: string;
  restaurant_phone?: string;
  voucher_terms?: string;
  voucher_expiry?: string;
  group_buy_target?: number;
  group_buy_deadline?: string;
  store_verify_pin?: string;
  // 🗺️ 2026-06-25: 좌표/외부예약/지역 — 이용권 지도·예약·하이퍼로컬 (등록 시 누락 수정)
  restaurant_lat?: number | null;
  restaurant_lng?: number | null;
  external_booking_url?: string | null;
  region_si?: string | null;
  region_gu?: string | null;
  // 🛡️ 2026-05-15: 티어 할인 — JSON 문자열로 받음
  group_buy_tiers?: string | null;
  // 🛡️ 2026-05-05: 디지털 상품 필드
  product_kind?: string;
  delivery_type?: string;
  content_url?: string | null;
  content_format?: string | null;
  access_duration_days?: number | null;
  preview_url?: string | null;
  // 🍽️ 2026-06-17 (#5 대표 메뉴): OCR/수동 추출 메뉴 — product_supply_meta 'menu' 에 저장 (products 컬럼 증식 방지).
  menu?: Array<{ name: string; price?: string; desc?: string }>;
  // 💰 2026-07-05 (§1 인플루언서 엔진): 셀러가 설정한 소개비 % (fraction 0~0.5) → 어필리에이트 override.
  //   ⚠️ platform_settings.seller_promo_field_enabled==='true' 일 때만 저장(owner-funding 검증 전 누수 방지).
  referral_enabled?: boolean;
  referral_commission_rate?: number;
};

sellerOrdersRoutes.post('/products', (c) => createSellerProduct(c));
/** 🏬 2026-10-17 프랜차이즈: 지점 복사(`seller-product-copy.routes`)가 **같은 등록 경로**를 타도록 함수로 뺐다.
 *  `forced` 는 이미 권한(`canOperateStore`)을 통과한 매장·본문 — 두 벌이면 복사본만 검증·매장 확정을 건너뛴다. */
export async function createSellerProduct(c: Context<{ Bindings: Bindings }>, forced?: { sellerId: number; body: SellerProductCreateBody }) {
  try {
    const sellerId = forced ? forced.sellerId : await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const body: SellerProductCreateBody = forced ? forced.body : await c.req.json<SellerProductCreateBody>();

    const { name, description, price, stock, image_url } = body;
    const category = canonicalCategory(body.category) ?? undefined; // 레거시 → canonical (안 하면 피드에 안 뜬다)
    if (!name || price === undefined) {
      return c.json({ success: false, error: '상품명과 가격은 필수입니다.' }, 400);
    }

    // 🛡️ 2026-04-29 보안 audit CRITICAL: 입력 검증 — 음수/NaN/Infinity/거대값 차단.
    // 이전: Number.isFinite() / 범위 체크 0 → financial fraud 위험.
    if (typeof name !== 'string' || name.length === 0 || name.length > 200) {
      return c.json({ success: false, error: '상품명은 1~200자여야 합니다.' }, 400);
    }
    if (description !== undefined && description !== null && (typeof description !== 'string' || description.length > 10000)) {
      return c.json({ success: false, error: '상품 설명은 10000자 이내여야 합니다.' }, 400);
    }
    const priceErr = !Number.isFinite(price) || price < 0 || price > 100_000_000 ? '가격은 0 ~ 1억 범위여야 합니다.' : voucherMinPriceError(category, price);
    if (priceErr) return c.json({ success: false, error: priceErr }, 400); // 💸 이용권 최소가 SSOT(voucher-categories)
    if (stock !== undefined && stock !== null && (!Number.isFinite(stock) || stock < 0 || stock > 1_000_000)) {
      return c.json({ success: false, error: '재고는 0 ~ 100만 범위여야 합니다.' }, 400);
    }

    const db = c.env.DB;

    // 🛡️ 2026-04-30 TD-005: canonical 'stock' 만 INSERT (legacy stock_quantity 분기 제거).
    //   migration 0233 적용 후 stock_quantity 컬럼 drop 되어도 동작 유지.
    //   기존엔 신규(slug+stock_quantity) → 프로덕션(stock) → 최소 3-tier fallback 이었지만
    //   실제 production 은 0001 base 라 첫 시도는 항상 실패해 wasteful.
    // 🏬 2026-08-01 세션 ③-b — 상품이 꽂힐 몰. **서버가 sellers 에서 읽은 값만** 쓴다
    //   (body 로 받으면 셀러가 남의 몰에 상품을 꽂을 수 있다 — 권한 상승).
    //   조회 실패/컬럼 부재는 본진(1) — mallIdForSeller 가 그 판단을 갖는다(순수·테스트됨).
    const sellerMallRow = await db.prepare('SELECT mall_id FROM sellers WHERE id = ?')
      .bind(sellerId).first<{ mall_id: number | null }>().catch(() => null);
    const productMallId = mallIdForSeller(sellerMallRow?.mall_id);

    let result: D1Result;
    try {
      result = await db.prepare(`
        INSERT INTO products
          (seller_id, name, description, price, stock, image_url, category, mall_id, product_type, status, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'live', 'ACTIVE', 1, datetime('now'), datetime('now'))
      `).bind(
        sellerId, name, description || null, price,
        stock ?? 0, image_url || null, category || null, productMallId
      ).run();
    } catch {
      // 최소 스키마 fallback: status/mall_id 컬럼 없는 매우 옛 버전 → 기본 몰(1)로 들어간다.
      //   ⚠️ 여기로 떨어지면 **운영자 몰 상품이 본진에 꽂힌다.** 실환경은 repair-schema 가
      //      두 컬럼을 보장하므로 도달하지 않지만, 도달했다면 스키마 복구가 먼저다.
      result = await db.prepare(`
        INSERT INTO products
          (seller_id, name, description, price, stock, image_url, category, product_type, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'live', 1, datetime('now'), datetime('now'))
      `).bind(
        sellerId, name, description || null, price,
        stock ?? 0, image_url || null, category || null
      ).run();
    }

    if (!result.success) throw new Error('Failed to create product');

    // 이용권/공동구매 필드 저장 (별도 UPDATE — INSERT fallback 구조 유지)
    const productId = result.meta.last_row_id; await import('../../home-service/api/life-deal-subcat-store').then((m) => m.saveLifeSubcat(db, Number(productId), category, body.life_subcat)).catch(swallow('seller:life-subcat')) // 🏠 업종

    // 💰 2026-06-25: 정가(original_price) — 할인율 표시용. 별도 fail-soft UPDATE(컬럼 부재 대비).
    //   기존 INSERT 누락으로 이용권 등록 시 정가가 저장 안 돼 할인율이 안 떴음.
    if (body.original_price !== undefined && body.original_price !== null && Number.isFinite(body.original_price)) {
      try { await db.prepare(`UPDATE products SET original_price = ? WHERE id = ?`).bind(body.original_price, productId).run() } catch { /* column may not exist */ }
    }

    // 🛡️ 2026-07-02 (쇼핑 전수조사): 상세 설명/이미지 — INSERT 컬럼셋 밖이라 별도 fail-soft UPDATE.
    if (typeof body.long_description === 'string' && body.long_description.length <= 50000) {
      try { await db.prepare(`UPDATE products SET long_description = ? WHERE id = ?`).bind(body.long_description, productId).run() } catch { /* column may not exist */ }
    }
    await writeProductText(db, productId, 'detail_images', body.detail_images)
    await writeProductText(db, productId, 'images', body.images)  // 🖼️ 2026-09-03 사진 여러 장

    // 💰 소개비(promo%) → referral_commission_rate override. 게이트·clamp 는 SSOT 헬퍼가 갖는다.
    await applySellerPromoRate(db, productId, null, body)

    // 🍽️ 2026-06-17 (#5 대표 메뉴): 메뉴(OCR/수동)를 product_supply_meta 사이드테이블에 저장 → 공구 상세가 표시.
    if (Array.isArray(body.menu) && body.menu.length > 0) {
      try {
        const { setSupplyMeta } = await import('../../../worker/utils/product-supply-meta');
        const clean = body.menu
          .filter(m => m && typeof m.name === 'string' && m.name.trim())
          .map(m => ({ name: String(m.name).slice(0, 60), price: m.price ? String(m.price).slice(0, 20) : undefined, desc: m.desc ? String(m.desc).slice(0, 80) : undefined }))
          .slice(0, 20);
        if (clean.length) await setSupplyMeta(db, Number(productId), { menu: JSON.stringify(clean) });
      } catch { /* meta 저장 실패 — 상품 생성은 유지 (fail-soft) */ }
    }

    // 🎯 1인당 결제 한도(2026-07-01) — product_supply_meta.max_per_person.
    //   0/미설정/범위밖 = 무제한(미저장). 1~99 만 저장. 강제는 group-buy.routes `/join`.
    {
      const mpp = Number((body as { max_per_person?: number | string }).max_per_person);
      if (Number.isFinite(mpp) && mpp >= 1 && mpp <= 99) {
        try {
          const { setSupplyMeta } = await import('../../../worker/utils/product-supply-meta');
          await setSupplyMeta(db, Number(productId), { max_per_person: String(Math.floor(mpp)) });
        } catch { /* fail-soft */ }
      }
    }
    // 🎯 2026-07-01 (대표 "카카오맵 매장 페이지 연결"): 장소 선택 시 캡처한 place_url 저장.
    {
      const kpu = normalizeKakaoPlaceUrl((body as { kakao_place_url?: string }).kakao_place_url);
      if (kpu) {
        try {
          const { setSupplyMeta } = await import('../../../worker/utils/product-supply-meta');
          await setSupplyMeta(db, Number(productId), { kakao_place_url: kpu });
        } catch { /* fail-soft */ }
      }
    }

    // 🛡️ 디지털 상품 필드 저장 — 컬럼별 개별 UPDATE(마이그레이션 미실행 환경 대비). SSOT: product-field-writers.
    await writeDigitalProductFields(db, Number(productId), body);

    // 🔒 2026-09-15 (대표 "매장을 등록해야 그 매장에 맞는 이용권만 만들지") — **매장 확정**.
    //   이용권↔매장 결합의 유일한 키는 이 좌석(seller_id)인데 상호·주소·좌표는 폼에서 온 텍스트라
    //   서로 갈릴 수 있었다(좌석 A + 매장 B 상호 → 소비자는 B, 정산은 A). 좌석에 매장 프로필이 있으면
    //   그것으로 **정정**한다(막지 않는다 — 표기 차이로 등록이 잠기면 안 된다). SSOT: utils/store-profile.
    //   ⚠️ 빠른 등록(/seller/products/quick)은 매장을 아예 안 묻는다 → 여기서 채워야 지도에 뜬다.
    try {
      const { resolveStoreFieldsForProduct } = await import('../../../worker/utils/store-profile');
      const { fields, corrected } = await resolveStoreFieldsForProduct(db, Number(sellerId), body);
      if (Object.keys(fields).length > 0) {
        // 조용히 바꾸지 않는다 — 무엇이 정정됐는지 남긴다(셀러 문의 시 유일한 근거).
        if (corrected.length > 0) console.warn('[seller:store-canonical]', JSON.stringify({ productId, sellerId, corrected }));
        Object.assign(body, fields);
        // 이용권 카테고리면 바로 아래 writer 가 쓴다. 아니면(빠른 등록·공구) 여기서 직접.
        if (!isVoucherCategory(category)) await writeVoucherProductFields(db, Number(productId), fields);
      }
    } catch { /* fail-soft — 매장 확정 실패가 상품 등록을 막으면 안 된다 */ }

    if (isVoucherCategory(category)) { // 손으로 적던 6-way 목록 → SSOT 판정(정규화 후라 충분)
      await writeVoucherProductFields(db, Number(productId), body as Record<string, unknown>);

      // 🧭 2026-07-02 (대표 승인 "가장 이상적으로"): 주소만 있고 좌표 없이 등록되면 즉시 지오코딩
      //   (waitUntil, fail-soft) — 일일 cron 전의 갭 동안 방문자마다 클라 지오코딩 폴백이 발동하던
      //   것을 원천 제거. 좌표를 함께 보낸 등록은 helper 가 스스로 skip.
      if (body.restaurant_address) {
        try {
          c.executionCtx.waitUntil(
            import('../../../worker/cron/restaurant-geocode').then(m =>
              m.geocodeProductNow(c.env as { DB: D1Database; KAKAO_REST_API_KEY?: string }, Number(productId))
            ).catch(swallow('seller:product-geocode'))
          );
        } catch { /* executionCtx 미가용 — cron 이 자연 처리 */ }
      }

      // 🛡️ 2026-04-27: Magic Link — 사장님 전용 영구 token 자동 생성 + 알림톡 발송.
      try {
        const { generateStoreOwnerToken, sendStoreOwnerAlimtalk } = await import('../../group-buy/api/group-buy.routes');
        const token = generateStoreOwnerToken();
        try { await db.prepare(`UPDATE products SET store_owner_token = ? WHERE id = ?`).bind(token, productId).run(); } catch { /* ignore */ }
        const phone = body.restaurant_phone;
        const restaurantName = body.restaurant_name;
        if (phone && restaurantName) {
          const statsUrl = `https://urdeal.kr/store/stats/${productId}?t=${token}`;
          // fire-and-forget — 알림톡 실패해도 등록은 진행
          c.executionCtx.waitUntil(
            (async () => {
              const { getVoucherShortLabel } = await import('../../../shared/constants/voucher-categories');
              return sendStoreOwnerAlimtalk(c.env, phone, {
                restaurantName, productName: name, statsUrl,
                categoryLabel: getVoucherShortLabel(body.category as string),
              });
            })()
          );
        }
      } catch { /* graceful */ }
    }

    // 🏪 2026-08-23 매장 프로필 단일화 — 역방향 채택(fill-if-empty): 첫 이용권 등록이 곧 매장
    //   프로필이 된다. 비어 있는 키만 채우고 절대 덮지 않는다(SSOT: worker/utils/store-profile.ts).
    //   fail-soft — 채택 실패가 상품 등록을 막으면 안 된다.
    if (body.restaurant_name) {
      try {
        const { adoptStoreProfileFromProduct } = await import('../../../worker/utils/store-profile');
        const adopt = adoptStoreProfileFromProduct(db, Number(sellerId), {
          restaurant_name: body.restaurant_name, restaurant_address: body.restaurant_address,
          restaurant_phone: body.restaurant_phone, restaurant_lat: body.restaurant_lat,
          restaurant_lng: body.restaurant_lng, store_verify_pin: body.store_verify_pin,
        }).catch(swallow('seller:store-profile-adopt'));
        try { c.executionCtx.waitUntil(adopt); } catch { /* ctx 미가용 — promise 는 이미 시작됨 */ }
      } catch { /* graceful */ }
    }

    const newProduct = await db.prepare(
      `SELECT id, seller_id, name, description, price,
              COALESCE(stock, stock_quantity, 0) AS stock,
              COALESCE(thumbnail_url, image_url) AS image_url,
              category, created_at, updated_at
       FROM products WHERE id = ?`
    ).bind(result.meta.last_row_id).first<Record<string, unknown>>();

    // 팔로워에게 새 상품 알림 (인앱 + 카카오)
    if (newProduct) {
      const { notifyFollowers, sendKakaoToFollowers } = await import('../../../lib/notifications');
      const productName = (newProduct as any).name;
      const productId = (newProduct as any).id;
      // 🧭 2026-06-10 (재방문 루프): 이용권(voucher)이면 공구 문구 + 공구 상세 링크 — 단골 알림 전환율 ↑.
      const isVoucherProduct = !!(category && VOUCHER_CATEGORY_SET.has(category));
      const notifTitle = isVoucherProduct ? `🍽️ 단골 매장이 새 공구를 열었어요!` : `🛍️ 새 상품 등록!`;
      const notifLink = isVoucherProduct ? `/pass/${productId}` : `/products/${productId}`;
      notifyFollowers(db, Number(sellerId), isVoucherProduct ? 'new_group_buy' : 'new_product', notifTitle, productName, notifLink).catch(swallow('seller:api:seller-orders'));
      sendKakaoToFollowers(db, Number(sellerId), notifTitle, productName, notifLink, isVoucherProduct ? '공구 보기' : '상품 보기').catch(swallow('seller:api:seller-orders'));
    }

    // 🛡️ 2026-05-16: voucher 카테고리 상품 등록 시 공구 목록 캐시 무효화
    if (category && VOUCHER_CATEGORY_SET.has(category)) {
      const kv = (c.env as Bindings).SESSION_KV;
      invalidateGroupBuyProductsCache(kv).catch(swallow('seller:cache-invalidate'));
      // 🔄 2026-07-01: edge/materialized 피드도 퍼지 → 홈 즉시 반영.
      // 🩸 2026-10-07: **import 부터** waitUntil 로 감싼다 — 종전엔 함수 *안에서만* 걸어서,
      //   응답이 먼저 끝나면 그 import 가 resolve 되기 전에 isolate 가 떠나 퍼지도 materialized
      //   삭제도 조용히 사라졌다(대표 "방금 올렸는데 메인에 안 보이네"). 경위는 인계 문서.
      c.executionCtx?.waitUntil?.(
        import('../../../worker/utils/group-buy-feed-invalidate')
          .then((m) => m.invalidateGroupBuyFeed(c.env as unknown as Parameters<typeof m.invalidateGroupBuyFeed>[0], new URL(c.req.url).origin, (p) => c.executionCtx?.waitUntil?.(p)))
          .catch(swallow('seller:feed-invalidate'))
      );
    }

    if (!forced && newProduct) await stampAgencyProduct(db, c.req.header('Authorization'), c.env.JWT_SECRET, Number((newProduct as any).id), Number(sellerId)); // 🤝 에이전시 좌석이면 그 에이전시 이용권
    return c.json({ success: true, data: newProduct }, 201);
  } catch (error: unknown) {
    console.error('Create seller product error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
}

// ─── PUT /api/seller/products/:id ──────────────────────────────────────────
sellerOrdersRoutes.put('/products/:id', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const productId = c.req.param('id');
    const body = await c.req.json<{
      name?: string;
      description?: string;
      price?: number;
      original_price?: number;
      stock?: number;
      image_url?: string;
      category?: string;
      // 🛡️ 2026-07-02 (쇼핑 전수조사): 상세 설명/상세 이미지 — 이전 PUT 화이트리스트 누락으로 저장 무음 폐기.
      long_description?: string;
      detail_images?: string;
      images?: string | null;  // 🖼️ 2026-09-03 사진 목록 JSON(첫 장=대표)
      live_only_price?: number | null;
      live_price_enabled?: boolean;
      status?: string;
      is_active?: boolean | number;
      // 🍽️ 2026-06-25: 이용권/공구 메타 — 수정 시에도 저장(기존 PUT 화이트리스트 누락으로 식당연락처·이용조건·PIN 등이 조용히 버려져 알림톡 영구 불가였음)
      restaurant_name?: string;
      restaurant_address?: string;
      restaurant_phone?: string;
      voucher_terms?: string;
      voucher_expiry?: string;
      group_buy_target?: number;
      group_buy_deadline?: string;
      store_verify_pin?: string;
      group_buy_tiers?: string | null;
      // 🎯 2026-07-01 (대표 "1인당 결제 최대 한도" 수정 지원): 0=무제한, 1~99.
      max_per_person?: number;
      // 🎯 2026-07-01 (대표 "카카오맵 매장 페이지 연결"): place_url.
      kakao_place_url?: string;
      // 💰 2026-09-05: 소개비(promo%) — 등록 화면에만 있어 한번 정하면 못 바꿨다. POST 와 동일 게이트.
      referral_enabled?: boolean;
      referral_commission_rate?: number;
      life_subcat?: string; // 🏠 2026-10-25 생활 이용권 업종
    }>();

    const db = c.env.DB;

    // 소유권 확인
    const existing = await db.prepare(
      `SELECT id, category FROM products WHERE id = ? AND seller_id = ?`
    ).bind(productId, sellerId).first<{ id: number; category: string | null }>();
    if (!existing) return c.json({ success: false, error: 'Product not found or forbidden' }, 404);

    // 🛡️ 2026-04-29 보안 audit CRITICAL: 입력 검증 — 음수/NaN/Infinity/거대값/잘못된 status 차단.
    if (body.name !== undefined && (typeof body.name !== 'string' || body.name.length === 0 || body.name.length > 200)) {
      return c.json({ success: false, error: '상품명은 1~200자여야 합니다.' }, 400);
    }
    if (body.description !== undefined && (typeof body.description !== 'string' || body.description.length > 10000)) {
      return c.json({ success: false, error: '상품 설명은 10000자 이내여야 합니다.' }, 400);
    }
    const priceErr = body.price === undefined ? null : !Number.isFinite(body.price) || body.price < 0 || body.price > 100_000_000 ? '가격은 0 ~ 1억 범위여야 합니다.' : voucherMinPriceError(canonicalCategory(body.category) ?? existing.category, body.price);
    if (priceErr) return c.json({ success: false, error: priceErr }, 400); // 💸 이용권 최소가 — 수정으로 우회 못 하게
    if (body.original_price !== undefined && body.original_price !== null && (!Number.isFinite(body.original_price) || body.original_price < 0 || body.original_price > 100_000_000)) {
      return c.json({ success: false, error: '정가는 0 ~ 1억 범위여야 합니다.' }, 400);
    }
    if (body.stock !== undefined && (!Number.isFinite(body.stock) || body.stock < 0 || body.stock > 1_000_000)) {
      return c.json({ success: false, error: '재고는 0 ~ 100만 범위여야 합니다.' }, 400);
    }
    if (body.live_only_price !== undefined && body.live_only_price !== null && (!Number.isFinite(body.live_only_price) || body.live_only_price < 0 || body.live_only_price > 100_000_000)) {
      return c.json({ success: false, error: '라이브 전용 가격은 0 ~ 1억 범위여야 합니다.' }, 400);
    }
    const ALLOWED_STATUS = new Set(['ACTIVE', 'SOLD_OUT', 'HIDDEN', 'DELETED']);
    if (body.status !== undefined && !ALLOWED_STATUS.has(body.status)) {
      return c.json({ success: false, error: '유효하지 않은 상태값입니다.' }, 400);
    }

    const fields: string[] = [];
    const values: unknown[] = [];

    if (body.name !== undefined) { fields.push('name = ?'); values.push(body.name); }
    if (body.description !== undefined) { fields.push('description = ?'); values.push(body.description); }
    if (body.price !== undefined) { fields.push('price = ?'); values.push(body.price); }
    if (body.original_price !== undefined) { fields.push('original_price = ?'); values.push(body.original_price); }
    if (body.stock !== undefined) {
      // 🛡️ 2026-04-26 (W1/TD-005): stock_quantity 이중 쓰기 제거 — canonical 'stock' 만 사용.
      // 기존 row 의 stock_quantity 는 SELECT fallback (COALESCE) 로 보호됨.
      // 참조: docs/SCHEMA_DEDUP_PLAN.md
      fields.push('stock = ?');
      values.push(body.stock);
    }
    if (body.image_url !== undefined) {
      fields.push('image_url = ?', 'thumbnail_url = ?');
      values.push(body.image_url, body.image_url);
    }
    if (body.category !== undefined) { fields.push('category = ?'); values.push(canonicalCategory(body.category)); }
    // 🛡️ 2026-07-02 상세 설명/이미지 · 🖼️ 2026-09-03 사진 목록 — 길이·형식 방어(값은 JSON 문자열).
    //   `images` 를 여기 안 넣으면 수정 한 번에 추가 사진이 조용히 사라진다.
    //   📷 2026-12-15: 한도를 넘으면 **조용히 건너뛰지 않고 거절한다.** 종전엔 그 칸만 빼고 나머지를 저장해
    //   "저장됐어요" 가 떴는데 사진은 그대로였다(휴일도 부산점 — 옛 방식 사진 128KB 가 목록에 섞여 10만 자를 넘었다).
    for (const [f, cap] of [['long_description', 50000], ['detail_images', 100000], ['images', 100000]] as const) {
      const v = (body as Record<string, unknown>)[f];
      if (v === undefined || typeof v !== 'string') continue;
      if (v.length > cap) {
        return c.json({ success: false, code: 'FIELD_TOO_LARGE', field: f, error: f === 'long_description'
          ? '상세 설명이 너무 길어요. 줄여서 다시 저장해 주세요.'
          : '사진 목록이 너무 커서 저장하지 못했어요. 예전에 올린 사진을 지우고 다시 올려 주세요.' }, 400);
      }
      fields.push(`${f} = ?`); values.push(v);
    }
    // 🛠️ 2026-09-21: 라이브 전용가 두 컬럼은 라이브 DB 에 없다. 편집 페이지는 `LivePriceSection` 을 렌더하지도
    //   않으면서 폼 기본값으로 이 필드를 **항상** 보내(`null`) UPDATE 에 섞여 들어가 저장이 매번 500 이었다.
    //   라이브커머스는 영구중단이라 되살릴 값이 아니다 — 서버가 쓰지 않는다(읽기는 위 GET 이 흡수).
    if (body.status !== undefined) { fields.push('status = ?'); values.push(body.status); }
    if (body.is_active !== undefined) { fields.push('is_active = ?'); values.push(body.is_active ? 1 : 0); }

    if (fields.length === 0) return c.json({ success: false, error: '수정할 내용이 없습니다.' }, 400);

    fields.push(`updated_at = datetime('now')`);
    values.push(productId, sellerId);

    await db.prepare(
      `UPDATE products SET ${fields.join(', ')} WHERE id = ? AND seller_id = ?`
    ).bind(...values).run();

    // 🍽️ 2026-06-25: 이용권/공구 메타 필드 — 단일 UPDATE 에 합치면 컬럼 부재 시 *전체* 실패라
    //   POST 와 동일하게 별도 fail-soft per-field UPDATE. 보내온 필드만(빈 문자열은 NULL 해제 허용).
    //   소유권은 `AND seller_id = ?` 로 매 쿼리 재확인.
    const mealEditFields = ['restaurant_name', 'restaurant_address', 'restaurant_phone', 'voucher_terms', 'voucher_expiry', 'group_buy_target', 'group_buy_deadline', 'store_verify_pin', 'group_buy_tiers'] as const;
    for (const field of mealEditFields) {
      const val = body[field];
      if (val !== undefined) {
        try { await db.prepare(`UPDATE products SET ${field} = ? WHERE id = ? AND seller_id = ?`).bind(val === '' ? null : val, productId, sellerId).run() } catch { /* column may not exist */ }
      }
    }

    // 🧭 2026-07-02: 주소가 *변경*됐는데 수정 경로엔 lat/lng 필드가 없어 좌표가 옛 주소로 영구
    //   stale 이던 갭 — 새 주소 기준 즉시 재지오코딩(force, waitUntil, fail-soft. 실패 시 기존 좌표 유지).
    if (typeof body.restaurant_address === 'string' && body.restaurant_address.trim() !== '') {
      try {
        c.executionCtx.waitUntil(
          import('../../../worker/cron/restaurant-geocode').then(m =>
            m.geocodeProductNow(c.env as { DB: D1Database; KAKAO_REST_API_KEY?: string }, Number(productId), { force: true })
          ).catch(swallow('seller:product-geocode-edit'))
        );
      } catch { /* executionCtx 미가용 — cron 이 자연 처리 */ }
    }

    // 🎯 2026-07-01 (대표 "1인당 결제 최대 한도" 수정 지원): product_supply_meta.max_per_person.
    //   0/미설정=무제한. 1~99 저장, 0 은 '0' 저장(리더가 무제한 처리 → 해제). 소유권은 위 existing 로 확인됨.
    if (body.max_per_person !== undefined) {
      const mpp = Number(body.max_per_person);
      if (Number.isFinite(mpp) && mpp >= 0 && mpp <= 99) {
        try {
          const { setSupplyMeta } = await import('../../../worker/utils/product-supply-meta');
          await setSupplyMeta(db, Number(productId), { max_per_person: String(Math.floor(mpp)) });
        } catch { /* fail-soft */ }
      }
    }
    // 🎯 2026-07-01 (대표 "카카오맵 매장 페이지 연결"): place_url 수정.
    if (body.kakao_place_url !== undefined) {
      const raw = String(body.kakao_place_url || '').trim();
      const kpu = raw === '' ? '' : normalizeKakaoPlaceUrl(raw);  // 빈값=해제, 유효=저장
      if (raw === '' || kpu) {
        try {
          const { setSupplyMeta } = await import('../../../worker/utils/product-supply-meta');
          await setSupplyMeta(db, Number(productId), { kakao_place_url: kpu || '' });
        } catch { /* fail-soft */ }
      }
    }

    // 💰 2026-09-05 (대표 확정 플로우 — 소개비는 매장이 정한다): 수정 화면에서도 변경 가능하게.
    await applySellerPromoRate(db, productId, sellerId, body)
    await import('../../home-service/api/life-deal-subcat-store').then((m) => m.saveLifeSubcat(db, Number(productId), canonicalCategory(body.category) ?? existing.category, body.life_subcat)).catch(swallow('seller:life-subcat')) // 🏠 업종

    // 🛠️ 2026-09-21: 응답 SELECT 가 라이브에 없는 `image` 컬럼을 읽어 UPDATE 뒤 매번 500 — `seller-product-response.ts`
    const updated = await readSellerProductAfterUpdate(db, productId);

    // 🛡️ 2026-05-16: voucher 카테고리 상품 수정 시 공구 목록 캐시 무효화
    if (updated?.category && VOUCHER_CATEGORY_SET.has(String(updated.category))) {
      const kv = (c.env as Bindings).SESSION_KV;
      invalidateGroupBuyProductsCache(kv).catch(swallow('seller:cache-invalidate'));
      // 🔄 2026-07-01: edge/materialized 피드도 퍼지(어드민 동네딜과 동일) → 홈 즉시 반영.
      import('../../../worker/utils/group-buy-feed-invalidate').then((m) => m.invalidateGroupBuyFeed(c.env as unknown as Parameters<typeof m.invalidateGroupBuyFeed>[0], new URL(c.req.url).origin, (p) => c.executionCtx?.waitUntil?.(p))).catch(swallow('seller:feed-invalidate'));
    }

    return c.json({ success: true, data: updated });
  } catch (error: unknown) {
    console.error('Update seller product error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── DELETE /api/seller/products/:id ───────────────────────────────────────
sellerOrdersRoutes.delete('/products/:id', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const productId = c.req.param('id');
    const db = c.env.DB;

    // 🛡️ 2026-05-15: 진행 중인 공구 상품은 삭제 차단 (참여자 보호)
    //   active 상태 + 참여자 1명 이상이면 거부. 강제 종료/환불 거치도록 안내.
    try {
      const gb = await db.prepare(
        `SELECT category, group_buy_status, group_buy_current FROM products WHERE id = ? AND seller_id = ?`
      ).bind(productId, sellerId).first<{ category: string; group_buy_status: string; group_buy_current: number }>();
      if (gb) {
        if (VOUCHER_CATEGORY_SET.has(gb.category) && gb.group_buy_status === 'active' && (gb.group_buy_current ?? 0) > 0) {
          return c.json({
            success: false,
            error: '진행 중인 공구는 삭제할 수 없습니다. 참여자 환불 후 삭제하세요.',
            code: 'GROUP_BUY_ACTIVE_WITH_PARTICIPANTS'
          }, 409);
        }
      }
    } catch { /* gating best-effort, fall through to soft delete */ }

    // soft delete (status = DELETED)
    // 🛡️ 2026-07-02 (쇼핑 전수조사): status='DELETED' 도 실제로 세팅 — 이전엔 주석과 달리 is_active=0
    //   만 바꿔 status='ACTIVE' 로 잔존 → ① 목록이 삭제/비활성 구분 불가 ② 주문 검증(is_active=1 OR
    //   status='ACTIVE')이 통과해 삭제 상품이 여전히 구매 가능이었음. 이제 목록은 DELETED 만 숨김.
    const result = await db.prepare(
      `UPDATE products SET is_active = 0, status = 'DELETED', updated_at = datetime('now') WHERE id = ? AND seller_id = ?`
    ).bind(productId, sellerId).run();

    if (!result.meta.changes) return c.json({ success: false, error: 'Product not found or forbidden' }, 404);

    // 🛡️ 2026-05-16: 상품 삭제 시 공구 목록 캐시 무효화 (카테고리 모름 → 전체 nuke)
    const kv = (c.env as Bindings).SESSION_KV;
    invalidateGroupBuyProductsCache(kv).catch(swallow('seller:cache-invalidate'));
    // 🔄 2026-07-01: edge/materialized 피드도 퍼지(어드민 동네딜과 동일) → 홈 즉시 반영.
    import('../../../worker/utils/group-buy-feed-invalidate').then((m) => m.invalidateGroupBuyFeed(c.env as unknown as Parameters<typeof m.invalidateGroupBuyFeed>[0], new URL(c.req.url).origin, (p) => c.executionCtx?.waitUntil?.(p))).catch(swallow('seller:feed-invalidate'));

    return c.json({ success: true, message: '상품이 삭제되었습니다.' });
  } catch (error: unknown) {
    console.error('Delete seller product error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── POST /api/seller/products/:id/link-to-stream ──────────────────────────
// body: { stream_id: number | null }  — null이면 연결 해제
sellerOrdersRoutes.post('/products/:id/link-to-stream', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: 'Unauthorized' }, 401);

    const productId = c.req.param('id');
    const body = await c.req.json<{ stream_id: number | null }>();
    const streamId = body.stream_id ?? null;

    const db = c.env.DB;

    // 상품 소유권 확인
    const product = await db.prepare(
      `SELECT id FROM products WHERE id = ? AND seller_id = ?`
    ).bind(productId, sellerId).first();
    if (!product) return c.json({ success: false, error: 'Product not found or forbidden' }, 404);

    // 스트림 소유권 확인 (stream_id가 있는 경우)
    if (streamId !== null) {
      const stream = await db.prepare(
        `SELECT id FROM live_streams WHERE id = ? AND seller_id = ?`
      ).bind(streamId, sellerId).first();
      if (!stream) return c.json({ success: false, error: 'Stream not found or forbidden' }, 404);
    }

    await db.prepare(
      `UPDATE products SET live_stream_id = ?, updated_at = datetime('now') WHERE id = ? AND seller_id = ?`
    ).bind(streamId, productId, sellerId).run();

    return c.json({
      success: true,
      message: streamId ? `스트림 ${streamId}에 상품이 연결되었습니다.` : '스트림 연결이 해제되었습니다.',
    });
  } catch (error: unknown) {
    console.error('Link product to stream error:', error);
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── PUT /api/seller/products/:id/pin — 바우처 인증 PIN 설정 ──────────────
sellerOrdersRoutes.put('/products/:id/pin', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: '로그인 필요' }, 401);

    const db = c.env.DB;
    const productId = c.req.param('id');
    const { pin } = await c.req.json<{ pin: string }>();

    if (!pin || pin.length < 4) return c.json({ success: false, error: 'PIN은 4자리 이상이어야 합니다' }, 400);

    // 소유권 확인
    const product = await db.prepare('SELECT id FROM products WHERE id = ? AND seller_id = ?').bind(productId, sellerId).first();
    if (!product) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404);

    // store_verify_pin 컬럼 존재 보장
    try { await db.prepare("ALTER TABLE products ADD COLUMN store_verify_pin TEXT").run() } catch {}

    await db.prepare("UPDATE products SET store_verify_pin = ?, updated_at = datetime('now') WHERE id = ?").bind(pin, productId).run();

    return c.json({ success: true, message: `PIN이 설정되었습니다: ${pin}` });
  } catch (error: unknown) {
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── POST /api/seller/products/:id/resend-store-link ──────────────────────
// 🛡️ 2026-04-27: Magic Link 재발송 — 사장님이 알림톡 분실/실수로 못 받았을 때.
// rotate=true 시 token 자체를 새로 발급 (이전 link 무효화).
sellerOrdersRoutes.post('/products/:id/resend-store-link', async (c) => {
  try {
    const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET);
    if (!sellerId) return c.json({ success: false, error: '로그인 필요' }, 401);

    const db = c.env.DB;
    const productId = c.req.param('id');
    const body = await c.req.json<{ rotate?: boolean }>().catch(() => ({} as { rotate?: boolean }));
    const rotate = body.rotate === true;

    // 소유권 확인 + 이용권 + 메타 조회
    const product = await db.prepare(
      "SELECT id, name, seller_id, restaurant_name, restaurant_phone, store_owner_token FROM products WHERE id = ? AND seller_id = ? AND category = 'meal_voucher'"
    ).bind(productId, sellerId).first<any>();
    if (!product) return c.json({ success: false, error: '이용권 상품을 찾을 수 없습니다' }, 404);
    if (!product.restaurant_phone) return c.json({ success: false, error: '식당 연락처가 등록되지 않았습니다' }, 400);

    const { generateStoreOwnerToken, sendStoreOwnerAlimtalk } = await import('../../group-buy/api/group-buy.routes');
    let token: string = product.store_owner_token;
    if (!token || rotate) {
      token = generateStoreOwnerToken();
      try { await db.prepare(`UPDATE products SET store_owner_token = ? WHERE id = ?`).bind(token, productId).run(); } catch { /* column may not exist */ }
    }

    const statsUrl = `https://urdeal.kr/store/stats/${productId}?t=${token}`;
    const { getVoucherShortLabel } = await import('../../../shared/constants/voucher-categories');
    await sendStoreOwnerAlimtalk(c.env, product.restaurant_phone, {
      restaurantName: product.restaurant_name || '매장',
      productName: product.name,
      statsUrl,
      categoryLabel: getVoucherShortLabel(product.category as string),
    });

    return c.json({ success: true, message: '사장님께 알림톡이 발송되었습니다', stats_url: statsUrl, rotated: rotate });
  } catch (error: unknown) {
    return c.json({ success: false, error: '요청 처리 중 오류가 발생했습니다' }, 500);
  }
});

// ─── 공구(group-buy) 상태 세션 — 매장이 이용권에 공구 열기/닫기 (2026-07-06 §2-A) ──────────
//   ⚠️ 게이트: platform_settings.gb_engine_enabled==='true' 일 때만 동작(이중 안전 — 클라 GB_ENGINE_ENABLED
//   와 별개). 세션은 product_supply_meta gb_* 키에 저장(gb-session-store). 실제 소비자가/커미션 authoritative
//   적용(consumer 상세·resolver)은 owner-funding 검증 후 별도 슬라이스 — 여기선 상태 저장만.
async function gbEngineOn(db: D1Database): Promise<boolean> {
  const row = await db.prepare("SELECT value FROM platform_settings WHERE key = 'gb_engine_enabled'")
    .first<{ value: string }>().catch(() => null)
  return row?.value === 'true'
}

async function loadOwnedVoucher(c: { req: { header: (k: string) => string | undefined; param: (k: string) => string }; env: { DB: D1Database; JWT_SECRET: string } }) {
  const sellerId = await getSellerIdFromToken(c.req.header('Authorization'), c.env.JWT_SECRET)
  if (!sellerId) return { error: '로그인 필요' as const, status: 401 as const }
  const { isVoucherCategory } = await import('../../../shared/constants/voucher-categories')
  const productId = Number(c.req.param('id'))
  if (!Number.isFinite(productId) || productId <= 0) return { error: '잘못된 상품 ID' as const, status: 400 as const }
  const product = await c.env.DB.prepare('SELECT id, seller_id, price, category FROM products WHERE id = ? AND seller_id = ?')
    .bind(productId, sellerId).first<{ id: number; seller_id: number; price: number; category: string }>()
  if (!product) return { error: '상품을 찾을 수 없습니다' as const, status: 404 as const }
  if (!isVoucherCategory(product.category)) return { error: '공구는 이용권 상품에만 열 수 있습니다' as const, status: 400 as const }
  return { sellerId, productId, product }
}

// GET — 현재 공구 세션 조회
sellerOrdersRoutes.get('/products/:id/group-buy', async (c) => {
  try {
    if (!(await gbEngineOn(c.env.DB))) return c.json({ success: false, error: '공구 엔진이 비활성 상태입니다', code: 'GB_ENGINE_OFF' }, 403)
    const owned = await loadOwnedVoucher(c)
    if ('error' in owned) return c.json({ success: false, error: owned.error }, owned.status)
    const { getGbSession } = await import('../../../worker/utils/gb-session-store')
    const session = await getGbSession(c.env.DB, owned.productId)
    return c.json({ success: true, data: { session, list_price: owned.product.price } })
  } catch { return c.json({ success: false, error: '조회 중 오류가 발생했습니다' }, 500) }
})

// POST — 공구 열기/수정/닫기 (action: 'open' | 'close')
sellerOrdersRoutes.post('/products/:id/group-buy', async (c) => {
  try {
    if (!(await gbEngineOn(c.env.DB))) return c.json({ success: false, error: '공구 엔진이 비활성 상태입니다', code: 'GB_ENGINE_OFF' }, 403)
    const owned = await loadOwnedVoucher(c)
    if ('error' in owned) return c.json({ success: false, error: owned.error }, owned.status)
    const body = await c.req.json<{
      action?: 'open' | 'close'; startAt?: string | null; deadline?: string | null
      target?: number | null; price?: number | null; promoPct?: number | null; linkOnly?: boolean
    }>().catch(() => ({} as Record<string, never>))
    const { validateGbSession } = await import('../../../shared/gb-session')
    const { saveGbSession } = await import('../../../worker/utils/gb-session-store')

    if (body.action === 'close') {
      await saveGbSession(c.env.DB, owned.productId, { mode: 'off' })
      return c.json({ success: true, data: { session: { mode: 'off' } } })
    }
    // open (기본): 즉시 live (예약 시작은 startAt 있으면 scheduled 로)
    const session = {
      mode: (body.startAt && Date.parse(body.startAt) > Date.now() ? 'scheduled' : 'live') as 'scheduled' | 'live',
      startAt: body.startAt ?? null,
      deadline: body.deadline ?? null,
      target: body.target != null && Number.isFinite(Number(body.target)) ? Math.floor(Number(body.target)) : null,
      price: body.price != null && Number.isFinite(Number(body.price)) ? Math.floor(Number(body.price)) : null,
      promoPct: body.promoPct != null && Number.isFinite(Number(body.promoPct)) ? Number(body.promoPct) : null,
      linkOnly: body.linkOnly === true,
    }
    const v = validateGbSession(session, Number(owned.product.price))
    if (!v.ok) return c.json({ success: false, error: v.error }, 400)
    await saveGbSession(c.env.DB, owned.productId, session)
    return c.json({ success: true, data: { session } })
  } catch { return c.json({ success: false, error: '공구 설정 중 오류가 발생했습니다' }, 500) }
})
