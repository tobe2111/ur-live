/**
 * 반품/환불 API Routes
 *
 * User endpoints:  (📦 2026-12-14 교환·준비중 취소 요청은 request_type — `return-kind.ts`/`return-kind.routes.ts`)
 *   POST /request         - 반품·교환 신청 (body.request_type='exchange' + exchange_option)
 *   GET  /my              - 내 반품 내역
 *   PUT  /:id/shipping    - 반품 배송 정보 등록
 *
 * Seller endpoints:
 *   GET  /seller          - 셀러 반품 목록
 *   PUT  /:id/approve     - 반품 승인
 *   PUT  /:id/reject      - 반품 거부
 *   PUT  /:id/inspect     - 검수 완료
 *   PUT  /:id/refund      - 환불 처리
 */

import { Hono } from 'hono';
import { adminRbacMiddleware } from '@/worker/middleware/admin-rbac'
import { requireAuth, requireUser, getCurrentUser } from '@/worker/middleware/auth';
import { rateLimit } from '@/worker/middleware/rate-limit';
import type { Env } from '@/worker/types/env';
import { tossCancelPayment } from '@/worker/utils/toss-payments';
import { splitPartialRefund } from '@/features/group-buy/api/partial-deal';
import { createDashboardNotification } from '@/features/notifications/api/dashboard-notifications.routes';
import { swallow } from '@/worker/utils/swallow';
import { intParam } from '@/shared/pagination'
import { parsePickup, isEmptyPickup, canRequestReturn } from '../../../shared/pickup'; import { isPurchaseConfirmed } from '../../../shared/purchase-confirm'; import { ensureReturnKindTable, getReturnKind, setReturnKind, OPEN_RETURN_SQL, RETURN_KIND_COLUMNS } from './return-kind'; import { normalizeRequestType, requestTypeName } from '../../../shared/return-request';
import { getSupplyMeta } from '../../../worker/utils/product-supply-meta';
import { orderHasGiftedVoucher, GIFTED_REFUND_BLOCKED, orderHasPendingGift, GIFT_PENDING_REFUND_BLOCKED } from '../../../worker/utils/voucher-gift'; // 🎁 2026-10-11 "받은 뒤엔 환불 막기"(대표 결정) — 선물로 넘긴 이용권 주문은 환불 요청 불가
const returnsRoutes = new Hono<{ Bindings: Env }>();
// 🔐 2026-11-25: 어드민이 대신 처리하는 네 경로에 역할 검사 — `/api/admin/*` 밖이라 조회 전용(viewer)도 환불을 실행할 수 있었다. 어드민 토큰이 아닌 요청은 그대로 통과(정책 `shared/admin-roles.ts`).
for (const p of ['/:id/approve', '/:id/reject', '/:id/inspect', '/:id/refund']) returnsRoutes.use(p, adminRbacMiddleware())
// 🛡️ 2026-05-13: redundant cors() 제거 — 전역 cors 가 처리.

// ── Auto-create table ────────────────────────────────────────────────────────

