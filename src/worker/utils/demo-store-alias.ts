/**
 * 🙈 시범 상품에 실제 가게의 상호, 번지, 전화를 쓰지 않는다 (2026-12-22 대표 "모두 고쳐줘").
 *
 * 시범 상품(slug `demo-*`, 판매자 없음)은 카카오에서 찾은 실제 가게를 바탕으로 만들어졌고 상호, 도로명 주소,
 * 전화(개인 휴대전화 포함)가 그대로 나갔다. 우리와 계약하지 않은 가게다. 그래서 화면에 나가는 칸은
 * "연제구 베이커리" · "부산 연제구" 로 바꾸고, 중복 검사와 수요 집계가 쓰는 원본은 어드민 메타(`demo_src_*`)로 옮긴다.
 *
 * - 화면마다 가리지 않고 **저장된 값을 바꾼다**. 목록, 지도, 상세, 검색, 사이트맵, 구글용 본문이 같은 칸을 읽는다.
 * - 멱등: 지금 상호가 우리가 붙인 이름(`demo_alias`)과 같으면 건너뛴다. 다른 코드가 실제 상호를 다시 쓰면 다음 회차에 또 가린다.
 * - 원본이 필요한 SQL 은 `demoSrcSql('restaurant_name')` 으로 읽는다.
 * - 사진 속 간판은 여기서 안 다룬다. 사진 자체를 우리 것으로 바꾼다(`demo-own-photos.ts`).
 */
import { ensureSupplyMetaTable } from './product-supply-meta'

type SrcCol = 'restaurant_name' | 'restaurant_address'
const SRC_KEY: Record<SrcCol, string> = { restaurant_name: 'demo_src_name', restaurant_address: 'demo_src_addr' }

/** 시범 상품의 원래 상호·주소를 읽는 SQL 식. 아직 안 가린 상품은 상품 칸 그대로다. */
export function demoSrcSql(col: SrcCol, alias = 'p'): string {
  return `COALESCE((SELECT sm.value FROM product_supply_meta sm WHERE sm.product_id = ${alias}.id AND sm.key = '${SRC_KEY[col]}'), ${alias}.${col})`
}

/** "부산 연제구 중앙천로39번길 13" → { area: "부산 연제구", gu: "연제구" } */
export function areaOf(address: string | null | undefined): { area: string; gu: string } {
  const tok = String(address || '').trim().split(/\s+/).filter(Boolean)
  let last = 0
  for (let i = 1; i < Math.min(tok.length, 3); i++) if (/[시군구]$/.test(tok[i])) last = i
  return { area: tok.slice(0, last + 1).join(' '), gu: tok[last] || '' }
}

const SUFFIX: Record<string, string> = { meal_voucher: ' 전문점', beauty_voucher: '샵', home_voucher: ' 업체', etc_voucher: ' 센터' }
const PLAIN: Record<string, string> = { meal_voucher: '식당', beauty_voucher: '뷰티샵', stay_voucher: '숙소', home_voucher: '방문 서비스', etc_voucher: '매장' }

/** 화면에 쓸 이름. 업종을 알면 "연제구 베이커리", 모르면 "연제구 식당". */
export function demoAliasName(address: string | null | undefined, category: string | null | undefined, biz: string | null | undefined): string {
  const cat = String(category || '')
  const b = String(biz || '').trim()
  const kind = cat === 'stay_voucher' || !b ? (PLAIN[cat] || '매장') : /(카페|베이커리|샵|실|원|장|관|방)$/.test(b) ? b : b + (SUFFIX[cat] || ' 매장')
  return `${areaOf(address).gu} ${kind}`.trim()
}

/** 글 속의 실제 상호를 "이 가게" 로 바꾼다. 뒤에 붙은 조사도 받침에 맞춘다. */
export function maskStoreName(text: string | null, store: string): string | null {
  const s = store.trim()
  if (!text || s.length < 2 || !text.includes(s)) return text
  const josa: Record<string, string> = { 은: '는', 는: '는', 이: '가', 가: '가', 을: '를', 를: '를', 과: '와', 와: '와', 으로: '로', 로: '로', 이에요: '예요', 예요: '예요' }
  const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.replace(new RegExp(`${esc}(으로|이에요|예요|[은는이가을를과와로](?=[\\s,.]|$))?`, 'g'), (_m, j?: string) => '이 가게' + (j ? josa[j] : ''))
}

