/**
 * 🏡 숙소 결제·취소 뒤의 처리 중 **이용권에는 있고 숙소에는 빠져 있던 것** (2026-12-21 숙소 한 바퀴 점검)
 *
 * 대표: *"이렇게 에러가 많은데 어떡하지?"* → 전수조사 대신 숙소 흐름만 처음부터 끝까지 이용권과 나란히 놓고 봤다.
 * 숙소는 결제 확정이 `stays-public.routes.ts` 의 `/stays/bookings/confirm` 한 곳이라, 이용권 카드 결제
 * (`group-buy.routes.ts` confirm-toss)가 붙여 온 부수 처리 일부가 이 길에는 처음부터 없었다.
 *
 * ## 결제 확정 뒤 (`afterStayPaid`)
 * ① **에이전시 몫** — 이용권은 `creditBrokerShare`(→ `creditAgencyShare`)를 부른다. 스위치
 *    `agency_share_payout_enabled` 가 라이브 ON 인데 숙소 결제는 안 불러서, 에이전시가 맡은 숙소(플레이가비)는
 *    팔려도 에이전시 몫이 0 이었다. 회수는 `clawbackStayReferral` 이 같은 비율로 한다(머니 룰 ②).
 * ② **손님 알림톡** — 이용권은 결제 직후 '이용권 발급 완료' 알림톡이 간다. 숙소는 인앱 알림뿐이었다
 *    (전날 알림톡만 갔다). 등록된 같은 템플릿(`voucher_issued`)에 라벨만 '숙소 이용권'.
 * ③ **어드민 판매 알림** — 이용권 구매는 어드민 벨이 울리는데 숙소는 안 울렸다.
 * ⑥ **판매 수** — 사장님 이용권 목록의 '판매 N건'은 `products.group_buy_current` 를 읽는데 숙소는 안 올려서 늘 0건이었다.
 *    이용권 경로와 달리 목표 달성 상태(`achieved`)로 바꾸지 않는다 — 숙소가 목록에서 빠지면 안 된다. 취소하면 1 내린다.
 *
 * ## 취소 뒤 (`afterStayCancelled`)
 * ④ **취소 수수료가 매장에 안 갔다** — 환불 규정상 손님이 덜 돌려받으면(50%·0% 환불) 그 차액은 매장 몫인데,
 *    이용권이 '환불' 로 닫히고 사용 원장(`recordVoucherUsedLedger`)이 안 남아 **매장 정산에서 통째로 빠졌다.**
 *    남은 금액만큼 사용과 같은 원장을 적는다(요율·부가세·멱등 전부 그 함수 그대로).
 * ⑤ **사장님 통보** — 손님이 취소해도 사장님에겐 아무 알림이 없었다(그 날짜 방이 다시 풀린 것도 모른다).
 *
 * 전부 fail-soft — 결제·취소 응답을 막지 않는다.
 */
import type { D1Database } from '@cloudflare/workers-types'

type EnvLike = Record<string, unknown>

