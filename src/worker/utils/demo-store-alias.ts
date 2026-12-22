/**
 * 🏪 시범 상품은 바탕이 된 실제 가게의 상호, 주소, 위치를 쓴다. 전화만 숨긴다 (2026-12-22 대표 "2").
 *
 * 같은 날 아침 상호를 "동래구 샤브샤브 전문점" 같은 이름으로 가렸는데(#2674), 대표가 *"~~전문점 같은 가짜 매장 왜 만든거야?"*
 * 라고 물었고 세 안(이름 없앰 / 실제 상호로 되돌림 / 모두 내림) 중 **실제 상호로 되돌림**을 골랐다.
 * 2026-07-03 "데모는 실제 있는 매장이어야" 와도 같다. ⛔ 지어낸 가게 이름을 다시 만들지 말 것.
 *
 * - 되돌리기: 보관해 둔 원본(`demo_src_*`)을 상품 칸으로 옮기고 가림 표시(`demo_alias`)와 원본 메타를 지운다. 되돌린 뒤엔 할 일이 없다.
 * - 전화: 개인 휴대전화가 섞여 있고 손님이 걸어도 이용권을 모르는 가게라 계속 비운다. 원본은 `demo_src_phone` 에만 둔다.
 * - 기록: `docs/decisions/archive/2026-12-22-demo-real-store-names.md`
 */
import { ensureSupplyMetaTable } from './product-supply-meta'

type SrcCol = 'restaurant_name' | 'restaurant_address'
const SRC_KEY: Record<SrcCol, string> = { restaurant_name: 'demo_src_name', restaurant_address: 'demo_src_addr' }

/** 시범 상품의 원래 상호·주소를 읽는 SQL 식. 아직 안 되돌린 상품은 보관본, 되돌린 상품은 상품 칸이다. */
export function demoSrcSql(col: SrcCol, alias = 'p'): string {
  return `COALESCE((SELECT sm.value FROM product_supply_meta sm WHERE sm.product_id = ${alias}.id AND sm.key = '${SRC_KEY[col]}'), ${alias}.${col})`
}

/** 진짜 매장은 절대 건드리지 않는다. */
const DEMO = `p.slug LIKE 'demo-%' AND p.seller_id IS NULL`

interface Masked { id: number; category: string | null; name: string | null; addr: string | null; lat: string | null; lng: string | null }

/** 가려 둔 시범 상품을 실제 상호로 되돌리고, 전화가 나와 있으면 숨긴다. 되돌린 수를 돌려준다. */
export async function restoreDemoStores(DB: D1Database, limit = 400): Promise<number> {
  await ensureSupplyMetaTable(DB)
  const src = (k: string) => `(SELECT value FROM product_supply_meta s WHERE s.product_id = p.id AND s.key = '${k}')`
  // 화면 이름이 아직 우리가 붙인 이름일 때만 되돌린다. 그 사이 다른 코드가 새 상호를 썼으면 그쪽이 맞다.
  const { results } = await DB.prepare(
    `SELECT p.id, p.category, ${src('demo_src_name')} AS name, ${src('demo_src_addr')} AS addr, ${src('demo_src_lat')} AS lat, ${src('demo_src_lng')} AS lng
       FROM products p
       JOIN product_supply_meta m ON m.product_id = p.id AND m.key = 'demo_alias' AND m.value = p.restaurant_name
      WHERE ${DEMO} ORDER BY p.id LIMIT ?`,
  ).bind(limit).all<Masked>()
  const rows = (results || []).filter((r) => (r.name || '').trim())
  const num = (v: string | null) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v))
  // 되돌리기와 메타 지우기를 같은 batch(트랜잭션)에 둔다. 하나가 실패하면 둘 다 안 되고 다음 회차에 다시 한다(원본을 잃지 않는다).
  for (let i = 0; i < rows.length; i += 10) {
    await DB.batch(rows.slice(i, i + 10).flatMap((r) => [
      DB.prepare(
        `UPDATE products SET restaurant_name = ?, restaurant_address = ?, restaurant_lat = ?, restaurant_lng = ?, updated_at = datetime('now') WHERE id = ?`,
      ).bind(r.name, r.addr, num(r.lat), num(r.lng), r.id),
      ...(r.category === 'stay_voucher' ? [DB.prepare(
        `UPDATE product_stay_info SET address = ?, latitude = ?, longitude = ? WHERE product_id = ?`,
      ).bind(r.addr, num(r.lat), num(r.lng), r.id)] : []),
      DB.prepare(
        `DELETE FROM product_supply_meta WHERE product_id = ? AND key IN ('demo_alias','demo_src_name','demo_src_addr','demo_src_lat','demo_src_lng')`,
      ).bind(r.id),
    ]))
  }
  await hideDemoPhones(DB)
  return rows.length
}

/** 시범 상품의 전화를 어드민 메타로 옮기고 화면 칸을 비운다. 없으면 아무 일도 안 한다. */
async function hideDemoPhones(DB: D1Database): Promise<void> {
  const has = `${DEMO} AND TRIM(COALESCE(p.restaurant_phone,'')) <> ''`
  await DB.batch([
    DB.prepare(
      `INSERT INTO product_supply_meta (product_id, key, value, updated_at)
       SELECT p.id, 'demo_src_phone', p.restaurant_phone, datetime('now') FROM products p WHERE ${has}
       ON CONFLICT(product_id, key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    ),
    DB.prepare(`UPDATE products AS p SET restaurant_phone = NULL WHERE ${has}`),
  ])
}