interface Row {
  id: number; category: string | null; restaurant_name: string; restaurant_address: string | null; restaurant_phone: string | null
  restaurant_lat: number | null; restaurant_lng: number | null; description: string | null; long_description: string | null; biz: string | null
}

const round3 = (n: number | null) => (n == null ? null : Math.round(Number(n) * 1000) / 1000)

/** 아직 실제 상호가 남은 시범 상품을 가린다. `onlyId` 를 주면 그 상품만(만들거나 바꾼 직후). 가린 수를 돌려준다. */
export async function hideDemoStores(DB: D1Database, opts: { limit?: number; onlyId?: number } = {}): Promise<number> {
  await ensureSupplyMetaTable(DB)
  const { results } = await DB.prepare(
    `SELECT p.id, p.category, p.restaurant_name, p.restaurant_address, p.restaurant_phone, p.restaurant_lat, p.restaurant_lng,
            p.description, p.long_description,
            (SELECT value FROM product_supply_meta b WHERE b.product_id = p.id AND b.key = 'demo_biz') AS biz
       FROM products p
      WHERE p.slug LIKE 'demo-%' AND p.seller_id IS NULL AND TRIM(COALESCE(p.restaurant_name,'')) <> ''
        AND NOT EXISTS (SELECT 1 FROM product_supply_meta m WHERE m.product_id = p.id AND m.key = 'demo_alias' AND m.value = p.restaurant_name)
        ${opts.onlyId ? 'AND p.id = ?' : ''}
      ORDER BY COALESCE(p.is_active,1) DESC, p.id LIMIT ?`,
  ).bind(...(opts.onlyId ? [opts.onlyId] : []), Math.max(1, opts.limit ?? 400)).all<Row>()
  const rows = results || []
  const area = (r: Row) => areaOf(r.restaurant_address).area || null
  // 한 상품의 원본 보관과 가리기를 같은 batch(트랜잭션)에 둔다. 하나가 실패하면 둘 다 안 되고 다음 회차에 다시 한다(원본을 잃지 않는다).
  for (let i = 0; i < rows.length; i += 10) {
    await DB.batch(rows.slice(i, i + 10).flatMap((r) => {
      const alias = demoAliasName(r.restaurant_address, r.category, r.biz)
      const keep: Array<[string, unknown]> = [
        ['demo_src_name', r.restaurant_name], ['demo_src_addr', r.restaurant_address], ['demo_src_phone', r.restaurant_phone],
        ['demo_src_lat', r.restaurant_lat], ['demo_src_lng', r.restaurant_lng], ['demo_alias', alias],
      ]
      return [
        ...keep.map(([k, v]) => DB.prepare(
          `INSERT INTO product_supply_meta (product_id, key, value, updated_at) VALUES (?, ?, ?, datetime('now'))
           ON CONFLICT(product_id, key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
        ).bind(r.id, k, v == null ? null : String(v))),
        DB.prepare(
          `UPDATE products SET restaurant_name = ?, restaurant_address = ?, restaurant_phone = NULL, restaurant_lat = ?, restaurant_lng = ?,
             description = ?, long_description = ?, updated_at = datetime('now') WHERE id = ?`,
        ).bind(alias, area(r), round3(r.restaurant_lat), round3(r.restaurant_lng),
          maskStoreName(r.description, r.restaurant_name), maskStoreName(r.long_description, r.restaurant_name), r.id),
        ...(r.category === 'stay_voucher' ? [DB.prepare(
          `UPDATE product_stay_info SET address = ?, address_detail = NULL, latitude = ?, longitude = ? WHERE product_id = ?`,
        ).bind(area(r), round3(r.restaurant_lat), round3(r.restaurant_lng), r.id)] : []),
      ]
    }))
  }
  return rows.length
}
