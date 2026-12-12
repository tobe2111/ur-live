/**
 * 🚪 매장을 사장님이 스스로 닫았을 때 — 이유를 남기고 어드민 종에 올린다 (2026-12-12, 가입 이탈 대응)
 *
 * 12-02 새벽 새 사장님이 매장 등록·첫 이용권 뒤 52분 만에 직접 닫았는데, 왜 닫았는지 남은 것이 없었다
 * (어드민 알림도 없어 다음 날 아침 보고에서야 알았다). 그래서:
 *   • 닫기 화면이 이유를 **선택으로** 묻는다(안 적어도 닫힌다 — 이유 칸이 닫기를 막지 않는다).
 *   • 이유는 `seller_meta.close_reason` 에 200자까지 남긴다(셀러 탈퇴의 `withdraw_reason` 과 같은 모양).
 *   • 어드민 "업무" 종에 한 줄로 올린다 — 무엇이(매장) · 왜(이유). 알림 실패는 닫기를 막지 않는다.
 */
import type { Context } from 'hono'
import { scheduleAdminEvent } from '@/worker/utils/admin-event-notify'
import { setSellerMeta } from '@/worker/utils/seller-meta'

export const CLOSE_REASON_MAX = 200

/** 화면에서 온 이유를 저장할 모양으로 — 공백만이면 없음. */
export function normalizeCloseReason(raw: unknown): string | null {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, CLOSE_REASON_MAX)
  return s ? s : null
}

/** 어드민 종 한 줄 — "리오네에스테틱 · 이유: 승인이 늦어서" / "… · 이유 안 적음". */
export function storeClosedMessage(storeName: string, reason: string | null): string {
  return `${storeName.slice(0, 40)} · ${reason ? `이유: ${reason}` : '이유 안 적음'}`
}

export async function notifyStoreClosedByOwner(
  c: Pick<Context, 'executionCtx'>, DB: D1Database, sellerId: number, reason: string | null,
): Promise<void> {
  try {
    const s = await DB.prepare('SELECT business_name, name FROM sellers WHERE id = ? LIMIT 1').bind(sellerId)
      .first<{ business_name: string | null; name: string | null }>().catch(() => null)
    const storeName = String(s?.business_name || s?.name || `매장 ${sellerId}`)
    await scheduleAdminEvent(c, DB, {
      type: 'store_closed', title: '사장님이 매장을 닫았어요',
      message: storeClosedMessage(storeName, reason), link: '/admin/seller-approval',
    })
  } catch { /* fail-soft — 알림이 닫기를 막지 않는다 */ }
}

/** 사장님 닫기 기록 — 닫은 시각·사람은 늘, 이유는 적었을 때만 남기고 어드민 종에 올린다. */
export async function recordOwnerClose(
  c: Pick<Context, 'executionCtx' | 'req'> & { env: { DB: D1Database } }, sellerId: number, userId: number | string,
): Promise<void> {
  const body = await c.req.json<{ reason?: unknown }>().catch(() => ({} as { reason?: unknown }))
  const reason = normalizeCloseReason(body?.reason)
  await setSellerMeta(c.env.DB, sellerId, { closed_at: new Date().toISOString(), closed_by_user_id: String(userId), ...(reason ? { close_reason: reason } : {}) })
  await notifyStoreClosedByOwner(c, c.env.DB, sellerId, reason) // 🔔 응답 뒤에 보낸다 — 실패해도 닫기는 끝났다
}
