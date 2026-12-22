/**
 * 🚀 처음 들어온 사장님의 '시작하기' 세 단계 판정 (2026-12-23 대표 *"응 네 곳 다 실제 화면으로 만들어줘"*)
 *
 * 라이브 실측(2026-12-23): 매장 16곳 중 11곳이 이용권을 하나도 안 올린 채 "매출 0원 · 주문 0건" 만 보고 있었다.
 * 그 자리에 **지금 할 일 하나**를 보여 준다: ① 이용권 올리기 → ② 링크 보내기 → ③ 손님 QR 찍기.
 *
 * 전부 **잴 수 있는 것**으로만 판정한다(눌렀는지 같은 기록을 지어내지 않는다). `null` = 원래 화면.
 *   · 이용권이 한 번이라도 사용됐다 → 다 해 봤다
 *   · 매장에서 QR 을 안 쓰는 가게(숙소 · 일반 상품) → 이 세 단계가 그 가게 일이 아니다
 */
import type { D1Database } from '@cloudflare/workers-types'
import { allInChunks } from '../../../worker/utils/d1-in-chunks'

export type StartStep = 1 | 2 | 3

export interface StartFacts {
  /** 사용된 이용권이 있다 */
  used: number
  /** 팔렸고 아직 안 쓴 매장 이용권이 있다(숙소 예약 제외) */
  waiting: number
  /** 판매 중인 매장 이용권이 있다(숙소 제외) */
  qr_live: number
  /** 숙소가 있거나, 판매 중인 다른 상품이 있거나, 판 적이 있다 */
  other: number
}

export function decideStartStep(f: StartFacts): StartStep | null {
  if (f.used) return null
  if (f.waiting) return 3
  if (f.qr_live) return 2
  if (f.other) return null
  return 1
}

const LIVE = "p.is_active = 1 AND COALESCE(p.status, '') != 'DELETED'"

/** 매장별 단계. 판정하지 못한 매장은 빠진다(→ 화면은 원래 모양). */
export async function loadStartSteps(DB: D1Database, ids: number[]): Promise<Map<number, StartStep | null>> {
  const rows = await allInChunks(ids, (chunk, marks) => DB.prepare(
    `SELECT s.id AS seller_id,
            EXISTS (SELECT 1 FROM orders o JOIN vouchers v ON v.order_id = o.id
                     WHERE o.seller_id = s.id AND v.status = 'used') AS used,
            EXISTS (SELECT 1 FROM orders o JOIN vouchers v ON v.order_id = o.id
                     WHERE o.seller_id = s.id AND v.status = 'unused' AND v.stay_booking_id IS NULL) AS waiting,
            EXISTS (SELECT 1 FROM products p
                     WHERE p.seller_id = s.id AND ${LIVE}
                       AND p.category LIKE '%voucher' AND p.category != 'stay_voucher') AS qr_live,
            (EXISTS (SELECT 1 FROM products p
                      WHERE p.seller_id = s.id AND COALESCE(p.status, '') != 'DELETED'
                        AND (p.is_active = 1 OR p.category = 'stay_voucher'))
             OR EXISTS (SELECT 1 FROM orders o
                         WHERE o.seller_id = s.id AND o.status IN ('PAID','DONE','PAY_COMPLETE'))) AS other
       FROM sellers s WHERE s.id IN (${marks})`
  ).bind(...chunk).all<StartFacts & { seller_id: number }>().then((r) => r.results || []))
  return new Map(rows.map((r) => [Number(r.seller_id), decideStartStep(r)]))
}
