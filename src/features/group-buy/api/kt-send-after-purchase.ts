/**
 * 🎁 교환권을 산 직후 KT 기프티쇼로 보내기 — 딜(`/join`)과 카드(`/confirm-toss`)가 **같은 함수**를 쓴다.
 * 2026-12-23 `group-buy.routes.ts` 에서 그대로 옮겼다(로직 불변). 카드 경로엔 이 단계가 아예 없어서
 * 카드로 사면 매시간 도는 되살리기 작업이 돌 때까지 쿠폰이 안 갔다.
 */
import type { Context } from 'hono'
import type { D1Database } from '@cloudflare/workers-types'

export async function sendKtAfterPurchase(
  c: Context<any>, DB: D1Database, { orderId, userId, url }: { orderId: number; userId: string; url: string },
): Promise<void> {
  try {
    // trigger 진입 기록 (autoSend 함수 안 실행돼도 여기는 기록됨)
    await DB.prepare(
      `INSERT INTO frontend_errors (message, type, url, user_id, created_at)
       VALUES (?, 'kt_alpha_trigger', ?, ?, datetime('now'))`,
    ).bind(`KT Alpha auto-send trigger — order ${orderId}, user ${userId}`, url, String(userId))
      .run().catch(() => null)

    const { autoSendKtAlphaVouchersForOrders } = await import('../../../worker/utils/kt-alpha-auto-send')

    // 🛡️ shipping_phone null 하드코딩 제거 — autoSend 안에서 users.phone fallback 동작하지만
    //    명시적 보완: 여기서도 phone 사전 조회해서 전달 (race condition 회피).
    const ph = await DB.prepare("SELECT phone FROM users WHERE id = ? LIMIT 1")
      .bind(userId).first<{ phone: string | null }>().catch(() => null)
    const phoneArg = ph?.phone || null

    // c.executionCtx.waitUntil — production worker 에서 정상 동작. 없으면 (test/edge) await fallback.
    const runAutoSend = autoSendKtAlphaVouchersForOrders(
      c.env as unknown as Parameters<typeof autoSendKtAlphaVouchersForOrders>[0],
      [{ id: orderId, user_id: userId, shipping_phone: phoneArg }],
      userId,
    ).catch(async (e) => {
      const msg = (e as Error)?.message?.slice(0, 300) || String(e)
      console.error('[group-buy/join] kt-alpha auto-send failed:', msg)
      await DB.prepare(
        `INSERT INTO frontend_errors (message, type, url, user_id, created_at)
         VALUES (?, 'kt_alpha_send_throw', ?, ?, datetime('now'))`,
      ).bind(`KT Alpha auto-send throw (order ${orderId}): ${msg}`, url, String(userId))
        .run().catch(() => null)
      // 🛡️ 2026-06-10 (발급 감사 GAP#2): 사용자는 '발급 완료' 알림을 받았는데 기프티쇼 MMS 가
      //   안 간 상태 — 어드민이 로그를 뒤지기 전에 벨로 즉시 인지 → 발송추적에서 수동 재발송.
      try {
        const { createDashboardNotification } = await import('../../notifications/api/dashboard-notifications.routes')
        await createDashboardNotification(DB, 'admin', null, 'kt_alpha_send_failed',
          '🎁 KT 기프티쇼 발송 실패 — 재발송 필요',
          `주문 #${orderId} / 사용자 ${userId} / ${msg.slice(0, 120)}`,
          '/admin/voucher-orders')
      } catch { /* best-effort */ }
    })

    // waitUntil 시도 — 실패 시 await fallback (응답 +1-2s 이지만 발급 보장).
    const ctxRef = (c as { executionCtx?: { waitUntil?: (p: Promise<unknown>) => void } }).executionCtx
    if (ctxRef && typeof ctxRef.waitUntil === 'function') {
      try { ctxRef.waitUntil(runAutoSend) } catch (waitErr) {
        await DB.prepare(
          `INSERT INTO frontend_errors (message, type, url, user_id, created_at)
           VALUES (?, 'kt_alpha_waituntil_fail', ?, ?, datetime('now'))`,
        ).bind(`waitUntil threw (order ${orderId}): ${(waitErr as Error)?.message?.slice(0, 200)}`, url, String(userId))
          .run().catch(() => null)
        await runAutoSend  // fallback 동기 await
      }
    } else {
      // executionCtx 미존재 — 동기 await (test/edge)
      await runAutoSend
    }
  } catch (e) {
    const msg = (e as Error)?.message?.slice(0, 300) || String(e)
    console.error('[group-buy/join] kt-alpha trigger setup failed:', msg)
    await DB.prepare(
      `INSERT INTO frontend_errors (message, type, url, user_id, created_at)
       VALUES (?, 'kt_alpha_setup_fail', ?, ?, datetime('now'))`,
    ).bind(`KT Alpha trigger setup failed (order ${orderId}): ${msg}`, url, String(userId))
      .run().catch(() => null)
  }
}
