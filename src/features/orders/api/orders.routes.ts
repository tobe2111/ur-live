/**
 * Orders API Routes (feature module — complementary routes)
 *
 * 🛡️ 2026-04-22 Dual routing 정리 (배치 112):
 *   GET /, GET /:id, POST / 는 worker/routes/order.routes.ts 의 ordersRouter 가
 *   먼저 마운트되어 우선권을 가짐 → 이 파일의 동일 경로는 dead code 였음 → 삭제.
 *   이 파일은 delivery tracking / 구매확정 / cron 전용으로 축소.
 *
 * Endpoints (unique, non-overlapping with ordersRouter):
 * - GET  /api/orders/:id/tracking          - 실시간 배송 추적
 * - POST /api/orders/:id/confirm           - 구매확정
 * - GET  /api/orders/:id/receipt           - 카드 영수증(2026-12-14)
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { OrderRepository } from '../repositories/OrderRepository';
import { requireAuth, getCurrentUser } from '@/worker/middleware/auth';
import { rateLimit } from '@/worker/middleware/rate-limit';
import { canConfirmPurchase, isPurchaseConfirmed } from '@/shared/purchase-confirm';
import { tossGetPayment } from '@/worker/utils/toss-payments';
import { fetchTrackerDelivery } from '@/worker/utils/tracker-delivery';
import { getTrackerCode, normalizeCourierKey } from '@/worker/utils/courier-codes';

type Bindings = {
  DB: D1Database;
  JWT_SECRET: string;
  FIREBASE_PROJECT_ID: string;
  FIREBASE_PRIVATE_KEY: string;
  FIREBASE_CLIENT_EMAIL: string;
  TRACKER_DELIVERY_CLIENT_ID?: string;
  TRACKER_DELIVERY_CLIENT_SECRET?: string;
  TOSS_SECRET_KEY?: string;
};

export const ordersRoutes = new Hono<{ Bindings: Bindings }>();

/**
 * Helper: map Firebase UID → DB integer user id
 */
async function getUserDbIdFromFirebaseUid(db: D1Database, idOrUid: string): Promise<number | null> {
  // 숫자 ID면 바로 사용 (세션 쿠키 유저)
  const numId = parseInt(idOrUid);
  if (!isNaN(numId) && String(numId) === idOrUid) return numId;
  // Firebase UID로 조회
  const row = await db.prepare('SELECT id FROM users WHERE firebase_uid = ?').bind(idOrUid).first<{ id: number }>();
  return row?.id ?? null;
}

// 🛡️ 2026-04-22 배치 112: GET /, GET /:id, POST / 는 ordersRouter 로 이관 (dead code 제거).

/**
 * GET /api/orders/:id/tracking
 * 실시간 배송 추적 (DeliveryTracker GraphQL)
 * DELIVERY_TRACKER_API_KEY 환경변수가 없으면 빈 이벤트 반환
 */
