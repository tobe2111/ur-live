/**
 * 📷 시범 상품 사진은 **우리가 만든 사진**만 쓴다 (2026-12-22 대표 "응 추천한 대로 세 가지 모두 진행해줘").
 *
 * 종전에는 카카오·네이버에서 실제 가게 사진을 받아 썼다. 상호와 주소를 가린 뒤에도 사진 속 간판과 매장 모습으로
 * 어느 가게인지 알 수 있었고, 우리와 계약하지 않은 가게의 사진이다. 이제 상품 이름에 맞는 우리 사진
 * (`public/assets/deals/`)을 쓰고, 맞는 사진이 없는 이름은 올리지 않는다.
 *
 * - 원래 사진 주소는 지우지 않고 어드민 메타(`demo_src_image` · `demo_src_images`)에 보관한다. 화면에는 안 나간다.
 * - 가게 소개(`long_description`)는 그 가게 사진을 보고 쓴 글이라 사진과 함께 내린다(`demo_src_long`).
 * - 사진을 바꾸면 파일 이름의 `v1` 을 올린다. `/assets/*` 는 1년 캐시다.
 * ⚠️ 못 보는 것: 사진과 이름이 어울리는지. 새 이름을 더하면 규칙과 사진을 같이 더하고 눈으로 본다.
 */
import { ensureSupplyMetaTable } from './product-supply-meta'

export const DEMO_PHOTO_DIR = '/assets/deals/'
/** 파일 이름 → 주소. */
export const demoPhotoUrl = (key: string): string => `${DEMO_PHOTO_DIR}${key}-v1.webp`

/** 위에서부터 처음 맞는 줄을 쓴다. 넓은 말(파스타, 샤브)은 좁은 말 아래에 둔다. */
const RULES: ReadonlyArray<readonly [cat: string, name: RegExp, keys: readonly string[]]> = [
  ['meal_voucher', /소금빵/, ['salt-bread']],
  ['meal_voucher', /인기빵/, ['bread-box']],
  ['meal_voucher', /케이크 홀/, ['cake-americano']],
  ['meal_voucher', /브런치/, ['brunch', 'brunch-2']],
  ['meal_voucher', /프렌치토스트/, ['french-toast']],
  ['meal_voucher', /곱창전골/, ['gopchang-stew']],
  ['meal_voucher', /곱창/, ['gopchang-grill']],
  ['meal_voucher', /국밥/, ['gukbap']],
  ['meal_voucher', /항정살|목살/, ['hangjeongsal']],
  ['meal_voucher', /삼겹살|흑돼지/, ['samgyeopsal']],
  ['meal_voucher', /월남쌈/, ['wolnamssam']],
  ['meal_voucher', /샤브/, ['mushroom-shabu']],
  ['meal_voucher', /오마카세/, ['omakase', 'omakase-2']],
  ['meal_voucher', /초밥/, ['sushi-set']],
  ['meal_voucher', /분짜/, ['bun-cha']],
  ['meal_voucher', /쌀국수/, ['pho']],
  ['meal_voucher', /보쌈/, ['bossam']],
  ['meal_voucher', /치킨 \+ 생맥주/, ['chicken-beer']],
  ['meal_voucher', /라떼/, ['latte-cake']],
  ['meal_voucher', /핸드드립/, ['hand-drip']],
  ['meal_voucher', /시그니처 디저트/, ['ade-dessert']],
  ['meal_voucher', /투움바|감바스/, ['toowoomba']],
  ['meal_voucher', /화덕피자/, ['pizza-pasta']],
  ['meal_voucher', /마르게리타|고르곤졸라/, ['pizza-half']],
  ['meal_voucher', /파스타/, ['pasta-risotto']],
  ['meal_voucher', /육회/, ['yukhoe']],
  ['meal_voucher', /한우 런치/, ['beef-lunch']],
  ['meal_voucher', /한우/, ['hanwoo-platter', 'hanwoo-platter-2']],
  ['beauty_voucher', /네일|패디|젤 \+/, ['nail']],
  ['beauty_voucher', /커트|염색|다운펌/, ['hair']],
  ['beauty_voucher', /속눈썹/, ['eyelash']],
  ['beauty_voucher', /왁싱/, ['waxing', 'waxing-2']],
  ['beauty_voucher', /아쿠아필/, ['skincare-2']],
  ['beauty_voucher', /광채|등 관리/, ['skincare']],
  ['etc_voucher', /도자기/, ['pottery']],
  ['etc_voucher', /만화카페|커플석/, ['comic-cafe', 'comic-cafe-2']],
  ['etc_voucher', /테마|방탈출/, ['escape-room']],
  ['etc_voucher', /미용/, ['pet-grooming']],
  ['home_voucher', /2in1|스탠드/, ['aircon-stand']],
  ['home_voucher', /벽걸이/, ['aircon-wall', 'aircon-wall-2']],
  ['home_voucher', /이사청소/, ['clean-studio']],
  ['home_voucher', /입주청소/, ['clean-apartment', 'clean-apartment-2', 'clean-apartment-3']],
  ['stay_voucher', /텐트|리버뷰|불멍/, ['stay-tent', 'stay-tent-2']],
  ['stay_voucher', /별빛/, ['stay-starlight']],
  ['stay_voucher', /풀빌라/, ['stay-poolvilla']],
  ['stay_voucher', /오션뷰/, ['stay-ocean', 'stay-ocean-2']],
  ['stay_voucher', /한옥/, ['stay-hanok']],
  ['stay_voucher', /부티크/, ['stay-boutique']],
  ['stay_voucher', /룸|스위트|독채|숙박/, ['stay-standard', 'stay-standard-2', 'stay-standard-3']],
]

/** 규칙이 쓰는 파일 이름 전부(시험이 실제 파일과 대조한다). */
export const DEMO_PHOTO_KEYS: readonly string[] = [...new Set(RULES.flatMap((r) => r[2]))]

/**
 * 이 이름에 맞는 우리 사진. 첫 장이 대표 사진이다. 맞는 사진이 없으면 빈 배열(그 상품은 올리지 않는다).
 * `seed`(상품 번호)로 첫 장을 돌려서 같은 이름이 목록에 나란히 있어도 사진이 갈린다.
 */
export function demoOwnPhotos(name: string | null | undefined, category: string | null | undefined, seed = 0): string[] {
  const n = String(name || '')
  const hit = RULES.find(([cat, re]) => cat === category && re.test(n))
  if (!hit) return []
  const at = Math.abs(Math.trunc(seed)) % hit[2].length
  return [...hit[2].slice(at), ...hit[2].slice(0, at)].map(demoPhotoUrl)
}

interface Row { id: number; name: string | null; category: string | null; image_url: string | null; images: string | null; long_description: string | null; is_active: number | null }

const keepMeta = (DB: D1Database, id: number, key: string, value: string | null) => DB.prepare(
  `INSERT INTO product_supply_meta (product_id, key, value, updated_at) VALUES (?, ?, ?, datetime('now'))
   ON CONFLICT(product_id, key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
).bind(id, key, value)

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
      const own = (r.image_url || '').startsWith(DEMO_PHOTO_DIR)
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
