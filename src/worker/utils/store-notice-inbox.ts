/**
 * 🔔 내 가게 소식을 **한 알림함**(종 · `/notifications`)으로 (2026-12-26 대표 *"합칠 수 있는건 최대한 합쳐줘"*).
 *
 * 종전엔 가게 소식이 마이의 '판매 알림' 줄에만 있어 알림함이 둘이었다. 이제 —
 *   · **이용권이 팔렸다**(`voucher_sold`) → 마이 '주문' 줄(누르면 그 주문이 바로 보인다)
 *   · 그 밖의 가게 소식(계좌 등록 · 정산 · 승인 · 구매 취소 …) → 손님 알림과 같은 알림함
 *
 * 범위는 **내 가게 + 위임받은 가게**다. 사람 기준이라 좌석(매장 토큰)이 없어도 읽힌다. id 는 `ds_` 를 붙여 다른 두 표와 가른다.
 * 표가 없거나(새 환경) 실패하면 빈 목록 — 손님 알림까지 못 보게 만들지 않는다.
 */
import { HIDDEN_FOR_SELLER, typeNotInSql } from '@/shared/notification-catalog'

export const STORE_NOTICE_PREFIX = 'ds_'
/** 알림함에 안 넣는 가게 소식 — 판매는 '주문' 이, 승인은 같은 말이 이미 손님 알림으로 간다(`admin-sellers` 가 둘 다 쓴다). */
export const STORE_NOTICE_SKIP: readonly string[] = [...HIDDEN_FOR_SELLER, 'voucher_sold', 'seller_approved']

/** 바인딩 둘 = 유저 id 둘. `recipient_id` 는 글자로 저장된다. */
const MINE = `recipient_type = 'seller' AND recipient_id IN (
  SELECT CAST(id AS TEXT) FROM sellers WHERE linked_user_id = ?
  UNION SELECT CAST(seller_id AS TEXT) FROM seller_operators WHERE user_id = ? AND revoked_at IS NULL)${typeNotInSql(STORE_NOTICE_SKIP)}`

const uid = (userId: string | number): number | null => { const n = Number(userId); return Number.isInteger(n) && n > 0 ? n : null }

export interface StoreNoticeRow { id: string; type: string; title: string; message: string | null; link: string | null; is_read: number; created_at: string; seller_id: number }

export async function listStoreNotices(DB: D1Database, userId: string | number, limit: number): Promise<StoreNoticeRow[]> {
  const u = uid(userId)
  if (u == null) return []
  return DB.prepare(
    `SELECT ('${STORE_NOTICE_PREFIX}' || id) AS id, type, title, message, link, is_read, created_at, CAST(recipient_id AS INTEGER) AS seller_id
       FROM dashboard_notifications WHERE ${MINE} ORDER BY created_at DESC LIMIT ?`,
  ).bind(u, u, limit).all<StoreNoticeRow>().then((r) => r.results || []).catch(() => [])
}

export async function countUnreadStoreNotices(DB: D1Database, userId: string | number): Promise<number> {
  const u = uid(userId)
  if (u == null) return 0
  return DB.prepare(`SELECT COUNT(*) AS c FROM dashboard_notifications WHERE ${MINE} AND is_read = 0`)
    .bind(u, u).first<{ c: number }>().then((r) => Number(r?.c) || 0).catch(() => 0)
}

/** 읽음 — `rawId` 가 없으면 전부. 남의 가게 알림 id 를 보내도 0건이다. */
export async function readStoreNotices(DB: D1Database, userId: string | number, rawId?: string): Promise<number> {
  const u = uid(userId)
  if (u == null) return 0
  const one = rawId == null ? null : Number(rawId.slice(STORE_NOTICE_PREFIX.length))
  if (one != null && !Number.isInteger(one)) return 0
  return DB.prepare(`UPDATE dashboard_notifications SET is_read = 1 WHERE ${MINE} AND is_read = 0${one == null ? '' : ' AND id = ?'}`)
    .bind(...(one == null ? [u, u] : [u, u, one])).run().then((r) => r.meta?.changes ?? 0).catch(() => 0)
}