ordersRoutes.get('/:id/tracking', cors(), requireAuth(), async (c) => {
  const { DB } = c.env;
  const authUser = getCurrentUser(c);
  if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

  const rawId = c.req.param('id') ?? '';
  if (!/^\d+$/.test(rawId)) return c.json({ success: false, error: 'Invalid order ID' }, 400);
  const id = Number(rawId);
  if (isNaN(id)) return c.json({ success: false, error: 'Invalid order ID' }, 400);

  const repository = new OrderRepository(DB);
  const order = await repository.findById(id) as any;
  if (!order) return c.json({ success: false, error: 'Order not found' }, 404);

  // 🔐 2026-11-09: 종전엔 소비자일 때만 소유를 봤다 — 다른 종류 토큰은 아무 주문이나 통과했다.
  if (authUser.type === 'user') {
    const dbUserId = await getUserDbIdFromFirebaseUid(DB, String(authUser.id));
    if (order.user_id !== dbUserId) return c.json({ success: false, error: 'Forbidden' }, 403);
  } else if (authUser.type === 'seller') {
    if (String(order.seller_id) !== String(authUser.id)) return c.json({ success: false, error: 'Forbidden' }, 403);
  } else if (authUser.type !== 'admin') {
    return c.json({ success: false, error: 'Forbidden' }, 403);
  }

  const { courier, tracking_number } = order;
  if (!courier || !tracking_number) {
    return c.json({ success: true, data: { events: [], orderStatus: order.status } });
  }

  // 📦 2026-12-14 추적 호출은 SSOT 하나(worker/utils/tracker-delivery.ts)로 — 여기 따로 있던 클라이언트는
  //   쿼리 모양이 달랐고 자격 없이 불렀다(라이브: "Authorization header is missing.").
  const trackerCode = getTrackerCode(normalizeCourierKey(courier));
  if (!trackerCode) {
    return c.json({ success: true, data: { events: [], orderStatus: order.status, courier, trackingNumber: tracking_number, unsupported: true } });
  }
  const r = await fetchTrackerDelivery(trackerCode, tracking_number, { env: c.env });
  if (!r.ok) {
    return c.json({ success: true, data: { events: [], orderStatus: order.status, courier, trackingNumber: tracking_number, apiError: r.error === 'no_credentials' ? '자동 배송조회 준비 중입니다' : '배송 조회 서비스 연결 실패' } });
  }
  const events = r.progresses.map(p => ({ time: p.time, statusCode: p.status.id, statusName: p.status.text, description: p.description ?? '', location: p.location?.name ?? '' })).reverse();
  return c.json({ success: true, data: { events, lastStatusCode: r.lastProgress?.status.id ?? '', lastStatusName: r.lastProgress?.status.text ?? '', orderStatus: order.status, courier, trackingNumber: tracking_number } });
});

/**
 * GET /api/orders/:id/receipt
 * 🧾 2026-12-14 카드 영수증 — 결제 직후 성공 화면에서만 보이던 영수증을 주문 내역에서 다시 연다.
 * 영수증 주소는 저장하지 않는다(새 컬럼 X) — 누를 때 Toss 결제 조회로 받는다(SSOT helper 호출만).
 */
ordersRoutes.get('/:id/receipt', cors(), rateLimit({ action: 'order_receipt', max: 30, windowSec: 60 }), requireAuth(), async (c) => {
  const { DB } = c.env;
  const authUser = getCurrentUser(c);
  if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);
  const rawId = c.req.param('id') ?? '';
  if (!/^\d+$/.test(rawId)) return c.json({ success: false, error: 'Invalid order ID' }, 400);
  const order = await DB.prepare(
    'SELECT id, user_id, seller_id, toss_payment_key, payment_key, payment_method FROM orders WHERE id = ?'
  ).bind(Number(rawId)).first<{ id: number; user_id: number | null; seller_id: number | null; toss_payment_key: string | null; payment_key: string | null; payment_method: string | null }>();
  if (!order) return c.json({ success: false, error: '주문을 찾을 수 없습니다' }, 404);
  if (authUser.type === 'user') {
    const dbUserId = await getUserDbIdFromFirebaseUid(DB, String(authUser.id));
    if (order.user_id !== dbUserId) return c.json({ success: false, error: 'Forbidden' }, 403);
  } else if (authUser.type === 'seller') {
    if (String(order.seller_id) !== String(authUser.id)) return c.json({ success: false, error: 'Forbidden' }, 403);
  } else if (authUser.type !== 'admin') {
    return c.json({ success: false, error: 'Forbidden' }, 403);
  }
  const key = order.toss_payment_key || order.payment_key;
  if (!key || order.payment_method === 'deal_points') {
    return c.json({ success: false, code: 'NO_CARD_RECEIPT', error: '카드로 결제한 주문만 영수증이 있어요' }, 404);
  }
  if (!c.env.TOSS_SECRET_KEY) return c.json({ success: false, error: '영수증을 불러올 수 없습니다' }, 503);
  const r = await tossGetPayment(key, c.env.TOSS_SECRET_KEY.replace(/^\uFEFF/, '').trim());
  const url = r.success ? r.data.receipt?.url : undefined;
  if (!url || !/^https:\/\//.test(url)) {
    return c.json({ success: false, code: 'RECEIPT_UNAVAILABLE', error: '영수증을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요' }, 502);
  }
  return c.json({ success: true, data: { url } });
});

/**
 * POST /api/orders/:id/confirm
 * 구매확정: 유저가 직접 배송완료 처리 (배송중 상태에서만 가능)
 */