async function ensureTable(DB: D1Database) {
  if (_done_ensureTable.has(DB)) return
  _done_ensureTable.add(DB)
  try {
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS returns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        order_number TEXT NOT NULL,
        user_id TEXT NOT NULL,
        seller_id INTEGER,
        status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected','shipped','received','inspected','refunded','cancelled')),
        reason TEXT NOT NULL,
        detail_reason TEXT,
        return_shipping_company TEXT,
        return_tracking_number TEXT,
        inspection_result TEXT CHECK (inspection_result IN ('approved','rejected')),
        inspection_notes TEXT,
        refund_amount INTEGER NOT NULL DEFAULT 0,
        refund_method TEXT DEFAULT 'original',
        requested_at DATETIME DEFAULT (datetime('now')),
        approved_at DATETIME,
        shipped_at DATETIME,
        received_at DATETIME,
        inspected_at DATETIME,
        refunded_at DATETIME,
        FOREIGN KEY (order_id) REFERENCES orders(id)
      )
    `).run();
  } catch { /* already exists */ }
  await ensureReturnKindTable(DB) // 📦 2026-12-14 신청 종류 옆 표
  try { await DB.prepare('CREATE INDEX IF NOT EXISTS idx_returns_order ON returns(order_id)').run(); } catch { /* */ }
  try {
    await DB.prepare('CREATE INDEX IF NOT EXISTS idx_returns_user ON returns(user_id)').run();
  } catch { /* */ }
  try {
    await DB.prepare('CREATE INDEX IF NOT EXISTS idx_returns_seller ON returns(seller_id, status)').run();
  } catch { /* */ }
}

// ═══════════════════════════════════════════════════════════════════════════════
// User Endpoints
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * POST /request — 반품 신청
 * Body: { order_id, reason, detail_reason? }
 */
returnsRoutes.post('/request', rateLimit({ action: 'return_request', max: 10, windowSec: 3600 }), requireUser(), async (c) => {
  const user = getCurrentUser(c);
  if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401);

  const { DB } = c.env;
  await ensureTable(DB);

  const body = await c.req.json<{
    order_id: number;
    reason: string;
    detail_reason?: string; request_type?: string; exchange_option?: string;
  }>();
  const reqType = normalizeRequestType(body.request_type) === 'exchange' ? 'exchange' : 'return' // 취소 요청은 /cancel-request 로만
  if (!body.order_id || !body.reason) {
    return c.json({ success: false, error: '주문 ID와 반품 사유는 필수입니다' }, 400);
  }

  // 1. 주문 조회 + 소유자 확인
  const order = await DB.prepare(
    'SELECT id, order_number, user_id, seller_id, status, total_amount, delivered_at, settlement_status FROM orders WHERE id = ?'
  ).bind(body.order_id).first<{
    id: number; settlement_status?: string | null;
    order_number: string;
    user_id: string;
    seller_id: number | null;
    status: string;
    total_amount: number | null;
    delivered_at: string | null;
  }>();

  if (!order) return c.json({ success: false, error: '주문을 찾을 수 없습니다' }, 404);

  if (String(order.user_id) !== String(user.id)) {
    return c.json({ success: false, error: '본인의 주문만 반품 신청할 수 있습니다' }, 403);
  }

  // 2·3. 접수 자격 — 🔴 2026-08-01 (체크리스트 C8): **픽업 주문은 `DELIVERED` 에 도달하지 않는다.**
  //   결제 후 매장에서 QR 로 소각될 뿐이라, 기존 배송 전제 게이트에서는 소비자가 **반품을 올릴 입구가
  //   아예 없었다** — 문제가 생겨도 말할 방법이 없다는 뜻이다.
  //   ⚠️ 여기서 여는 건 **접수 자격**뿐이고 **환불액이 아니다**(그건 세션 ④-b 보관구분 정책).
  //      받아줄지·얼마를 줄지는 운영자/어드민이 판단한다 — **돈은 이 분기 밖에서 움직인다.**
  //   판정은 순수함수(`canRequestReturn`)가 갖는다 — 라우트 안에 있으면 D1 없이는 못 돈다.
  //   ⚠️ 주문에는 `product_id` 가 없다 — **품목(order_items)** 에 있다. 한 건이라도 픽업이면 픽업 주문으로 본다.
  const itemRows = await DB.prepare('SELECT product_id FROM order_items WHERE order_id = ?')
    .bind(order.id).all<{ product_id: number | null }>().catch(() => ({ results: [] as Array<{ product_id: number | null }> }));
  const pids = (itemRows.results || []).map((r) => Number(r.product_id)).filter((n) => Number.isFinite(n) && n > 0);
  const metaMap = pids.length ? await getSupplyMeta(DB, pids).catch(() => null) : null;
  const pickups = pids.map((id) => parsePickup(metaMap?.get(id) ?? null)).filter((p) => !isEmptyPickup(p));
  const isPickup = pickups.length > 0;
  // 기준일: 픽업일 중 **가장 이른 것**(여러 품목이면 먼저 오는 날이 기준). 없으면 창 검사를 건너뛴다.
  const basisIso = isPickup
    ? (pickups.map((p) => p.date).filter(Boolean).sort()[0] ?? null)
    : (order.delivered_at || null);
  // 🎟️ 2026-10-01 이용권 주문 = 발급된 `vouchers` 로 센다(실패 시 undefined → 종전 판정).
  const vRow = await DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END) AS unused FROM vouchers WHERE order_id = ?").bind(order.id).first<{ total: number | null; unused: number | null }>().catch(() => null);
  const voucher = Number(vRow?.total) > 0 ? { total: Number(vRow?.total), unused: Number(vRow?.unused) || 0 } : undefined;
  const elig = canRequestReturn({ status: String(order.status || ''), isPickup, basisIso, nowMs: Date.now(), voucher, purchaseConfirmed: isPurchaseConfirmed(order) });
  if (!elig.ok) return c.json({ success: false, error: elig.error }, 400);
  if (voucher && await orderHasGiftedVoucher(DB, order.id)) return c.json({ success: false, error: GIFTED_REFUND_BLOCKED, code: 'GIFTED' }, 400); if (voucher && await orderHasPendingGift(DB, order.id)) return c.json({ success: false, error: GIFT_PENDING_REFUND_BLOCKED, code: 'GIFT_PENDING' }, 409); // 🎁 2026-10-12 선물 중이면 먼저 회수

  // 4. 중복 신청 확인
  const existing = await DB.prepare(`SELECT r.id FROM returns r WHERE r.order_id = ? AND ${OPEN_RETURN_SQL}`).bind(body.order_id).first();

  if (existing) {
    return c.json({ success: false, error: '이미 반품 신청이 진행 중입니다' }, 400);
  }

  // 5. 반품 생성
  const refundAmount = order.total_amount ?? 0;

  const result = await DB.prepare(`
    INSERT INTO returns (order_id, order_number, user_id, seller_id, status, reason, detail_reason, refund_amount)
    VALUES (?, ?, ?, ?, 'requested', ?, ?, ?)
  `).bind(
    body.order_id,
    order.order_number,
    String(user.id),
    order.seller_id,
    body.reason,
    body.detail_reason ?? null,
    refundAmount
  ).run();

  // 5. 반품 신청 → 어드민 + 셀러 알림
  await setReturnKind(DB, Number(result.meta.last_row_id), reqType, body.exchange_option);
  createDashboardNotification(DB, 'admin', null, 'return_request', `${requestTypeName(reqType)} 신청`, `주문: ${order.order_number}`, '/admin/orders').catch(swallow('returns:api:returns'));
  if (order.seller_id) {
    createDashboardNotification(DB, 'seller', String(order.seller_id), 'return_request', `${requestTypeName(reqType)} 신청 접수`, `주문: ${order.order_number}`, '/seller/orders').catch(swallow('returns:api:returns'));
  }

  return c.json({
    success: true,
    message: `${requestTypeName(reqType)} 신청이 완료되었습니다`,
    data: { id: result.meta.last_row_id },
  });
});

/**
 * GET /my — 내 반품 내역
 */
returnsRoutes.get('/my', requireUser(), async (c) => {
  const user = getCurrentUser(c);
  if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401);

  const { DB } = c.env;
  await ensureTable(DB);

  const returns = await DB.prepare(`
    SELECT r.*, o.total_amount as order_total, o.status as order_status, ${RETURN_KIND_COLUMNS}
    FROM returns r
    LEFT JOIN orders o ON r.order_id = o.id LEFT JOIN return_request_meta m ON m.return_id = r.id
    WHERE r.user_id = ?
    ORDER BY r.requested_at DESC
  `).bind(String(user.id)).all();

  return c.json({ success: true, data: returns.results ?? [] });
});

/**
 * PUT /:id/shipping — 반품 배송 정보 등록
 * Body: { tracking_number, shipping_company }
 */
returnsRoutes.put('/:id/shipping', rateLimit({ action: 'return_shipping', max: 30, windowSec: 3600 }), requireUser(), async (c) => {
  const user = getCurrentUser(c);
  if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401);

  const { DB } = c.env;
  await ensureTable(DB);

  const returnId = c.req.param('id');
  const body = await c.req.json<{
    tracking_number: string;
    shipping_company: string;
  }>();

  if (!body.tracking_number || !body.shipping_company) {
    return c.json({ success: false, error: '택배사와 송장번호는 필수입니다' }, 400);
  }

  // 반품 조회 + 소유자 확인
  const returnRecord = await DB.prepare(
    'SELECT id, user_id, status, order_id FROM returns WHERE id = ?'
  ).bind(returnId).first<{ id: number; user_id: string; status: string; order_id: number | null }>();

  if (!returnRecord) {
    return c.json({ success: false, error: '반품 내역을 찾을 수 없습니다' }, 404);
  }

  if (String(returnRecord.user_id) !== String(user.id)) {
    return c.json({ success: false, error: '본인의 반품만 수정할 수 있습니다' }, 403);
  }

  if (returnRecord.status !== 'approved') {
    return c.json({ success: false, error: '승인된 반품만 배송 정보를 등록할 수 있습니다' }, 400);
  }

  // 🛡️ 2026-05-25 (migration 0279): 택배사 표준화 + tracker.delivery 자동 추적 가능하도록 정규화
  const { normalizeCourierKey } = await import('../../../worker/utils/courier-codes')
  const cleanedTracking = String(body.tracking_number || '').replace(/\s+/g, '')
  const carrierKey = normalizeCourierKey(body.shipping_company)
  // return_shipping_company 에는 원본 (or 정규화 키) 저장. 향후 schema 확장 시 별도 carrier_code 컬럼 분리.
  const shippingCompany = carrierKey || String(body.shipping_company || '').trim()

  await DB.prepare(`
    UPDATE returns
    SET return_shipping_company = ?, return_tracking_number = ?, status = 'shipped', shipped_at = datetime('now')
    WHERE id = ?
  `).bind(shippingCompany, cleanedTracking, returnId).run();

  // shipping_tracking_events audit (best-effort) — 반품 회수 송장도 추적 가능하도록.
  if (carrierKey) {
    try {
      await DB.prepare(
        `INSERT INTO shipping_tracking_events (order_id, carrier_code, tracking_number, status, status_text, source)
         VALUES (?, ?, ?, 'pending', '반품 회수 송장 등록', 'manual')`,
      ).bind(returnRecord.order_id ?? 0, carrierKey, cleanedTracking, ).run().catch(swallow('returns'))
    } catch { /* ignore */ }
  }

  return c.json({ success: true, message: '반품 배송 정보가 등록되었습니다' });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Seller Endpoints
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /seller — 셀러 반품 목록
 */
// ============================================================
// 🛡️ 2026-05-25: 어드민 반품 검수 — GET /api/returns/admin
// status / 사용자 / 셀러 필터. 최근 200건.
// ============================================================
returnsRoutes.get('/admin', requireAuth(), async (c) => {
  const user = getCurrentUser(c);
  if (!user) return c.json({ success: false, error: '로그인 필요' }, 401);
  // 어드민 권한 검사 — user.type='admin' 또는 admin_token
  if (user.type !== 'admin') {
    return c.json({ success: false, error: '어드민만 접근 가능합니다' }, 403);
  }
  const { DB } = c.env;
  await ensureTable(DB);

  const status = String(c.req.query('status') || '').trim();
  const limit = Math.max(10, Math.min(200, intParam(c.req.query('limit'), 50)));
  const statusFilter = ['requested','approved','rejected','shipped','received','inspected','refunded','cancelled'].includes(status)
    ? ' AND r.status = ?'
    : '';
  const params: any[] = [];
  if (statusFilter) params.push(status);
  params.push(limit);

  const result = await DB.prepare(`
    SELECT r.*,
           o.order_number, o.total_amount AS order_total, o.status AS order_status,
           u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
           s.business_name AS seller_name, ${RETURN_KIND_COLUMNS}
    FROM returns r
    LEFT JOIN orders o ON r.order_id = o.id LEFT JOIN return_request_meta m ON m.return_id = r.id
    LEFT JOIN users u ON r.user_id = u.id
    LEFT JOIN sellers s ON r.seller_id = s.id
    WHERE 1=1 ${statusFilter}
    ORDER BY r.requested_at DESC
    LIMIT ?
  `).bind(...params).all().catch(() => ({ results: [] as any[] }));

  // status 별 카운트 — 어드민 대시보드용
  const counts = await DB.prepare(`
    SELECT status, COUNT(*) AS cnt FROM returns GROUP BY status
  `).all<{ status: string; cnt: number }>().catch(() => ({ results: [] as any[] }));
  const countsMap: Record<string, number> = {};
  for (const row of (counts.results || [])) countsMap[row.status] = row.cnt;

  return c.json({ success: true, data: result.results ?? [], counts: countsMap });
});

returnsRoutes.get('/seller', requireAuth(), async (c) => {
  const user = getCurrentUser(c);
  if (!user || user.type !== 'seller') return c.json({ success: false, error: 'forbidden' }, 403);

  const { DB } = c.env;
  await ensureTable(DB);

  const sellerId = Number(user.id);

  const returns = await DB.prepare(`
    SELECT r.*, o.total_amount as order_total, o.status as order_status,
           o.shipping_name, o.shipping_phone, o.shipping_address, ${RETURN_KIND_COLUMNS}
    FROM returns r
    LEFT JOIN orders o ON r.order_id = o.id LEFT JOIN return_request_meta m ON m.return_id = r.id
    WHERE r.seller_id = ?
    ORDER BY r.requested_at DESC
  `).bind(sellerId).all();

  return c.json({ success: true, data: returns.results ?? [] });
});

/**
 * PUT /:id/approve — 반품 승인
 */
returnsRoutes.put('/:id/approve', rateLimit({ action: 'return_approve', max: 60, windowSec: 60 }), requireAuth(), async (c) => {
  const user = getCurrentUser(c);
  // 🏁 2026-06-12 (전수조사 🔴 — AdminReturnsPage 4버튼 전부 403 이던 갭): 어드민도 처리 허용.
  //   어드민은 소유권 검사 면제(전 셀러 반품 검수), 셀러는 기존대로 본인 건만.
  if (!user || (user.type !== 'seller' && user.type !== 'admin')) return c.json({ success: false, error: 'forbidden' }, 403);
  const isAdminActor = user.type === 'admin';
  const sellerId = Number(user.id);

  const { DB } = c.env;
  await ensureTable(DB);

  const returnId = c.req.param('id');

  const returnRecord = await DB.prepare(
    'SELECT id, seller_id, status, user_id FROM returns WHERE id = ?'
  ).bind(returnId).first<{ id: number; seller_id: number | null; status: string; user_id: string | number | null }>();

  if (!returnRecord) {
    return c.json({ success: false, error: '반품 내역을 찾을 수 없습니다' }, 404);
  }

  if (!isAdminActor && returnRecord.seller_id !== sellerId) {
    return c.json({ success: false, error: 'forbidden' }, 403);
  }

  if (returnRecord.status !== 'requested') {
    return c.json({ success: false, error: '요청 상태의 반품만 승인할 수 있습니다' }, 400);
  }
  const kind = (await getReturnKind(DB, returnId!)).request_type; if (kind === 'cancel') return c.json({ success: false, error: "취소 요청은 '취소 승인'으로 처리해 주세요(승인 즉시 환불)", code: 'USE_APPROVE_CANCEL' }, 400);
  await DB.prepare(`UPDATE returns SET status = 'approved', approved_at = datetime('now') WHERE id = ?`).bind(returnId).run();

  // 🛡️ 2026-07-01: 반품 승인 → 구매자 인앱 알림(이전엔 status UPDATE 만, 구매자 무통보).
  try {
    const { notifyUser } = await import('../../../lib/notifications');
    if (returnRecord.user_id != null) {
      notifyUser(DB, String(returnRecord.user_id), 'return_approved', `${requestTypeName(kind)} 승인`, kind === 'exchange' ? '요청하신 교환이 승인되었습니다. 회수 송장을 등록해 주세요.' : '요청하신 반품이 승인되었습니다. 환불이 진행됩니다.', '/my-returns').catch(swallow('returns:notify-approved'));
    }
  } catch {}

  return c.json({ success: true, message: '반품이 승인되었습니다' });
});

/**
 * PUT /:id/reject — 반품 거부
 * Body: { rejection_reason }
 */
returnsRoutes.put('/:id/reject', rateLimit({ action: 'return_reject', max: 60, windowSec: 60 }), requireAuth(), async (c) => {
  const user = getCurrentUser(c);
  // 🏁 2026-06-12 (전수조사 🔴 — AdminReturnsPage 4버튼 전부 403 이던 갭): 어드민도 처리 허용.
  //   어드민은 소유권 검사 면제(전 셀러 반품 검수), 셀러는 기존대로 본인 건만.
  if (!user || (user.type !== 'seller' && user.type !== 'admin')) return c.json({ success: false, error: 'forbidden' }, 403);
  const isAdminActor = user.type === 'admin';
  const sellerId = Number(user.id);

  const { DB } = c.env;
  await ensureTable(DB);

  const returnId = c.req.param('id');
  // 🏁 2026-06-12 (전수조사): AdminReturnsPage 는 {reason} 으로 보냄 — 양쪽 키 허용 (사유 유실 방지).
  const bodyRaw = await c.req.json<{ rejection_reason?: string; reason?: string }>().catch(() => ({} as { rejection_reason?: string; reason?: string }));
  const body = { rejection_reason: bodyRaw.rejection_reason ?? bodyRaw.reason };

  const returnRecord = await DB.prepare(
    'SELECT id, seller_id, status, user_id FROM returns WHERE id = ?'
  ).bind(returnId).first<{ id: number; seller_id: number | null; status: string; user_id: string | number | null }>();

  if (!returnRecord) {
    return c.json({ success: false, error: '반품 내역을 찾을 수 없습니다' }, 404);
  }

  if (!isAdminActor && returnRecord.seller_id !== sellerId) {
    return c.json({ success: false, error: 'forbidden' }, 403);
  }

  if (returnRecord.status !== 'requested') {
    return c.json({ success: false, error: '요청 상태의 반품만 거부할 수 있습니다' }, 400);
  }

  const rejectionReason = body.rejection_reason ?? '셀러 거부';
  await DB.prepare(`
    UPDATE returns SET status = 'rejected', inspection_notes = ? WHERE id = ?
  `).bind(rejectionReason, returnId).run();

  // 🛡️ 2026-07-01: 반품 거절 → 구매자 인앱 알림(이전엔 status UPDATE 만, 구매자 무통보).
  try {
    const { notifyUser } = await import('../../../lib/notifications');
    if (returnRecord.user_id != null) {
      notifyUser(DB, String(returnRecord.user_id), 'return_rejected', '반품 거절', `요청하신 반품이 거절되었습니다. 사유: ${rejectionReason}`, '/my-returns').catch(swallow('returns:notify-rejected'));
    }
  } catch {}

  return c.json({ success: true, message: '반품이 거부되었습니다' });
});

/**
 * PUT /:id/inspect — 검수 완료
 * Body: { inspection_result: 'approved'|'rejected', inspection_notes? }
 */
returnsRoutes.put('/:id/inspect', rateLimit({ action: 'return_inspect', max: 60, windowSec: 60 }), requireAuth(), async (c) => {
  const user = getCurrentUser(c);
  // 🏁 2026-06-12 (전수조사 🔴 — AdminReturnsPage 4버튼 전부 403 이던 갭): 어드민도 처리 허용.
  //   어드민은 소유권 검사 면제(전 셀러 반품 검수), 셀러는 기존대로 본인 건만.
  if (!user || (user.type !== 'seller' && user.type !== 'admin')) return c.json({ success: false, error: 'forbidden' }, 403);
  const isAdminActor = user.type === 'admin';
  const sellerId = Number(user.id);

  const { DB } = c.env;
  await ensureTable(DB);

  const returnId = c.req.param('id');
  const body = await c.req.json<{
    inspection_result: 'approved' | 'rejected';
    inspection_notes?: string;
  }>();

  if (!body.inspection_result || !['approved', 'rejected'].includes(body.inspection_result)) {
    return c.json({ success: false, error: '검수 결과는 approved 또는 rejected여야 합니다' }, 400);
  }

  const returnRecord = await DB.prepare(
    'SELECT id, seller_id, status FROM returns WHERE id = ?'
  ).bind(returnId).first<{ id: number; seller_id: number | null; status: string }>();

  if (!returnRecord) {
    return c.json({ success: false, error: '반품 내역을 찾을 수 없습니다' }, 404);
  }

  if (!isAdminActor && returnRecord.seller_id !== sellerId) {
    return c.json({ success: false, error: 'forbidden' }, 403);
  }

  if (!['shipped', 'received'].includes(returnRecord.status)) {
    return c.json({ success: false, error: '배송/수령된 반품만 검수할 수 있습니다' }, 400);
  }

  const newStatus = body.inspection_result === 'approved' ? 'inspected' : 'rejected';

  await DB.prepare(`
    UPDATE returns
    SET status = ?, inspection_result = ?, inspection_notes = ?, inspected_at = datetime('now')
    WHERE id = ?
  `).bind(newStatus, body.inspection_result, body.inspection_notes ?? null, returnId).run();

  return c.json({
    success: true,
    message: body.inspection_result === 'approved' ? '검수 승인되었습니다. 환불을 진행해주세요.' : '검수 반려되었습니다',
  });
});

/**
 * PUT /:id/refund — 환불 처리
 * Calls tossCancelPayment, restores stock, updates status
 */
returnsRoutes.put('/:id/refund', rateLimit({ action: 'refund', max: 3, windowSec: 3600 }), requireAuth(), async (c) => {
  const user = getCurrentUser(c);
  // 🏁 2026-06-12 (전수조사 🔴 — AdminReturnsPage 4버튼 전부 403 이던 갭): 어드민도 처리 허용.
  //   어드민은 소유권 검사 면제(전 셀러 반품 검수), 셀러는 기존대로 본인 건만.
  if (!user || (user.type !== 'seller' && user.type !== 'admin')) return c.json({ success: false, error: 'forbidden' }, 403);
  const isAdminActor = user.type === 'admin';
  const sellerId = Number(user.id);

  const { DB } = c.env;
  await ensureTable(DB);

  const returnId = c.req.param('id');

  const returnRecord = await DB.prepare(
    'SELECT id, order_id, user_id, seller_id, status, refund_amount, reason FROM returns WHERE id = ?'
  ).bind(returnId).first<{
    id: number; order_id: number; user_id: string; seller_id: number | null; status: string; refund_amount: number; reason: string;
  }>();

  if (!returnRecord) {
    return c.json({ success: false, error: '반품 내역을 찾을 수 없습니다' }, 404);
  }

  if (!isAdminActor && returnRecord.seller_id !== sellerId) {
    return c.json({ success: false, error: 'forbidden' }, 403);
  }

  if (returnRecord.status !== 'inspected') {
    return c.json({ success: false, error: '검수 완료된 반품만 환불 처리할 수 있습니다' }, 400);
  }
  if ((await getReturnKind(DB, returnId!)).request_type !== 'return') return c.json({ success: false, error: '교환·취소 요청은 이 버튼으로 환불하지 않습니다(교환은 새 상품 발송).', code: 'NOT_A_RETURN' }, 400); // 📦 2026-12-14

  // ── Voucher used-state check ──
  // 이용권 등 이미 사용된 바우처가 포함된 주문은 환불 불가
  try {
    const usedVouchers = await DB.prepare(
      "SELECT COUNT(*) as n FROM vouchers WHERE order_id = ? AND status = 'used'"
    ).bind(returnRecord.order_id).first<{ n: number }>();

    if (usedVouchers && usedVouchers.n > 0) {
      return c.json({
        success: false,
        error: `이미 사용된 이용권이 ${usedVouchers.n}개 있어 환불할 수 없습니다. 고객센터에 문의해주세요.`,
      }, 400);
    }
  } catch { /* vouchers table may not exist */ }

  // 1. 주문에서 payment_key 조회
  const order = await DB.prepare(
    'SELECT id, toss_payment_key, payment_key, total_amount, payment_method, user_id, order_number, status, refunded_amount FROM orders WHERE id = ?'
  ).bind(returnRecord.order_id).first<{
    id: number;
    toss_payment_key: string | null;
    payment_key: string | null;
    total_amount: number | null;
    payment_method: string | null;
    user_id: string | number | null;
    order_number: string | null; status: string | null; refunded_amount: number | null;
  }>();

  if (!order) {
    return c.json({ success: false, error: '주문을 찾을 수 없습니다' }, 404);
  }

  const paymentKey = order.toss_payment_key || order.payment_key;
  const orderAmount = order.total_amount || 0;

  // 💸 2026-11-25 — 돈이 움직이기 **전에** 셋을 한다: ① 이미 환불·취소된 주문이면 또 주지 않는다 ② 남은 금액(총액 − 이미 환불)을 넘지 않는다 ③ 반품 건을 선점한다. 종전엔 딜 환급이 선점보다 먼저라 같은 딜이 두 번 나갔다(셀러 환불 뒤 반품 처리 · 동시 두 번).
  if (['REFUNDED', 'CANCELLED'].includes(String(order.status))) { await DB.prepare(`UPDATE returns SET status = 'refunded', refunded_at = datetime('now') WHERE id = ? AND status = 'inspected'`).bind(returnId).run(); return c.json({ success: true, message: '이미 환불 처리된 주문입니다' }) }
  if (returnRecord.refund_amount > orderAmount - Number(order.refunded_amount ?? 0)) return c.json({ success: false, error: '환불 금액이 남은 주문 금액을 초과합니다' }, 400); const claimed = await DB.prepare(`UPDATE returns SET status = 'refunded', refunded_at = datetime('now') WHERE id = ? AND status = 'inspected'`).bind(returnId).run(); if ((claimed.meta?.changes ?? 0) === 0) return c.json({ success: false, error: '이미 처리 중인 반품입니다', code: 'RETURN_ALREADY_CLAIMED' }, 409);

  // 🏁 2026-06-12 (전수조사 🔴 G4): 딜(deal_points) 결제 주문의 반품 환불 시 딜 미환급이던 갭 —
  //   cancel 경로(order.routes:624 패턴)와 동일하게 환급 + 장부 기록. Toss 키 없고 딜 결제면 이 분기가 실환불.
  if (!paymentKey && order.payment_method === 'deal_points' && (returnRecord.refund_amount || 0) > 0 && order.user_id != null) {
    // 💸 2026-07-05 버킷: 원거래 무상 차감분 우선 무상 복원 (refundDealPoints SSOT).
    const { refundDealPoints } = await import('../../../worker/utils/point-buckets');
    await refundDealPoints(DB, {
      userId: String(order.user_id),
      amount: returnRecord.refund_amount,
      ref: [order.order_number || null, String(returnRecord.order_id)],
      type: 'refund',
      description: `[반품 환불] ${order.order_number || returnRecord.order_id}`,
    });
  }

  // 💸 2026-09-04: 환불액을 카드 몫과 딜 몫으로 나눈다(부분결제 주문은 카드 승인액이 총액보다 적다) — `partial-deal.ts` SSOT.
  const dealRow = paymentKey && order.user_id != null
    ? await DB.prepare('SELECT deal_used FROM orders WHERE id = ?')
        .bind(returnRecord.order_id).first<{ deal_used: number | null }>().catch(() => null)
    : null;
  const refundSplit = splitPartialRefund({
    remainingDeal: Number(dealRow?.deal_used ?? 0),
    refundAmount: Number(returnRecord.refund_amount) || 0,
    orderTotal: Number(orderAmount) || 0,
  });

  // 2. Toss 결제 취소 (payment_key가 있는 경우만). 카드 몫이 0 이면 호출하지 않는다(딜로만 돌려준다).
  if (paymentKey && refundSplit.card > 0) {
    const cancelResult = await tossCancelPayment(
      paymentKey,
      c.env.TOSS_SECRET_KEY,
      `반품 환불: ${returnRecord.reason}`,
      refundSplit.card,
    );

    if (!cancelResult.success) { await DB.prepare(`UPDATE returns SET status = 'inspected', refunded_at = NULL WHERE id = ? AND status = 'refunded'`).bind(returnId).run().catch(() => null) // 선점을 되돌린다(돈이 안 나갔다)
      return c.json({
        success: false,
        error: `환불 처리 실패: ${'message' in cancelResult ? cancelResult.message : '알 수 없는 오류'}`,
      }, 500);
    }
  }

  // 4. 주문 상태 업데이트 (state machine CAS) — 이미 REFUNDED인 경우 false
  //    중복 승인 시 이중 복구/이중 환불을 차단하기 위해 transition 성공 시에만 재고 복구.
  await DB.prepare('UPDATE orders SET refunded_amount = MIN(COALESCE(total_amount, 0), COALESCE(refunded_amount, 0) + ?) WHERE id = ?').bind(Number(returnRecord.refund_amount) || 0, returnRecord.order_id).run().catch(() => null); const { transitionOrderStatus } = await import('../../../worker/utils/state-machine'); // 🧾 환불액을 장부(refunded_amount)에 적는다 — 안 적으면 다른 환불 길의 상한이 0 인 채로 남는다
  const transitioned = await transitionOrderStatus(DB, returnRecord.order_id, 'REFUNDED', {
    extraSets: {
      refund_status: 'completed',
      refunded_at: new Date().toISOString(),
    },
  });

  if (!transitioned) {
    // 이미 REFUNDED 등 — return 테이블 상태만 최신화하고 조용히 성공 반환
    await DB.prepare(`UPDATE returns SET status = 'refunded', refunded_at = datetime('now') WHERE id = ?`)
      .bind(returnId).run();
    return c.json({ success: true, message: '이미 환불 처리된 주문입니다' });
  }

  // 🧾 2026-07-05 (운영 감사 Q12): 환불이 무엇을 역전했는지 요약 수집 — 응답에 담아 어드민이
  //   "부분 환불 시 커미션/딜/재고가 어떻게 됐는지"를 한 화면에서 확인. 표시 전용(로직 불변).
  const reversal: Array<{ step: string; count?: number; amount?: number }> = [];

  // 💸 2026-06-17 혼합결제(Toss+딜) 반품 환불 시 '딜 사용분' 비례 복원 (적립-역전 대칭, 머니 룰 #2).
  //   transition 후라 멱등. 금액은 위 `refundSplit` 이 이미 정했다(다시 계산하면 카드 몫과 갈린다).
  //   `deal_used` 를 차감해 여러 번 반품해도 원래 딜을 초과 복원하지 않는다.
  if (refundSplit.deal > 0 && order.user_id != null) {
    const restore = refundSplit.deal;
    // 💸 2026-10-12: 원래 버킷으로(`adjustUserPoints` 는 유상으로만 되돌려 리워드 딜이 환급 가능 딜로 세탁됐다).
    const { refundDealPoints } = await import('../../../worker/utils/point-buckets');
    await refundDealPoints(DB, {
      userId: order.user_id, amount: restore, type: 'refund', ref: [order.order_number ?? null, String(returnRecord.order_id)],
      description: `[반품 환불] 딜 사용분 복원 (order:${order.order_number || returnRecord.order_id})`,
    }).catch(swallow('returns'));
    await DB.prepare('UPDATE orders SET deal_used = MAX(0, deal_used - ?) WHERE id = ?')
      .bind(restore, returnRecord.order_id).run().catch(swallow('returns'));
    reversal.push({ step: '딜 사용분 복원', amount: restore });
  }

  // 3. 재고 복구 — transition이 성공한 경우에만 실행 (이중 복구 방지)
  // 🛡️ 2026-05-05: 디지털 상품은 stock 복구 skip (무한 재고) + access revoke
  try {
    const items = await DB.prepare(`
      SELECT oi.product_id, oi.quantity, p.product_kind
      FROM order_items oi
      LEFT JOIN products p ON p.id = oi.product_id
      WHERE oi.order_id = ? AND (oi.status IS NULL OR oi.status != 'CANCELLED')
    `).bind(returnRecord.order_id).all<{ product_id: number; quantity: number; product_kind: string | null }>();

    if (items.results && items.results.length > 0) {
      const physicalItems = items.results.filter(it => !it.product_kind || it.product_kind === 'physical');
      if (physicalItems.length > 0) {
        await DB.batch(
          physicalItems.map((item) =>
            DB.prepare('UPDATE products SET stock = stock + ? WHERE id = ?')
              .bind(item.quantity, item.product_id)
          )
        );
        reversal.push({ step: '재고 복원', count: physicalItems.length });
      }
      // 디지털 상품 — access revoke
      await DB.prepare(
        "UPDATE digital_product_access SET status = 'revoked' WHERE order_id = ? AND status = 'active'"
      ).bind(returnRecord.order_id).run().catch(swallow('returns:api:returns:digital-revoke'));
      await DB.prepare("UPDATE order_items SET status = 'CANCELLED' WHERE order_id = ?")
        .bind(returnRecord.order_id).run().catch(swallow('returns:api:returns'));
    }
  } catch (err) {
    console.error('재고 복구 실패 (계속 진행):', err);
  }

  // 5. 반품 상태 업데이트
  await DB.prepare(`
    UPDATE returns SET status = 'refunded', refunded_at = datetime('now') WHERE id = ?
  `).bind(returnId).run();

  // ── Reverse referral / affiliate commissions tied to this order ──
  // Best-effort: never block the refund if ledger updates fail.
  try {
    const commissions = await DB.prepare(
      "SELECT beneficiary_id, commission_amount FROM referral_commissions WHERE order_id = ? AND status = 'granted'"
    ).bind(returnRecord.order_id).all<{ beneficiary_id: string; commission_amount: number }>();

    if (commissions.results && commissions.results.length > 0) {
      // batch(): N개 UPDATE → 단일 라운드트립
      await DB.batch(commissions.results.map(row =>
        DB.prepare("UPDATE user_points SET balance = MAX(0, balance - ?), updated_at = datetime('now') WHERE user_id = ?")
          .bind(row.commission_amount, row.beneficiary_id)
      )).catch(swallow('returns:api:returns'));

      await DB.prepare(
        "UPDATE referral_commissions SET status = 'withdrawn' WHERE order_id = ? AND status = 'granted'"
      ).bind(returnRecord.order_id).run().catch(swallow('returns:api:returns'));
      reversal.push({ step: '소개비 회수', count: commissions.results.length, amount: commissions.results.reduce((s, r) => s + (r.commission_amount || 0), 0) });
    }
    // ⏳ 2026-06-15 (T+7 hold): 미성숙(pending=보류, 잔액 미적립) 추천 커미션은 잔액 회수 없이 상태만 닫음.
    await DB.prepare(
      "UPDATE referral_commissions SET status = 'withdrawn' WHERE order_id = ? AND status = 'pending'"
    ).bind(returnRecord.order_id).run().catch(swallow('returns:api:returns:pending'));
  } catch { /* ledger may not exist */ }

  try {
    // 🔐 2026-06-11 (머니 감사 High#1): affiliate_earnings 는 DEFAULT 'pending' (granted 전환 없음).
    //   기존 status='granted' 타겟은 항상 0건 → if 블록 전체 skip → 즉시 적립된 포인트 환불 시 미회수.
    //   order-refund.ts:138 정답 패턴과 일치시킴 (pending/granted 모두 회수, refunded 는 재제외).
    const aff = await DB.prepare(
      "SELECT referrer_id, commission FROM affiliate_earnings WHERE order_id = ? AND COALESCE(status, 'pending') IN ('granted', 'pending')"
    ).bind(returnRecord.order_id).all<{ referrer_id: string; commission: number }>();

    if (aff.results && aff.results.length > 0) {
      await DB.batch(aff.results.map(row =>
        DB.prepare("UPDATE user_points SET balance = MAX(0, balance - ?), updated_at = datetime('now') WHERE user_id = ?")
          .bind(row.commission, row.referrer_id)
      )).catch(swallow('returns:api:returns'));
      // 🛡️ 2026-05-31: affiliate_earnings 는 default status='pending' (granted 전환 없음).
      //   이전 `status='granted'` 타겟은 0건 매칭 → 환불 reverse 무효였음. pending/granted 모두 처리.
      await DB.prepare(
        "UPDATE affiliate_earnings SET status = 'refunded' WHERE order_id = ? AND COALESCE(status, 'pending') IN ('granted', 'pending')"
      ).bind(returnRecord.order_id).run().catch(swallow('returns:api:returns'));
      reversal.push({ step: '핀 추천(어필리에이트) 회수', count: aff.results.length, amount: aff.results.reduce((s, r) => s + (r.commission || 0), 0) });
    }
    // ⏳ holding(미성숙·미적립) 적립: 잔액 회수 없이 상태만 refunded — 성숙 cron 이 확정 안 함.
    await DB.prepare(
      "UPDATE affiliate_earnings SET status = 'refunded' WHERE order_id = ? AND COALESCE(status, 'pending') = 'holding'"
    ).bind(returnRecord.order_id).run().catch(swallow('returns:api:returns-holding'));
  } catch { /* table may not exist */ }

  // 🛡️ 2026-05-31 도매몰 INC-5b: 공급(B2B) 상품 환불 시 공급자 적립 역전 (출금 누수 차단).
  try {
    const { reverseSupplierOnRefund } = await import('../../supply/api/supply-settlement');
    await reverseSupplierOnRefund(DB, Number(returnRecord.order_id), 'return_refund');
  } catch { /* supply 테이블 없거나 비공급 주문 — best-effort */ }
  try { const { clawbackShippingReferral } = await import('../../../worker/utils/shipping-referral'); await clawbackShippingReferral(DB, Number(returnRecord.order_id), 'return_refund', Number(returnRecord.refund_amount) || 0); } catch { /* 📦🤝 2026-12-13 택배 소개비 회수(부분 반품은 비율) — order-refund 와 대칭(머니 룰 ②) */ }
  // 🛡️ 2026-06-01 영입자 매장영입 commission 환불 역전 (store_intro attribution clawback).
  try {
    const { reverseInfluencerStoreIntroOnRefund } = await import('../../../worker/utils/influencer-store-intro-commission');
    await reverseInfluencerStoreIntroOnRefund(DB, Number(returnRecord.order_id), 'return_refund');
  } catch { /* best-effort */ }

  // 🌇 2026-09-04 에이전시 일몰 — `reverseAgencyStoreIntroOnRefund` 호출을 삭제했다. 적립은
  //    2026-08-31 에 이미 폐지됐고(`agency_intro` 타입 제거), 라이브 `agency_store_intro_commissions`
  //    는 **0행**이라 역전할 대상이 존재하지 않는다(구조적 no-op). docs/design/store-operator-model.md

  // 🛡️ 2026-07-02 (쇼핑 전수조사 — 대표 승인 "선행 수리까지"): 쇼핑 원장 net 크레딧 역전.
  //   이 반품환불 경로가 역전을 인라인 재구현하면서 order-refund.ts 의 reverseSellerOrderLedger 만
  //   누락 → SHOPPING_LEDGER_ENABLED 활성 시 반품된 쇼핑 주문의 셀러 net 크레딧이 원장에 잔존해
  //   주간 payout 과지급(예: 3만원 반품 후에도 receivable 28,500 유지). reverseSellerOrderLedger 는
  //   게이트 무관 완전 멱등(적립 기록 없으면 no-op) → 현재 게이트 OFF 라 라이브 영향 0, 활성 전 대칭 확보.
  try {
    const { reverseSellerOrderLedger } = await import('../../../worker/utils/order-ledger-credit');
    await reverseSellerOrderLedger(DB, Number(returnRecord.order_id), 'return_refund');
  } catch { /* ledger 테이블 없거나 미적립 주문 — best-effort */ }
  // 🔐 2026-06-11 (머니 감사 High#3): 구매자 referral_bonus 포인트 회수 (order_id→order_number 조회).
  try {
    const onum = await DB.prepare('SELECT order_number FROM orders WHERE id = ? LIMIT 1')
      .bind(returnRecord.order_id).first<{ order_number: string }>().catch(() => null);
    if (onum?.order_number) {
      const { reverseReferralBonusOnRefund } = await import('../../group-buy/api/helpers');
      await reverseReferralBonusOnRefund(DB, String(onum.order_number));
    }
  } catch { /* best-effort */ }

  // 🔐 2026-07-01 (전수감사 머니 #2): 쿠폰 사용 복원 — coupon_uses 삭제 + used_count 감소.
  //   order-refund.ts reverseOrderAncillaryOnRefund 는 복원하나 이 반품환불 경로는 역전을 인라인
  //   재구현하면서 쿠폰만 누락 → 1회용 쿠폰 영구소진 + used_count 과대(타 유저 조기소진). CAS 게이트(transitioned) 하 단일실행.
  try {
    const cu = await DB.prepare('SELECT coupon_id FROM coupon_uses WHERE order_id = ?')
      .bind(returnRecord.order_id).all<{ coupon_id: number }>().catch(() => ({ results: [] as Array<{ coupon_id: number }> }));
    for (const row of (cu?.results ?? [])) {
      await DB.prepare('UPDATE coupons SET used_count = MAX(0, used_count - 1) WHERE id = ?')
        .bind(row.coupon_id).run().catch(swallow('returns:coupon-count'));
    }
    await DB.prepare('DELETE FROM coupon_uses WHERE order_id = ?')
      .bind(returnRecord.order_id).run().catch(swallow('returns:coupon-uses'));
    if ((cu?.results ?? []).length > 0) reversal.push({ step: '쿠폰 사용 복원', count: (cu?.results ?? []).length });
  } catch { /* best-effort — coupon_uses 부재 등 */ }

  // 🔐 2026-07-01 (전수감사 머니 #3): 초대 보상 회수 — 반품환불로 초대받은 유저의 유효주문이 0이 되면
  //   초대자에게 지급된 1,000딜 회수(파밍 방지). 멱등 CAS(granted→expired) + 다른 유효구매 있으면 보류.
  try {
    const { reverseInviteRewardOnRefund } = await import('../../../worker/utils/invite-reward');
    await reverseInviteRewardOnRefund(DB, String(returnRecord.user_id));
  } catch { /* best-effort */ }

  // 🏙️ 2026-07-05: 상권 방문 리워드 회수 — 트리거 주문 반품환불 시 대칭 (멱등 CAS, fail-soft).
  try {
    const { reverseVisitRewardOnRefund } = await import('../../../worker/utils/visit-reward');
    await reverseVisitRewardOnRefund(DB, order.order_number || String(returnRecord.order_id));
  } catch { /* best-effort */ }

  // ── Settlement adjustment (restaurant vouchers) ──
  // If this order was already rolled into a completed settlement, record a clawback
  // and alert ops so finance can reconcile manually.
  try {
    const settlement = await DB.prepare(
      "SELECT id FROM restaurant_settlements WHERE id IN (SELECT settlement_id FROM vouchers WHERE order_id = ? AND settlement_id IS NOT NULL) AND status = 'completed'"
    ).bind(returnRecord.order_id).first<{ id: number }>();

    if (settlement) {
      // Ensure adjustments table exists (idempotent)
      await DB.prepare(`
        CREATE TABLE IF NOT EXISTS settlement_adjustments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          settlement_id INTEGER NOT NULL,
          order_id INTEGER,
          amount INTEGER NOT NULL,
          reason TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run().catch(swallow('returns:api:returns'));

      await DB.prepare(
        "INSERT INTO settlement_adjustments (settlement_id, order_id, amount, reason) VALUES (?, ?, ?, ?)"
      ).bind(
        settlement.id,
        returnRecord.order_id,
        -(returnRecord.refund_amount || 0),
        'refund'
      ).run().catch(swallow('returns:api:returns'));

      try {
        const { sendAlert } = await import('../../../worker/utils/alerts');
        await sendAlert(c.env, {
          severity: 'warn',
          title: 'Settlement clawback: refund after completed settlement',
          message: `Order ${returnRecord.order_id} refunded after settlement ${settlement.id} was completed. Manual reconciliation required.`,
          context: {
            order_id: returnRecord.order_id,
            settlement_id: settlement.id,
            refund_amount: returnRecord.refund_amount,
          },
        });
      } catch { /* alert failure is non-fatal */ }
      reversal.push({ step: '완료 정산 clawback 기록(수동 대사 필요)', amount: returnRecord.refund_amount || 0 });
    }
  } catch { /* table may not exist */ }

  // 6. 소비자에게 환불 완료 알림
  try {
    const { notifyUser } = await import('../../../lib/notifications');
    notifyUser(DB, returnRecord.user_id, 'refund_complete', '💰 환불 완료', `${Number(returnRecord.refund_amount ?? 0).toLocaleString('ko-KR')}원이 환불되었습니다`, '/my-orders').catch(swallow('returns:api:returns'));
  } catch {}

  // 🧾 Q12: 역전 요약 동봉 — 커미션(공급자/영입자/에이전시/초대)은 헬퍼 내부 처리라 여기 미집계
  //   (0건이어도 시도됨). 측정 가능한 항목만 담아 오해 방지.
  return c.json({ success: true, message: '환불이 완료되었습니다', data: { reversal } });
});

export { returnsRoutes };


// 🛡️ 2026-05-19: ensure* per-worker 메모이제이션 (파일 끝).
const _done_ensureTable = new WeakSet<object>()
