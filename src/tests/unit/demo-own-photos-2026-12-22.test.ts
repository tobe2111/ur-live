/**
 * 🎨 시범 상품에는 사진 대신 업종 그림만 쓴다 (2026-12-24 대표 "사진만 바꾸기"). 종전(12-22)엔 우리가 만든 사진이었다.
 *   진짜 SQLite 와 실제 파일로 판정한다. ⚠️ 못 막는 것: 사진이 이름과 어울리는지(눈으로 본다) · 라이브 D1 의 실제 행.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { applyDemoOwnPhotos, restoreDemoStorePhotos, DEMO_PHOTO_KEYS, demoOwnPhotos, demoPhotoUrl } from '@/worker/utils/demo-own-photos'
import { CATEGORY_PALETTE } from '@/shared/category-palette'
import { stripComments } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const code = (p: string) => stripComments(readFileSync(p, 'utf8'))
let db: InstanceType<typeof DatabaseSync>
type Stmt = { run: () => Promise<{ meta: { changes: number } }> }
const D1 = () => ({
  prepare(sql: string) {
    let args: unknown[] = []
    const api = {
      bind(...v: unknown[]) { args = v; return api },
      async all() { return { results: db.prepare(sql).all(...(args as never[])) } },
      async first() { return db.prepare(sql).get(...(args as never[])) ?? null },
      async run() { return { meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } } },
    }
    return api
  },
  async batch(s: Stmt[]) { const out = []; for (const x of s) out.push(await x.run()); return out },
}) as never
const P = (id: number) => db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown>
const meta = (id: number, k: string) => (db.prepare('SELECT value FROM product_supply_meta WHERE product_id = ? AND key = ?').get(id, k) as { value: string } | undefined)?.value

/** 2026-12-22 라이브에 올라와 있던 시범 상품 이름 전부(중복 제거). 하나라도 사진을 못 찾으면 배포 뒤 그 상품이 조용히 내려간다. */
const LIVE: Array<[string, string]> = [["beauty_voucher", "등 관리 1회 (스크럽+팩)"], ["beauty_voucher", "브라질리언 왁싱 1회"], ["beauty_voucher", "뿌리염색 + 손상모 클리닉"], ["beauty_voucher", "속눈썹 연장 풀세트 + 리터치"], ["beauty_voucher", "속눈썹 펌 (클리닉 포함)"], ["beauty_voucher", "아쿠아필 1회 (모공 집중)"], ["beauty_voucher", "전신 왁싱 패키지"], ["beauty_voucher", "진정 광채 관리 1회 (60분)"], ["beauty_voucher", "팔 + 다리 왁싱 세트"], ["beauty_voucher", "패디큐어 풀케어"], ["etc_voucher", "공포 테마 2인 (야간)"], ["etc_voucher", "도자기 원데이 클래스 2인"], ["etc_voucher", "만화카페 4시간 + 음료 2잔"], ["etc_voucher", "반려견 종합 미용 (목욕+커트)"], ["etc_voucher", "스파 + 베이직 미용"], ["etc_voucher", "커플석 3시간 + 음료 2잔"], ["home_voucher", "2in1 (스탠드+벽걸이) 세척"], ["home_voucher", "벽걸이 에어컨 완전분해 세척"], ["home_voucher", "스탠드 에어컨 완전분해 세척"], ["home_voucher", "이사청소 10평대 원룸"], ["home_voucher", "입주청소 20평대 (베란다·창틀 포함)"], ["home_voucher", "입주청소 30평대 (새집증후군 케어)"], ["meal_voucher", "고르곤졸라 + 마르게리타 반반"], ["meal_voucher", "곱빼기 쌀국수 2인 + 짜조"], ["meal_voucher", "곱창 모둠 2인 + 볶음밥"], ["meal_voucher", "곱창전골 2인 (사리 포함)"], ["meal_voucher", "국밥 2인 + 수육 小"], ["meal_voucher", "런치 파스타 코스 2인"], ["meal_voucher", "모둠초밥 2인 세트 (우동 포함)"], ["meal_voucher", "버섯 샤브 2인 (칼국수 포함)"], ["meal_voucher", "베이커리 인기빵 6종 박스"], ["meal_voucher", "보쌈 정식 2인"], ["meal_voucher", "소금빵 5개 세트"], ["meal_voucher", "숙성 삼겹살 2인 세트 (된찌 포함)"], ["meal_voucher", "스시 디너 오마카세"], ["meal_voucher", "시그니처 라떼 2잔 + 케이크"], ["meal_voucher", "쌀국수 + 분짜 2인 세트"], ["meal_voucher", "월남쌈 + 샤브 2인 세트"], ["meal_voucher", "음료 2잔 + 시그니처 디저트"], ["meal_voucher", "제주 흑돼지 모둠구이 2인"], ["meal_voucher", "주말 브런치 2인 세트"], ["meal_voucher", "초밥 오마카세 런치 코스"], ["meal_voucher", "치킨 + 생맥주 2잔 세트"], ["meal_voucher", "케이크 홀 + 아메리카노 2잔"], ["meal_voucher", "투움바 + 감바스 2인 세트"], ["meal_voucher", "파스타 + 리조또 2인 세트"], ["meal_voucher", "프렌치토스트 + 커피 2인"], ["meal_voucher", "한우 런치 정식 2인"], ["meal_voucher", "한우 모둠 2인 스페셜"], ["meal_voucher", "한우 육회 + 등심 구이 세트"], ["meal_voucher", "항정살 + 목살 반반 세트"], ["meal_voucher", "핸드드립 2잔 + 오늘의 디저트"], ["meal_voucher", "화덕피자 + 파스타 2인 세트"], ["stay_voucher", "주말 1박 숙박권 (스탠다드 룸)"], ["stay_voucher", "주말 1박 숙박권 (스탠다드 텐트)"], ["stay_voucher", "평일 1박 숙박권 (스탠다드 룸)"], ["stay_voucher", "평일 1박 숙박권 (스탠다드 텐트)"], ["stay_voucher", "평일 1박 숙박권 (프리미엄 별빛 스위트)"], ["stay_voucher", "평일 1박 숙박권 (프리미엄 부티크 스위트)"], ["stay_voucher", "평일 1박 숙박권 (프리미엄 숲속 풀빌라 독채)"], ["stay_voucher", "평일 1박 숙박권 (프리미엄 오션뷰 스위트)"], ["stay_voucher", "평일 1박 숙박권 (프리미엄 한옥 스위트)"]]

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, slug TEXT, seller_id INTEGER, category TEXT, name TEXT, is_active INTEGER DEFAULT 1, image_url TEXT, images TEXT, long_description TEXT, updated_at TEXT);
    CREATE TABLE product_supply_meta (product_id INTEGER, key TEXT, value TEXT, updated_at TEXT, PRIMARY KEY (product_id, key));
    CREATE TABLE product_stay_rooms (id INTEGER PRIMARY KEY, product_id INTEGER, name TEXT, image_urls TEXT);
    INSERT INTO products (id,slug,seller_id,category,name,image_url,images,long_description) VALUES
      (1,'demo-deal-1',NULL,'meal_voucher','소금빵 5개 세트','https://store.example/front.jpg','["https://store.example/front.jpg"]','사진 보고 쓴 소개'),
      (2,NULL,34,'meal_voucher','소금빵 5개 세트','https://media.ur-team.com/real.webp','[]','진짜 매장 소개'),
      (3,'demo-stay-1',NULL,'stay_voucher','오션뷰 1박','https://store.example/room.jpg','[]',NULL),
      (4,'demo-linkshop-1',NULL,'food','참기름 선물세트','https://store.example/hall.jpg','[]',NULL);
    INSERT INTO product_stay_rooms VALUES (11,3,'스탠다드 룸','["https://store.example/a.jpg"]'),(12,3,'이름 없는 방','["https://store.example/b.jpg"]');
  `)
})

describe('사진 목록', () => {
  it('① 규칙이 쓰는 파일이 전부 있고, 화면에 쓸 만큼 가볍다', () => {
    expect(DEMO_PHOTO_KEYS.length).toBeGreaterThan(40)
    for (const k of DEMO_PHOTO_KEYS) {
      const f = `public${demoPhotoUrl(k)}`
      expect(existsSync(f), f).toBe(true)
      expect(statSync(f).size, f).toBeLessThan(220_000)
    }
  })
  it('② 지금 올라와 있는 시범 상품은 모두 사진을 찾는다', () => {
    expect(LIVE.length).toBeGreaterThan(50)
    expect(LIVE.filter(([cat, name]) => demoOwnPhotos(name, cat).length === 0)).toEqual([])
  })
  it('③ 같은 업종이 나란히 있으면 바탕이 갈리고, 모르는 이름은 비운다', () => {
    expect(demoOwnPhotos('입주청소 20평', 'home_voucher', 1)[0]).not.toBe(demoOwnPhotos('입주청소 20평', 'home_voucher', 2)[0])
    expect(demoOwnPhotos('족발 대', 'meal_voucher')).toEqual([])
    expect(demoOwnPhotos('소금빵', 'beauty_voucher')).toEqual([])
  })
  it('③-2 만든 사진(`/assets/deals/`)은 어떤 이름에도 안 나간다. 색은 카테고리 팔레트와 같다', () => {
    for (const [cat, name] of LIVE) for (const seed of [1, 2]) expect(demoOwnPhotos(name, cat, seed).join()).toMatch(/^\/assets\/pass-art\/[a-z]+-[12]-v1\.webp$/)
    const src = readFileSync('scripts/pass-art/build.mjs', 'utf8')
    for (const c of Object.values(CATEGORY_PALETTE)) expect(src).toContain(`['${c.main}', '${c.dark}']`)
  })
})

describe('이미 올라간 시범 상품 바꾸기', () => {
  it('④ 사진이 우리 것으로 바뀌고 원본 주소와 소개는 어드민 메타에 남는다', async () => {
    expect(await applyDemoOwnPhotos(D1())).toEqual({ applied: 2, hidden: 1 })
    expect(P(1)).toMatchObject({ image_url: '/assets/pass-art/bread-2-v1.webp', long_description: null, is_active: 1 })
    expect(meta(1, 'demo_src_image')).toBe('https://store.example/front.jpg')
    expect(meta(1, 'demo_src_long')).toBe('사진 보고 쓴 소개')
  })
  it('⑤ 진짜 매장은 건드리지 않는다', async () => {
    const before = P(2)
    await applyDemoOwnPhotos(D1())
    expect(P(2)).toEqual(before)
  })
  it('⑥ 객실 사진도 바뀐다. 이름을 모르는 방은 숙소 사진을 쓴다', async () => {
    await applyDemoOwnPhotos(D1())
    const pics = (id: number) => (db.prepare('SELECT image_urls AS v FROM product_stay_rooms WHERE id = ?').get(id) as { v: string }).v
    expect(pics(11)).toContain('/assets/pass-art/stay-')
    expect(pics(12)).toContain('/assets/pass-art/stay-')
    expect(pics(11) + pics(12)).not.toContain('store.example')
  })
  it('⑦ 맞는 사진이 없는 상품은 지우지 않고 내린다. 사람이 다시 켜면 그대로 둔다', async () => {
    await applyDemoOwnPhotos(D1())
    expect(P(4)).toMatchObject({ is_active: 0, image_url: 'https://store.example/hall.jpg' })
    db.exec('UPDATE products SET is_active = 1 WHERE id = 4')
    expect(await applyDemoOwnPhotos(D1())).toEqual({ applied: 0, hidden: 0 })
    expect(P(4).is_active).toBe(1)
  })
  it('⑧ 두 번째는 할 일이 없고, 이름이 바뀌면 사진도 다시 고른다. 처음 원본은 덮지 않는다', async () => {
    await applyDemoOwnPhotos(D1())
    expect(await applyDemoOwnPhotos(D1())).toEqual({ applied: 0, hidden: 0 })
    db.exec("UPDATE products SET name = '돼지국밥 2인' WHERE id = 1")
    expect(await applyDemoOwnPhotos(D1())).toEqual({ applied: 1, hidden: 0 })
    expect(P(1).image_url).toBe('/assets/pass-art/soup-2-v1.webp')
    expect(meta(1, 'demo_src_image')).toBe('https://store.example/front.jpg')
  })
})

describe('2026-12-24 만든 사진 걷어내기', () => {
  it('⑪ 만든 사진이 붙은 상품은 그림으로 바뀌고, 맨 처음 원본 기록은 그대로다', async () => {
    await applyDemoOwnPhotos(D1())
    db.exec(`UPDATE products SET image_url = '/assets/deals/salt-bread-v1.webp', images = '["/assets/deals/salt-bread-v1.webp"]' WHERE id = 1`)
    expect(await applyDemoOwnPhotos(D1())).toEqual({ applied: 1, hidden: 0 })
    expect(P(1)).toMatchObject({ image_url: '/assets/pass-art/bread-2-v1.webp', images: '["/assets/pass-art/bread-2-v1.webp"]', is_active: 1 })
    expect(meta(1, 'demo_src_image')).toBe('https://store.example/front.jpg')
  })
  it('⑫ 배포 직후 정비 회차도 바로 바꾼다', () => {
    expect(code('src/worker/routes/repair-schema.routes.ts')).toContain('applyDemoOwnPhotos(DB)')
  })
})

describe('2026-12-24 예전 네이버 · 카카오맵 사진으로 되돌리기', () => {
  const art = async () => { await applyDemoOwnPhotos(D1()) }
  it('⑬ 보관본이 상품과 객실에 돌아오고, 다음 회차가 다시 그림으로 덮지 않는다', async () => {
    db.exec(`UPDATE products SET images = '["https://store.example/front.jpg","https://store.example/menu.jpg"]' WHERE id = 1`)
    await art()
    expect(await restoreDemoStorePhotos(D1())).toBe(2)
    expect(P(1)).toMatchObject({ image_url: 'https://store.example/front.jpg', images: '["https://store.example/front.jpg","https://store.example/menu.jpg"]', long_description: null })
    expect((db.prepare('SELECT image_urls AS v FROM product_stay_rooms WHERE id = 11').get() as { v: string }).v).toContain('store.example/room.jpg')
    expect(await applyDemoOwnPhotos(D1())).toEqual({ applied: 0, hidden: 0 })
    // 이관 회차가 주소를 우리 저장소로 바꿔도, 이름이 바뀌어도 그대로다.
    db.exec(`UPDATE products SET image_url = '/api/media/x.webp', name = '돼지국밥 2인' WHERE id = 1`)
    expect(await restoreDemoStorePhotos(D1())).toBe(0); await art()
    expect(P(1).image_url).toBe('/api/media/x.webp')
  })
  it('⑭ 언론사 · 우리가 만든 사진은 되돌리지 않는다. 보관본이 없으면 업종 그림이 남는다', async () => {
    await art()
    db.exec(`UPDATE product_supply_meta SET value = 'https://img.yna.co.kr/a.jpg' WHERE key = 'demo_src_image' AND product_id = 1;
             UPDATE product_supply_meta SET value = '["/assets/deals/salt-bread-v1.webp"]' WHERE key = 'demo_src_images' AND product_id = 1;
             DELETE FROM product_supply_meta WHERE product_id = 3 AND key = 'demo_src_image'`)
    expect(await restoreDemoStorePhotos(D1())).toBe(0)
    expect(P(1).image_url).toBe('/assets/pass-art/bread-2-v1.webp'); expect(P(3).image_url).toContain('/assets/pass-art/')
  })
  it('⑮ 진짜 매장은 건드리지 않고, 매시 회차와 배포 직후 정비가 부른다', async () => {
    // 견본이던 상품을 입점 매장이 넘겨받은 경우: 옛 메타가 남아 있어도 매장 것은 그대로다.
    db.exec(`UPDATE products SET image_url = '/assets/pass-art/bread-1-v1.webp' WHERE id = 2; INSERT INTO product_supply_meta VALUES (2,'demo_src_image','https://store.example/old.jpg','')`)
    const before = P(2); await art(); await restoreDemoStorePhotos(D1()); expect(P(2)).toEqual(before)
    const cron = code('src/worker/cron/demo-image-rehost.ts')
    expect(cron.indexOf('await restoreDemoStorePhotos(DB)')).toBeGreaterThan(-1)
    expect(cron.indexOf('await applyDemoOwnPhotos(DB)')).toBeGreaterThan(cron.indexOf('await restoreDemoStorePhotos(DB)'))
    expect(code('src/worker/routes/repair-schema.routes.ts')).toContain('await restoreDemoStorePhotos(DB)')
  })
})

describe('배선', () => {
  it('⑨ 매시 회차가 상호를 되돌린 뒤 사진을 바꾸고, 만드는 길도 같은 함수를 쓴다', () => {
    const cron = code('src/worker/cron/demo-image-rehost.ts')
    expect(cron.indexOf('restoreDemoStores(')).toBeGreaterThan(-1)
    expect(cron.indexOf('applyDemoOwnPhotos(')).toBeGreaterThan(cron.indexOf('restoreDemoStores('))
    expect(code('src/features/admin/api/admin-products.routes.ts')).toMatch(/demoOwnPhotos\(offer\.name, t\.cat/)
    expect(code('src/features/admin/api/admin-stays.routes.ts')).toContain('applyDemoOwnPhotos(')
  })
  it('⑩ 실제 가게 사진을 찾아오는 코드가 시범 상품 경로에 없다', () => {
    for (const f of ['src/worker/cron/demo-image-rehost.ts', 'src/features/admin/api/admin-products.routes.ts', 'src/features/admin/api/admin-stays.routes.ts', 'src/worker/cron/demo-description.ts']) {
      expect(code(f), f).not.toMatch(/fetchKakaoPlacePhotos|naver-place-photo|kakao-place-photos|demo-photo-judge/)
    }
  })
})
