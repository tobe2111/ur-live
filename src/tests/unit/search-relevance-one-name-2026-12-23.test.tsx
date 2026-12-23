/**
 * 🔎 2026-12-23 (대표 "응 모두 한 번에 고쳐서 배포해줘"): 검색 순서 · 뜻으로 찾는 말 · 분류 이름 하나 · PC 메뉴 겹침 · 유어샵 줄.
 * 검색은 진짜 `searchByText` 를 라이브 컬럼 그대로 만든 SQLite 에 돌린다.
 * 못 보는 것: 라이브에 그 메뉴를 파는 가게가 계속 있는지 · 화면 모양(배포 뒤 캡처).
 */
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { ProductRepository } from '@/features/products/repositories/ProductRepository'
import { buildSearchClause, conceptVariants } from '@/features/products/repositories/search-query'
import { ALL_DEAL_CAT_LABELS } from '@/shared/deal-cats'
import { MAP_VOUCHER_LABELS } from '@/pages/restaurant-map/voucher-labels'
import { STAYS_CHIPS } from '@/shared/stays-list'
import { MAP_FS_CHIP_LABELS } from '@/worker/utils/map-first-screen'
import { stripComments } from '../helpers/source-text'
import { PC_TOPNAV_SERVICES } from '@/shared/pc-topnav-first'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const snap = JSON.parse(readFileSync('src/shared/db/live-schema.snapshot.json', 'utf-8')) as { tables: Record<string, string> }
const read = (p: string) => readFileSync(p, 'utf8')

function d1() {
  const db = new DatabaseSync(':memory:')
  for (const t of ['products', 'sellers', 'product_supply_meta']) db.exec(`CREATE TABLE ${t} (${snap.tables[t].split(',').map((c) => (c === 'id' ? 'id INTEGER PRIMARY KEY' : `"${c}"`)).join(',')})`)
  db.exec(`INSERT INTO sellers (id, is_active, status) VALUES (9, 1, 'approved')`)
  const ins = db.prepare(`INSERT INTO products (id, name, restaurant_name, description, category, slug, seller_id, is_active, status, sold_count, price) VALUES (?,?,?,?,?,?,?,1,'active',0,1000)`)
  ins.run(1, '독채 1박 숙박권', '바다집', '커피머신과 보드게임이 있어요', 'stay_voucher', null, 9)
  ins.run(2, '프렌치토스트 + 커피 2인', '루드', '', 'meal_voucher', 'demo-deal-2', null)
  ins.run(3, '아메리카노 커피 세트', '진짜집', '', 'meal_voucher', null, 9)
  ins.run(4, '국밥 2인', '송준옥', '', 'meal_voucher', 'demo-deal-4', null)
  ins.run(5, '숙성 삼겹살 2인', '빼로구이', '', 'meal_voucher', 'demo-deal-5', null)
  db.exec(`INSERT INTO product_supply_meta (product_id, key, value) VALUES (1, 'stay_permit_status', 'verified')`) // 숙소는 확인된 것만 검색된다
  return { prepare: (sql: string) => ({ bind: (...p: never[]) => ({ all: async () => ({ results: db.prepare(sql).all(...p) }) }) }) } as never
}
const find = async (q: string) => {
  const repo = new ProductRepository(d1())
  const rows = await repo.searchByText(q, { voucherOnly: true })
  expect(repo.lastSearchMode, '랭킹 검색이 죽어 옛 검색으로 내려갔다').toBe('ranked')
  return rows.map((r) => Number(r.id))
}

describe('① 검색 순서', () => {
  it('설명 글에만 걸린 입점 숙소는 커피 이용권 뒤에 온다. 이름이 맞는 입점은 여전히 견본보다 앞', async () => {
    expect(await find('커피')).toEqual([3, 2, 1])
  })
  it('업종으로 걸린 입점 숙소는 앞에 남는다 · 설명에만 있어도 찾기는 한다', async () => {
    expect(await find('숙소')).toEqual([1])
    expect(await find('보드게임')).toEqual([1])
  })
})

describe('② 뜻으로 찾는 말', () => {
  it('한식 · 고깃집 · 회식이 0건이 아니다', async () => {
    expect((await find('한식')).sort()).toEqual([4, 5])
    expect(await find('고깃집')).toEqual([5])
    expect(await find('회식')).toEqual([5])
  })
  it('한 방향이다 · 안 파는 말은 펼치지 않는다', async () => {
    expect(await find('국밥')).toEqual([4])
    for (const w of ['필라테스', '세차', '국밥']) expect(conceptVariants(w), w).toEqual([])
  })
  it('물음표가 D1 한도(100)를 안 넘는다', () => {
    for (const q of ['한식 회식 데이트 고깃집 양식', '기프티콘 데이트', '한식', '데이트']) {
      const c = buildSearchClause(q, () => Array.from({ length: 9 }, (_, i) => `v${i}`), 'p')
      expect(c.whereParams.length + c.rankParams.length + c.strongParams.length + 6, q).toBeLessThanOrEqual(100)
      expect((c.strong.match(/\?/g) || []).length).toBe(c.strongParams.length)
    }
  })
})

describe('③ 같은 분류는 같은 이름', () => {
  const home = Object.fromEntries(ALL_DEAL_CAT_LABELS.map((c) => [c.key, c.label]))
  it('지도 · 지도 서버 화면 · 숙소 칩 · 한국어 번역이 홈과 같다', () => {
    const ko = JSON.parse(read('public/locales/ko/translation.json')) as { map: { voucher: Record<string, string> } }
    for (const v of MAP_VOUCHER_LABELS) { expect(v.defaultLabel).toBe(home[v.key]); expect(ko.map.voucher[v.labelKey.split('.').pop()!]).toBe(home[v.key]) }
    expect(MAP_FS_CHIP_LABELS).toEqual(home)
    for (const c of STAYS_CHIPS) expect(c.label).toBe(home[c.key])
  })
  it.each(['region-page', 'agent-search', 'deal-category-icon'])('%s 에 다른 이름이 없다', (f) => { expect(read(`src/shared/${f}.ts`)).not.toMatch(/label: '뷰티/) })
})

describe('④⑤⑥ PC 메뉴 · 유어샵 · 제휴 문의', () => {
  it('지도로 가는 버튼은 하나다(오른쪽 내 주변 지도)', () => {
    expect(PC_TOPNAV_SERVICES.some((x) => x.path === '/map')).toBe(false)
    expect(read('src/components/main/DesktopTopNav.tsx')).toContain('<MapViewChip')
  })
  it('유어샵 숫자 줄은 자리가 모자라면 줄을 바꾼다(앱과 서버가 같다)', () => {
    for (const f of ['src/pages/curator-page/CuratorHeader.tsx', 'src/worker/utils/curator-ssr-body.ts']) expect(read(f), f).toContain('mt-3 px-5 flex flex-wrap items-center')
  })
  it('제휴 문의에 긴 줄표가 없다', () => { expect(stripComments(read('src/pages/PartnershipInquiryPage.tsx'))).not.toContain('—') })
})