ordersRoutes.post('/:id/confirm', cors(), rateLimit({ action: 'order_confirm', max: 20, windowSec: 60 }), requireAuth(), async (c) => {
  const { DB } = c.env;
  const authUser = getCurrentUser(c);
  if (!authUser) return c.json({ success: false, error: 'Unauthorized' }, 401);

  const rawId = c.req.param('id') ?? '';
  if (!/^\d+$/.test(rawId)) return c.json({ success: false, error: 'Invalid order ID' }, 400);
  const id = Number(rawId);
  if (isNaN(id)) return c.json({ success: false, error: 'Invalid order ID' }, 400);

  const repository = new OrderRepository(DB);
  const order = await repository.findById(id) as any;
  if (!order) return c.json({ success: false, error: 'Order not found' }, 404);

  // 🔐 2026-11-09: 구매확정은 구매자 본인(또는 어드민)만 — 종전엔 소비자가 아닌 토큰이면 소유 확인 없이 통과했다.
  if (authUser.type === 'user') {
    const dbUserId = await getUserDbIdFromFirebaseUid(DB, String(authUser.id));
    if (order.user_id !== dbUserId) return c.json({ success: false, error: 'Forbidden' }, 403);
  } else if (authUser.type !== 'admin') {
    return c.json({ success: false, error: 'Forbidden' }, 403);
  }

  // 📦 2026-12-14 배송완료 ≠ 구매확정(shared/purchase-confirm.ts) — 배송완료(추적이 잡은 것)에서도 확정할 수 있다.
  if (!canConfirmPurchase(order)) {
    return c.json({ success: false, error: isPurchaseConfirmed(order) ? '이미 구매확정된 주문입니다.' : '배송중이거나 배송완료된 주문만 구매확정할 수 있습니다.' }, 400);
  }
  const wasShipping = String(order.status).toUpperCase() === 'SHIPPING';
  // CAS — 같은 버튼 두 번·자동 확정과 겹쳐도 한 번만 바뀐다.
  const upd = wasShipping
    ? await DB.prepare(`
        UPDATE orders
        SET status = 'DELIVERED', delivered_at = COALESCE(delivered_at, datetime('now')),
            settlement_status = 'confirmed', updated_at = datetime('now')
        WHERE id = ? AND status = 'SHIPPING'
      `).bind(id).run()
    : await DB.prepare(`
        UPDATE orders SET settlement_status = 'confirmed', updated_at = datetime('now')
        WHERE id = ? AND status = 'DELIVERED' AND COALESCE(settlement_status, '') NOT IN ('confirmed', 'completed')
      `).bind(id).run();
  if ((upd.meta?.changes ?? 0) === 0) {
    return c.json({ success: true, data: { message: '이미 구매확정된 주문입니다.' } });
  }

  // 셀러 정산 알림
  try {
    const orderInfo = await DB.prepare('SELECT seller_id, total_amount, order_number FROM orders WHERE id = ?').bind(id).first<{ seller_id: number; total_amount: number; order_number: string }>();
    if (orderInfo?.seller_id) {
      const { createDashboardNotification } = await import('../../notifications/api/dashboard-notifications.routes');
      await createDashboardNotification(DB, 'seller', String(orderInfo.seller_id), 'purchase_confirmed',
        '구매 확정', `주문 #${id} 구매 확정 (${orderInfo.total_amount?.toLocaleString()}원) — 정산 가능`, '/seller/settlements');
    }
    // 유저에게 배송 완료 인앱 알림
    if (order.user_id) {
      const { notifyUser } = await import('../../../lib/notifications');
      await notifyUser(DB, String(order.user_id), 'order_status', '\u2705 구매확정이 완료되었습니다.', `주문번호: ${orderInfo?.order_number || id}`, '/my-orders');
    }
  } catch {} // fire and forget

  return c.json({ success: true, data: { message: '구매확정이 완료되었습니다.' } });
});

// 📦 2026-12-14 `POST /internal/auto-confirm` · `/internal/sync-deliveries` 삭제 — 부르는 곳이 없었고(cron 은
//   scheduled-cleanup → shipping-auto-confirm.ts · shipping-sync.ts), 옛 규칙(확정 = 배송완료)과 자격 없는 추적을 그대로 들고 있었다.

export default ordersRoutes;
