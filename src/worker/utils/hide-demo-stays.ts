/**
 * 🏨 **예시 숙박권 내리기** (2026-12-23 대표 *"응 순서대로 모두 진행해줘"*)
 *
 * 예시 숙소는 실제 숙소의 이름·사진 위에 얹은 것이고 영업신고를 확인할 상대가 없다. 확인 없는 숙소를 보여 주면
 * 안 되므로(근거 `shared/stay-permit.ts`) 손님에게서 내린다. **지우지 않는다**: `is_active = 0` 만 한다.
 *
 * 되돌리기: 이 PR 을 되돌린 뒤(확인 문도 판매자 없는 숙소를 막는다) `platform_settings.demo_stays_hidden_ids` 에
 * 쌓인 id 를 `is_active = 1` 로 돌린다.
 * 대상은 판매자가 없는 `demo-` 숙소뿐이다. 입점 숙소는 건드리지 않는다. 배포 뒤와 매일 돌고, 멱등이다.
 */
import { demoSlugSql } from '../../shared/constants/demo-products'

export const DEMO_STAYS_HIDDEN_KEY = 'demo_stays_hidden_ids'

export async function hideDemoStays(DB: D1Database): Promise<number> {
  const { results } = await DB.prepare(
    `SELECT p.id FROM products p WHERE p.category = 'stay_voucher' AND p.seller_id IS NULL AND p.is_active = 1 AND ${demoSlugSql('p')}`,
  ).all<{ id: number }>()
  const ids = (results || []).map((r) => Number(r.id))
  if (!ids.length) return 0
  const prev = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(DEMO_STAYS_HIDDEN_KEY).first<{ value: string | null }>()
  let kept: number[] = []
  try { const v: unknown = JSON.parse(prev?.value || '[]'); if (Array.isArray(v)) kept = v.map(Number) } catch { /* 깨진 값이면 새로 쓴다 */ }
  // 되돌릴 목록을 **먼저** 남긴다. 순서가 바뀌면 중간에 죽었을 때 무엇을 내렸는지 모른다.
  await DB.prepare(
    `INSERT INTO platform_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).bind(DEMO_STAYS_HIDDEN_KEY, JSON.stringify([...new Set([...kept, ...ids])].sort((a, b) => a - b))).run()
  const r = await DB.prepare(
    `UPDATE products SET is_active = 0, updated_at = datetime('now')
      WHERE category = 'stay_voucher' AND seller_id IS NULL AND is_active = 1 AND ${demoSlugSql('products')}`,
  ).run()
  return r.meta?.changes ?? 0
}