export async function afterStayPaid(env: EnvLike, DB: D1Database, p: {
  orderId: number; orderNumber: string; userId: string | number; productId: number
  totalAmount: number; qty: number; periodText: string; expiresAt: string | null
}): Promise<void> {
  const product = await DB.prepare('SELECT name, seller_id, category, restaurant_name FROM products WHERE id = ?')
    .bind(p.productId).first<{ name: string | null; seller_id: number | null; category: string | null; restaurant_name: string | null }>()
    .catch(() => null)
  if (!product) return
  // ⑥ 판매 수 — 결제 확정 CAS 를 이긴 한 번만 여기 온다
  await DB.prepare('UPDATE products SET group_buy_current = COALESCE(group_buy_current, 0) + ? WHERE id = ?')
    .bind(Math.max(1, p.qty), p.productId).run().catch(() => null)
  // ① 에이전시 몫 — 이용권과 같은 함수, 같은 환불 기간
  try {
    if (product.seller_id && p.orderId > 0 && p.totalAmount > 0) {
      const { getCommissionRates } = await import('./commission-rates')
      const { creditBrokerShare } = await import('../../../worker/utils/broker-share')
      const rates = await getCommissionRates(DB)
      await creditBrokerShare(DB, {
        sellerId: Number(product.seller_id), orderId: p.orderId, orderNumber: p.orderNumber,
        productId: p.productId, totalAmount: p.totalAmount, refundWindowDays: rates.refund_window_days,
      })
    }
  } catch (e) { console.error('[stay-sale] agency share failed', e) }
  // ② 손님 알림톡
  try {
    const u = await DB.prepare('SELECT phone FROM users WHERE id = ?').bind(p.userId).first<{ phone: string | null }>()
    if (u?.phone) {
      const { sendBuyerVoucherIssuedAlimtalk } = await import('./helpers')
      const { getVoucherShortLabel } = await import('../../../shared/constants/voucher-categories')
      await sendBuyerVoucherIssuedAlimtalk(env, u.phone, {
        productName: `${product.name || '숙소'} (${p.periodText})`, restaurantName: product.restaurant_name || undefined,
        qty: p.qty, expiresAt: p.expiresAt, categoryLabel: getVoucherShortLabel(product.category),
      })
    }
  } catch { /* graceful */ }
  // ③ 어드민 벨
  try {
    const m = await import('../../../worker/utils/admin-event-notify')
    await m.notifyAdminPurchase(DB, { product: { name: product.name }, qty: p.qty, price: `${m.won(p.totalAmount)} · 숙소` })
  } catch { /* graceful */ }
}

/** 취소 수수료로 매장에 남는 금액(원). 음수·NaN 은 0. 순수 함수 — 시험이 경계를 잰다. */
export function stayCancelKeptAmount(bookingTotal: unknown, refundAmount: unknown): number {
  const total = Math.floor(Number(bookingTotal) || 0)
  const refund = Math.floor(Number(refundAmount) || 0)
  return Math.max(0, total - Math.max(0, refund))
}

export async function afterStayCancelled(DB: D1Database, p: {
  bookingId: number; bookingTotal: number; refundAmount: number; periodText: string; wasConfirmed: boolean
}): Promise<void> {
  const v = await DB.prepare('SELECT v.id, p.seller_id, v.product_id FROM vouchers v LEFT JOIN products p ON p.id = v.product_id WHERE v.stay_booking_id = ?')
    .bind(p.bookingId).first<{ id: number; seller_id: number | null; product_id: number | null }>().catch(() => null)
  // ⑥ 판매 수 되돌리기 — 확정됐던 예약만(취소 CAS 를 이긴 한 번)
  if (p.wasConfirmed && v?.product_id) {
    await DB.prepare('UPDATE products SET group_buy_current = MAX(0, COALESCE(group_buy_current, 0) - 1) WHERE id = ?')
      .bind(v.product_id).run().catch(() => null)
  }
  const sellerId = Number(v?.seller_id) || null
  // ④ 취소 수수료 → 매장 정산
  const kept = stayCancelKeptAmount(p.bookingTotal, p.refundAmount)
  try {
    if (v?.id && sellerId && kept > 0) {
      const { recordVoucherUsedLedger } = await import('../../../worker/utils/ledger')
      await recordVoucherUsedLedger(DB, { voucher_id: v.id, order_amount: kept, merchant_id: sellerId })
    }
  } catch (e) { console.error('[stay-sale] cancel fee ledger failed', e) }
  // ⑤ 사장님 벨
  try {
    if (sellerId) {
      const { createDashboardNotification } = await import('../../notifications/api/dashboard-notifications.routes')
      const tail = kept > 0 ? ` · 취소 수수료 ₩${kept.toLocaleString('ko-KR')}은 정산돼요` : ''
      await createDashboardNotification(DB, 'seller', String(sellerId), 'stay_booking_cancelled',
        '🏡 숙소 예약이 취소됐어요', `${p.periodText} · 그 날짜 방이 다시 열렸어요${tail}`, '/seller/bookings?tab=stay')
    }
  } catch { /* graceful */ }
}
