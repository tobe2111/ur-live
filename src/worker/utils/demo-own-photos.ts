/**
 * 🗺️ **2026-12-24 대표 "업종 그림이 아니라 예전에 쓰던 네이버/카카오맵 사진들로 써야지"** → 견본은 보관해 둔 원래 가게 사진을 쓴다
 *   (`restoreDemoStorePhotos`). 새로 긁어 오지는 않는다. 보관본이 없는 견본만 아래 업종 그림으로 남는다.
 *
 * 🎨 (같은 날 앞선 결정, 보관본이 없을 때의 규칙) 사진 대신 업종 그림을 쓴다 (2026-12-24 대표 "지금 AI로 만든 사진들은 위험한데? 이용권들" → "사진만 바꾸기").
 *
 * 2026-12-22 에 실제 가게 사진을 걷어내고 우리가 만든(생성) 음식·매장 사진을 넣었다. 그런데 상품에는 실제 가게 이름과
 * 주소가 적혀 있어서, 손님은 만든 사진을 **그 가게의 실제 음식**으로 읽는다. 이제 도형으로 그린 그림(`public/assets/pass-art/`,
 * 굽는 도구 `scripts/pass-art/build.mjs`)만 쓰고, 맞는 그림이 없는 이름은 올리지 않는다.
 *
 * - 맨 처음 가게 사진 주소는 어드민 메타(`demo_src_image` · `demo_src_images`)에 있다. 만든 사진을 걷을 때 덮지 않는다.
 * - 가게 소개(`long_description`)는 그 가게 사진을 보고 쓴 글이라 함께 내린다(`demo_src_long`).
 * - 그림을 바꾸면 파일 이름의 `v1` 을 올린다. `/assets/*` 는 1년 캐시다.
 * ⚠️ 못 보는 것: 그림과 이름이 어울리는지. 새 이름을 더하면 규칙과 그림을 같이 더하고 눈으로 본다.
 */
import { ensureSupplyMetaTable } from './product-supply-meta'
import { isBlockedPhotoUrl } from './blocked-photo-hosts'

export const DEMO_PHOTO_DIR = '/assets/pass-art/'
/** 2026-12-22~24 에 쓰던 만든 사진 자리. 가게 원본이 아니므로 메타에 보관하지 않는다. */
const OLD_MADE_DIR = '/assets/deals/'
/** 파일 이름 → 주소. */
export const demoPhotoUrl = (key: string): string => `${DEMO_PHOTO_DIR}${key}-v1.webp`

/** 위에서부터 처음 맞는 줄을 쓴다. 넓은 말(파스타, 샤브)은 좁은 말 아래에 둔다. */
const RULES: ReadonlyArray<readonly [cat: string, name: RegExp, art: string]> = [
  ['meal_voucher', /소금빵/, 'bread'],
  ['meal_voucher', /인기빵/, 'bread'],
  ['meal_voucher', /케이크 홀/, 'cake'],
  ['meal_voucher', /브런치/, 'brunch'],
  ['meal_voucher', /프렌치토스트/, 'brunch'],
  ['meal_voucher', /곱창전골/, 'pot'],
  ['meal_voucher', /곱창/, 'grill'],
  ['meal_voucher', /국밥/, 'soup'],
  ['meal_voucher', /항정살|목살/, 'grill'],
  ['meal_voucher', /삼겹살|흑돼지/, 'grill'],
  ['meal_voucher', /월남쌈/, 'rolls'],
  ['meal_voucher', /샤브/, 'pot'],
  ['meal_voucher', /오마카세/, 'sushi'],
  ['meal_voucher', /초밥/, 'sushi'],
  ['meal_voucher', /분짜/, 'noodle'],
  ['meal_voucher', /쌀국수/, 'noodle'],
  ['meal_voucher', /보쌈/, 'meatplate'],
  ['meal_voucher', /치킨 \+ 생맥주/, 'beer'],
  ['meal_voucher', /라떼/, 'coffee'],
  ['meal_voucher', /핸드드립/, 'coffee'],
  ['meal_voucher', /시그니처 디저트/, 'cake'],
  ['meal_voucher', /투움바|감바스/, 'pasta'],
  ['meal_voucher', /화덕피자/, 'pizza'],
  ['meal_voucher', /마르게리타|고르곤졸라/, 'pizza'],
  ['meal_voucher', /파스타/, 'pasta'],
  ['meal_voucher', /육회/, 'meatplate'],
  ['meal_voucher', /한우 런치/, 'meatplate'],
  ['meal_voucher', /한우/, 'meatplate'],
  ['beauty_voucher', /네일|패디|젤 \+/, 'nail'],
  ['beauty_voucher', /커트|염색|다운펌/, 'hair'],
  ['beauty_voucher', /속눈썹/, 'lash'],
  ['beauty_voucher', /왁싱/, 'spa'],
  ['beauty_voucher', /아쿠아필/, 'skin'],
  ['beauty_voucher', /광채|등 관리/, 'spa'],
  ['etc_voucher', /도자기/, 'pottery'],
  ['etc_voucher', /만화카페|커플석/, 'book'],
  ['etc_voucher', /테마|방탈출/, 'escape'],
  ['etc_voucher', /미용/, 'paw'],
  ['home_voucher', /2in1|스탠드/, 'aircon'],
  ['home_voucher', /벽걸이/, 'aircon'],
  ['home_voucher', /이사청소/, 'clean'],
  ['home_voucher', /입주청소/, 'clean'],
  ['stay_voucher', /텐트|리버뷰|불멍/, 'tent'],
  ['stay_voucher', /별빛/, 'stay'],
  ['stay_voucher', /풀빌라/, 'stay'],
  ['stay_voucher', /오션뷰/, 'stay'],
  ['stay_voucher', /한옥/, 'stay'],
  ['stay_voucher', /부티크/, 'stay'],
  ['stay_voucher', /룸|스위트|독채|숙박/, 'stay'],
]

