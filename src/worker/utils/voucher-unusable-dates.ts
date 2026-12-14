/**
 * 🚫📅 이용권 사용 불가 날짜 — 워커 쪽 읽기·판정 (순수 규칙은 `shared/voucher-unusable-dates.ts`).
 *
 * 사용처리 문 네 곳이 이 함수를 부른다: 사장님 스캔·카카오 챗봇(`checkVoucherForStore`) ·
 * 손님 확인코드 셀프 사용 · 부분 사용(`group-buy-voucher.routes.ts`).
 * 조회 실패는 **막지 않는다**(fail-open) — 날짜 설정은 편의 기능이고, 표가 일시적으로 안 읽혀서
 * 손님이 매장 앞에서 못 쓰는 쪽이 더 나쁘다.
 */
import type { D1Database } from '@cloudflare/workers-types'
import {
  UNUSABLE_DATES_META_KEY, UNUSABLE_WEEKDAYS_META_KEY, OPEN_DATES_META_KEY, normalizeUnusableDates, normalizeUnusableWeekdays, isUnusableOn, unusableTodayMessage,
} from '../../shared/voucher-unusable-dates'

export async function readUnusableDates(DB: D1Database, productId: number): Promise<string[]> {
  if (!Number.isFinite(productId) || productId <= 0) return []
  const row = await DB.prepare('SELECT value FROM product_supply_meta WHERE product_id = ? AND key = ? LIMIT 1')
    .bind(productId, UNUSABLE_DATES_META_KEY).first<{ value: string | null }>().catch(() => null)
  return normalizeUnusableDates(row?.value ?? '')
}

/** 🗓️ 매주 쉬는 요일(0=일 … 6=토) — 없으면 빈 배열. 조회 실패도 빈 배열(fail-open, 위와 같은 이유). */
export async function readUnusableWeekdays(DB: D1Database, productId: number): Promise<number[]> {
  if (!Number.isFinite(productId) || productId <= 0) return []
  const row = await DB.prepare('SELECT value FROM product_supply_meta WHERE product_id = ? AND key = ? LIMIT 1')
    .bind(productId, UNUSABLE_WEEKDAYS_META_KEY).first<{ value: string | null }>().catch(() => null)
  return normalizeUnusableWeekdays(row?.value ?? '')
}

/** 🟢 2026-12-14 예외로 영업하는 날짜(매주 쉬는 요일이라도 이날은 연다) — 없거나 조회 실패면 빈 배열. */
export async function readOpenDates(DB: D1Database, productId: number): Promise<string[]> {
  if (!Number.isFinite(productId) || productId <= 0) return []
  const row = await DB.prepare('SELECT value FROM product_supply_meta WHERE product_id = ? AND key = ? LIMIT 1')
    .bind(productId, OPEN_DATES_META_KEY).first<{ value: string | null }>().catch(() => null)
  return normalizeUnusableDates(row?.value ?? '')
}

/** 오늘 이 상품을 쓸 수 없으면 그 문장, 아니면 null. `code` 만 알 때는 이용권에서 상품을 찾는다. */
export async function unusableDateBlock(
  DB: D1Database, ref: { productId?: number | null; code?: string | null }, nowMs: number = Date.now(),
): Promise<string | null> {
  let pid = Number(ref.productId)
  if (!(pid > 0) && ref.code) {
    const v = await DB.prepare('SELECT product_id FROM vouchers WHERE code = ? LIMIT 1')
      .bind(ref.code).first<{ product_id: number | null }>().catch(() => null)
    pid = Number(v?.product_id)
  }
  if (!(pid > 0)) return null
  const [dates, weekdays, openDates] = await Promise.all([readUnusableDates(DB, pid), readUnusableWeekdays(DB, pid), readOpenDates(DB, pid)])
  return isUnusableOn(dates, nowMs, weekdays, openDates) ? unusableTodayMessage(nowMs) : null
}
