/**
 * 📦 2026-12-14 반품 · 교환 · 취소 요청 — 신청의 **종류**를 따로 적는 곳.
 *
 * ## 왜 새 표인가
 * 라이브 `returns.status` 에는 CHECK 제약이 걸려 있다(실측 2026-12-14 sqlite_master —
 * requested·approved·rejected·shipped·received·inspected·refunded·cancelled 여덟 개뿐).
 * 그래서 "교환 발송" 같은 새 상태를 그 컬럼에 쓸 수 없고, 컬럼을 더하면 라이브 컬럼 사진과
 * 어긋난다. ⇒ 종류와 교환 발송 기록은 **옆 표 하나**에 둔다(반품 행 1 : 이 행 0~1).
 * 이 행이 없으면 옛 반품이다(`request_type='return'` 으로 읽는다).
 *
 * ## 세 종류 (판정·문구는 `shared/return-request.ts`)
 * - `return`   배송완료 뒤 반품 → 검수 → 환불(종전 그대로).
 * - `exchange` 배송완료 뒤 교환 → 검수 → **환불 없이** 판매자가 새 상품을 보낸다(`exchanged_at`).
 * - `cancel`   상품 준비중(PREPARING — 아직 안 보냄) 주문의 취소 요청 → 판매자 승인 = 전액 환불.
 *   결제완료(PAID) 단계는 지금처럼 손님이 바로 취소한다. 준비중부터는 판매자가 포장을
 *   시작했을 수 있어 **요청**으로 받는다.
 */

import { normalizeRequestType, type ReturnRequestType } from '../../../shared/return-request'
export { canRequestCancel } from '../../../shared/return-request'

/**
 * "진행 중인 신청" 판정 — 끝난 반품(거절·철회·환불)과 **교환 발송까지 끝난 교환**은 진행 중이 아니다.
 * `r` 은 returns 의 별칭. 중복 신청 차단과 7일 자동 구매확정(cron)이 같은 조건을 쓴다.
 */
export const OPEN_RETURN_SQL = `r.status NOT IN ('rejected','cancelled','refunded') AND NOT EXISTS (SELECT 1 FROM return_request_meta m WHERE m.return_id = r.id AND m.exchanged_at IS NOT NULL)`

const _done = new WeakSet<D1Database>()

export async function ensureReturnKindTable(DB: D1Database): Promise<void> {
  if (_done.has(DB)) return
  _done.add(DB)
  try {
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS return_request_meta (
        return_id INTEGER PRIMARY KEY,
        request_type TEXT NOT NULL DEFAULT 'return' CHECK (request_type IN ('return','exchange','cancel')),
        exchange_option TEXT,
        exchange_courier TEXT,
        exchange_tracking TEXT,
        exchanged_at DATETIME,
        created_at DATETIME DEFAULT (datetime('now'))
      )
    `).run()
  } catch { /* already exists */ }
}

export interface ReturnKindRow {
  request_type: ReturnRequestType
  exchange_option: string | null
  exchange_courier: string | null
  exchange_tracking: string | null
  exchanged_at: string | null
}

export async function getReturnKind(DB: D1Database, returnId: number | string): Promise<ReturnKindRow> {
  await ensureReturnKindTable(DB)
  const row = await DB.prepare(
    'SELECT request_type, exchange_option, exchange_courier, exchange_tracking, exchanged_at FROM return_request_meta WHERE return_id = ?',
  ).bind(Number(returnId)).first<ReturnKindRow>().catch(() => null)
  return row
    ? { ...row, request_type: normalizeRequestType(row.request_type) }
    : { request_type: 'return', exchange_option: null, exchange_courier: null, exchange_tracking: null, exchanged_at: null }
}

export async function setReturnKind(DB: D1Database, returnId: number | string, type: ReturnRequestType, exchangeOption?: string | null): Promise<void> {
  if (type === 'return') return // 행이 없으면 반품이다 — 옛 데이터와 같은 모양으로 둔다
  await ensureReturnKindTable(DB)
  await DB.prepare('INSERT OR IGNORE INTO return_request_meta (return_id, request_type, exchange_option) VALUES (?, ?, ?)')
    .bind(Number(returnId), type, exchangeOption ? String(exchangeOption).slice(0, 200) : null).run()
}

/** 목록 조회에 붙이는 열 — `LEFT JOIN return_request_meta m ON m.return_id = r.id` 와 함께 쓴다. */
export const RETURN_KIND_COLUMNS = `COALESCE(m.request_type, 'return') AS request_type, m.exchange_option, m.exchange_courier, m.exchange_tracking, m.exchanged_at`