/** 규칙이 쓰는 파일 이름 전부(시험이 실제 파일과 대조한다). */
export const DEMO_PHOTO_KEYS: readonly string[] = [...new Set(RULES.flatMap((r) => [`${r[2]}-1`, `${r[2]}-2`]))]

/**
 * 이 이름에 맞는 업종 그림 한 장. 맞는 그림이 없으면 빈 배열(그 상품은 올리지 않는다).
 * `seed`(상품 번호)로 바탕색을 갈라서 같은 업종이 목록에 나란히 있어도 덜 단조롭다.
 */
export function demoOwnPhotos(name: string | null | undefined, category: string | null | undefined, seed = 0): string[] {
  const n = String(name || '')
  const hit = RULES.find(([cat, re]) => cat === category && re.test(n))
  if (!hit) return []
  return [demoPhotoUrl(`${hit[2]}-${(Math.abs(Math.trunc(seed)) % 2) + 1}`)]
}

interface Row { id: number; name: string | null; category: string | null; image_url: string | null; images: string | null; long_description: string | null; is_active: number | null }

const keepMeta = (DB: D1Database, id: number, key: string, value: string | null) => DB.prepare(
  `INSERT INTO product_supply_meta (product_id, key, value, updated_at) VALUES (?, ?, ?, datetime('now'))
   ON CONFLICT(product_id, key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
).bind(id, key, value)

/** 되돌려도 되는 주소인가. 우리가 만든 것 · 언론사와 스톡 · 자리표시 사진은 가게 사진이 아니다. */
const isStorePhoto = (u: unknown): u is string => typeof u === 'string' && /^(https?:\/\/|\/api\/media\/)/.test(u) && !u.includes('picsum.photos') && !isBlockedPhotoUrl(u)

/**
 * 🗺️ 보관해 둔 원래 가게 사진(네이버지도 · 카카오맵)을 견본에 되돌린다. 상품마다 한 번이고 표시(`demo_store_photo`)를 남긴다.
 * 표시가 있으면 `applyDemoOwnPhotos` 가 다시 그림으로 덮지 않는다(이관 회차가 주소를 우리 저장소로 바꿔도 그대로다).
 * 가게 소개 글은 되돌리지 않는다. 객실은 원래 사진 기록이 없어 그 숙소 사진을 쓴다.
 */
export async function restoreDemoStorePhotos(DB: D1Database, limit = 400): Promise<number> {
  await ensureSupplyMetaTable(DB)
  const { results } = await DB.prepare(
    `SELECT p.id, p.category, c.value AS cover, g.value AS gallery
       FROM products p
       JOIN product_supply_meta c ON c.product_id = p.id AND c.key = 'demo_src_image'
       LEFT JOIN product_supply_meta g ON g.product_id = p.id AND g.key = 'demo_src_images'
      WHERE p.slug LIKE 'demo-%' AND p.seller_id IS NULL
        AND (p.image_url LIKE '${DEMO_PHOTO_DIR}%' OR p.image_url LIKE '${OLD_MADE_DIR}%')
        AND NOT EXISTS (SELECT 1 FROM product_supply_meta s WHERE s.product_id = p.id AND s.key = 'demo_store_photo')
      ORDER BY COALESCE(p.is_active,1) DESC, p.id LIMIT ?`,
  ).bind(limit).all<{ id: number; category: string | null; cover: string | null; gallery: string | null }>()
  const rows = results || []
  let restored = 0
  for (let i = 0; i < rows.length; i += 10) {
    await DB.batch(rows.slice(i, i + 10).flatMap((r) => {
      let gallery: unknown = []
      try { gallery = JSON.parse(r.gallery || '[]') } catch { /* 못 읽는 갤러리는 대표 사진만 */ }
      const photos = [...new Set([r.cover, ...(Array.isArray(gallery) ? gallery : [])].filter(isStorePhoto))]
      if (!photos.length) return [keepMeta(DB, r.id, 'demo_store_photo', 'none')] // 되돌릴 사진이 없다. 그림을 그대로 둔다
      restored++
      const list = JSON.stringify(photos)
      return [
        keepMeta(DB, r.id, 'demo_store_photo', '1'),
        DB.prepare(`UPDATE products SET image_url = ?, images = ?, updated_at = datetime('now') WHERE id = ?`).bind(photos[0], list, r.id),
        ...(r.category === 'stay_voucher' ? [DB.prepare(`UPDATE product_stay_rooms SET image_urls = ? WHERE product_id = ?`).bind(list, r.id)] : []),
      ]
    }))
  }
  return restored
}

/**
 * 아직 우리 사진이 아닌 시범 상품을 바꾼다. `onlyId` 를 주면 그 상품만(만든 직후). 다 바뀌면 SELECT 1회로 끝난다.
 * 맞는 사진이 없는 상품은 노출 중이면 내린다(지우지 않는다).
 */
export async function applyDemoOwnPhotos(DB: D1Database, opts: { limit?: number; onlyId?: number } = {}): Promise<{ applied: number; hidden: number }> {
  await ensureSupplyMetaTable(DB)
  const { results } = await DB.prepare(
    `SELECT p.id, p.name, p.category, p.image_url, p.images, p.long_description, p.is_active
       FROM products p
      WHERE p.slug LIKE 'demo-%' AND p.seller_id IS NULL
        AND (COALESCE(p.image_url,'') NOT LIKE '${DEMO_PHOTO_DIR}%' OR COALESCE(p.images,'') NOT LIKE '["${DEMO_PHOTO_DIR}%'
             OR NOT EXISTS (SELECT 1 FROM product_supply_meta f WHERE f.product_id = p.id AND f.key = 'demo_photo_for' AND f.value = p.name))
        AND NOT EXISTS (SELECT 1 FROM product_supply_meta s WHERE s.product_id = p.id AND s.key = 'demo_store_photo' AND s.value = '1')
        AND NOT EXISTS (SELECT 1 FROM product_supply_meta m WHERE m.product_id = p.id AND m.key = 'demo_no_own_photo' AND m.value = p.name)
        ${opts.onlyId ? 'AND p.id = ?' : ''}
      ORDER BY COALESCE(p.is_active,1) DESC, p.id LIMIT ?`,
  ).bind(...(opts.onlyId ? [opts.onlyId] : []), Math.max(1, opts.limit ?? 400)).all<Row>()
  const out = { applied: 0, hidden: 0 }
  const rows = results || []
  // 원본 보관과 교체를 같은 batch(트랜잭션)에 둔다. 하나가 실패하면 둘 다 안 되고 다음 회차에 다시 한다.
  for (let i = 0; i < rows.length; i += 10) {
    const part = rows.slice(i, i + 10)
    const n = { applied: 0, hidden: 0 }
    const stays = part.filter((r) => r.category === 'stay_voucher').map((r) => r.id)
    const rooms = !stays.length ? [] : (await DB.prepare(
      `SELECT id, product_id, name FROM product_stay_rooms WHERE product_id IN (${stays.map(() => '?').join(',')})`, // d1-bind-ok: 한 묶음 10개까지
    ).bind(...stays).all<{ id: number; product_id: number; name: string | null }>()).results || []
    await DB.batch(part.flatMap((r) => {
      const photos = demoOwnPhotos(r.name, r.category, r.id)
      if (!photos.length) {
        // 다시 보지 않게 이름을 적어 둔다. 이름이 바뀌면 다시 본다. 사람이 다시 켜도 그 뜻을 뒤집지 않는다.
        const mark = keepMeta(DB, r.id, 'demo_no_own_photo', r.name || '')
        if ((r.is_active ?? 1) !== 1) return [mark]
        n.hidden++
        return [mark, DB.prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`).bind(r.id)]
      }
      n.applied++
      const own = [DEMO_PHOTO_DIR, OLD_MADE_DIR].some((d) => (r.image_url || '').startsWith(d))
      return [
        keepMeta(DB, r.id, 'demo_photo_for', r.name), // 이름이 바뀌면 사진도 다시 고른다
        ...(own ? [] : [keepMeta(DB, r.id, 'demo_src_image', r.image_url), keepMeta(DB, r.id, 'demo_src_images', r.images)]),
        ...(r.long_description ? [keepMeta(DB, r.id, 'demo_src_long', r.long_description)] : []),
        DB.prepare(`UPDATE products SET image_url = ?, images = ?, long_description = NULL, updated_at = datetime('now') WHERE id = ?`)
          .bind(photos[0], JSON.stringify(photos), r.id),
        // 객실 사진은 객실 이름으로 고르고, 맞는 사진이 없는 객실은 상품 사진을 쓴다.
        ...rooms.filter((x) => x.product_id === r.id).map((x) => {
          const pics = demoOwnPhotos(x.name, 'stay_voucher', x.id)
          return DB.prepare(`UPDATE product_stay_rooms SET image_urls = ? WHERE id = ?`).bind(JSON.stringify(pics.length ? pics : photos), x.id)
        }),
      ]
    }))
    out.applied += n.applied
    out.hidden += n.hidden
  }
  return out
}
