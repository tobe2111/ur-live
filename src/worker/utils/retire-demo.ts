/**
 * 🧹 **예시 이용권 내리기** (2026-12-25 대표 *"계속 개선"*)
 *
 * 예시는 실제 가게의 이름과 위치 위에 우리가 정한 가격을 얹은 것이다. 그래서 두 순간에는 남아 있으면 안 된다.
 *   ① 그 가게의 진짜 사장님이 등록했다: 손님이 사장님이 정하지 않은 가격을 계속 본다.
 *   ② 사장님이 "내 가게인데 내가 올리지 않았어요" 라고 알렸다: 사고팔린 적 없는 예시라 확인을 기다릴 이유가 없다.
 *
 * 짝은 **카카오 가게 주소**(양쪽 메타 `kakao_place_url`)로만 맞춘다. 이름으로 맞추면 같은 상호의 다른 가게를 내린다.
 * **지우지 않는다**: `is_active = 0` 과 메타 `demo_retired`(이유)만 적는다.
 * 되돌리기: `demo_retired` 가 있는 상품을 `is_active = 1` 로 돌린다. ①은 매장이 남아 있으면 다음 회차가 다시 내린다.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { demoSlugSql } from '../../shared/constants/demo-products'
import { setSupplyMeta } from './product-supply-meta'

export const DEMO_RETIRED_KEY = 'demo_retired'

/** 판매자 없는 예시일 때만 내린다. 이유를 **먼저** 적는다(중간에 죽어도 무엇을 내렸는지 남게). */
export async function retireDemo(DB: D1Database, productId: number, reason: string): Promise<boolean> {
  const row = await DB.prepare(`SELECT p.id FROM products p WHERE p.id = ? AND p.seller_id IS NULL AND p.is_active = 1 AND ${demoSlugSql('p')}`)
    .bind(productId).first<{ id: number }>()
  if (!row) return false
  await setSupplyMeta(DB, productId, { [DEMO_RETIRED_KEY]: reason })
  const r = await DB.prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ? AND seller_id IS NULL AND is_active = 1`)
    .bind(productId).run()
  return (r.meta?.changes ?? 0) > 0
}

/** 제보로 하루에 내리는 상한. 로그인 없이 받는 창구라, 넘으면 내리지 않고 어드민 큐에서 사람이 본다. */
export const REPORT_TAKEDOWNS_PER_DAY = 10
export async function retireReportedDemo(DB: D1Database, productId: number): Promise<boolean> {
  const n = await DB.prepare(`SELECT COUNT(*) AS n FROM product_supply_meta WHERE key = ? AND value = 'reported' AND updated_at > datetime('now', '-1 day')`)
    .bind(DEMO_RETIRED_KEY).first<{ n: number }>()
  if (Number(n?.n) >= REPORT_TAKEDOWNS_PER_DAY) return false
  return retireDemo(DB, productId, 'reported')
}

/** 매시간: 등록된 매장(반려·정지 제외)과 같은 카카오 가게인 예시를 내린다. */
export async function retireDemosOfRegisteredStores(DB: D1Database): Promise<{ retired: number }> {
  const { results } = await DB.prepare(
    `SELECT p.id, MIN(s.id) AS seller_id
       FROM products p
       JOIN product_supply_meta pm ON pm.product_id = p.id AND pm.key = 'kakao_place_url' AND pm.value <> ''
       JOIN seller_meta sm ON sm.key = 'kakao_place_url' AND sm.value = pm.value
       JOIN sellers s ON s.id = sm.seller_id AND s.status IN ('approved', 'pending')
      WHERE p.seller_id IS NULL AND p.is_active = 1 AND ${demoSlugSql('p')}
      GROUP BY p.id LIMIT 50`,
  ).all<{ id: number; seller_id: number }>()
  let retired = 0
  for (const r of results || []) if (await retireDemo(DB, Number(r.id), `registered:${r.seller_id}`)) retired++
  return { retired }
}
