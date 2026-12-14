/**
 * 🔌 외부 공급처 연결 — 온다 1단계 (2026-12-14 대표 *"응 한번 만들어봐"*).
 *
 * 고정하는 것:
 *  1. 키·주소가 둘 다 있을 때만 실제 온다를 부른다(아니면 가짜). 주소는 https 만.
 *  2. 온다 문서 예시 응답이 유어딜 공통 모양으로 바르게 바뀐다(환불표·이미지 순서·0원 버림).
 *  3. 동기화가 사이드 테이블에 쓰고, 'enabled' 만 받고, 가격 기간을 갈아 끼우고, 실제 전환 때 가짜 행을 지운다.
 *  4. 실제 호출의 인증 헤더가 문서대로(접두어 없음)이고 실패 메시지에 키가 안 실린다.
 *  5. 🧱 이 연결은 products·orders·vouchers·결제를 **건드리지 않는다**(1단계 = 머니 경로 접촉 0).
 *  6. 🙈 가짜 데이터는 손님에게 안 보인다(2026-12-14 대표 *"실제로 고객이 보는 페이지에선 보이면 안되지 가짜 데이터"*):
 *     공급처 표를 읽는 곳은 어드민·동기화 두 파일뿐이고, 그 밖에서 읽으려면 `source_mode = 'live'` 거름이 있어야 한다.
 *
 * 못 막는 것: 진짜 온다 응답이 문서와 다른 경우(키 발급 뒤 실측해야 한다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { d1 } from '../helpers/live-d1'
import { createOndaSupplier, ondaMode, ONDA_PROFILE } from '../../worker/utils/external-supply/onda/onda-supplier'
import { mapOndaLowestPrices, mapOndaProperty, mapOndaRefundTable } from '../../worker/utils/external-supply/onda/onda-map'
import { getExternalListing, kstDate, listExternalListings, syncExternalSupplier } from '../../worker/utils/external-supply/store'
import { getExternalSupplier, EXTERNAL_SUPPLIER_IDS } from '../../worker/utils/external-supply/registry'
import type { ExternalSupplier } from '../../worker/utils/external-supply/types'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const freshDb = () => {
  const raw = new DatabaseSync(':memory:')
  return { raw, DB: d1(raw) }
}
const NOW = Date.parse('2026-12-14T03:00:00Z') // KST 12:00

describe('모드 판정', () => {
  it('키·https 주소 둘 다 있어야 live', () => {
    expect(ondaMode({})).toBe('mock')
    expect(ondaMode({ ONDA_API_KEY: 'k' })).toBe('mock')
    expect(ondaMode({ ONDA_API_BASE_URL: 'https://x.example' })).toBe('mock')
    expect(ondaMode({ ONDA_API_KEY: 'k', ONDA_API_BASE_URL: 'http://x.example' })).toBe('mock')
    expect(ondaMode({ ONDA_API_KEY: '  ', ONDA_API_BASE_URL: 'https://x.example' })).toBe('mock')
    expect(ondaMode({ ONDA_API_KEY: 'k', ONDA_API_BASE_URL: 'https://x.example' })).toBe('live')
  })
  it('온다 프로필 — 외부 세 칸이 공급처 쪽이다', () => {
    expect(ONDA_PROFILE).toMatchObject({ id: 'onda', category: 'stay_voucher', stock: 'supplier', refundPolicy: 'supplier', stage: 'content' })
    expect(ONDA_PROFILE.usage).not.toBe('store_scan')
    expect(EXTERNAL_SUPPLIER_IDS).toContain('onda')
    expect(getExternalSupplier({}, 'nope')).toBeNull()
    expect(getExternalSupplier({}, '__proto__')).toBeNull()
  })
})

describe('온다 응답 → 공통 모양', () => {
  // 온다 문서(Get Property Detail) 예시를 줄인 것.
  const doc = {
    id: '128323', name: '스플라스 리솜', status: 'enabled',
    address: { region: '충남', city: '예산군', address1: '충남 예산군', address2: '덕산면 온천단지3로 45-7',
      location: { latitude: 36.6938532251, longitude: 126.6566607691 } },
    classifications: ['리조트'], checkin: '15:00:00', checkout: '11:00:00',
    descriptions: { property: '', refund: '[취소 규정]\n- 10일전 위약금 없음' },
    images: [
      { original: 'https://image.tport.io/b-original.jpg', '1000px': 'https://image.tport.io/b-1000.jpg', order: 1 },
      { original: 'https://image.tport.io/a-original.jpg', '500px': 'https://image.tport.io/a-500.jpg', order: 0 },
      { original: 'http://insecure.example/c.jpg', order: 2 },
    ],
    property_refunds: { '0d': 0, '1d': 0, '3d': 0, '5d': 0, '10d': 100 },
    updated_at: '2022-05-30T02:04:48+09:00',
  }
  it('필드를 옮기고 이미지는 순서대로·https 만', () => {
    const m = mapOndaProperty(doc)!
    expect(m).toMatchObject({
      externalId: '128323', name: '스플라스 리솜', kind: '리조트', region: '충남', city: '예산군',
      address: '충남 예산군 덕산면 온천단지3로 45-7', latitude: 36.6938532251, checkin: '15:00:00',
      description: null, refundText: '[취소 규정]\n- 10일전 위약금 없음',
    })
    expect(m.imageUrls).toEqual(['https://image.tport.io/a-500.jpg', 'https://image.tport.io/b-1000.jpg'])
    expect(m.imageUrl).toBe('https://image.tport.io/a-500.jpg')
    expect(m.refundTable).toEqual({ '0': 0, '1': 0, '3': 0, '5': 0, '10': 100 })
  })
  it('id·이름이 없으면 버린다', () => {
    expect(mapOndaProperty({ name: 'x' })).toBeNull()
    expect(mapOndaProperty({ id: '1', name: '  ' })).toBeNull()
  })
  it('환불표 — 이상한 키·값 버리고 0~100 으로', () => {
    expect(mapOndaRefundTable({ '3d': 150, x: 5, '1d': -3 } as Record<string, number>)).toEqual({ '3': 100, '1': 0 })
    expect(mapOndaRefundTable(undefined)).toBeNull()
  })
  it('최저가 — 0원·날짜 형식 아닌 줄은 버린다', () => {
    expect(mapOndaLowestPrices([
      { date: '2026-12-14', lowest_price: 50000 }, { date: '2026-12-15', lowest_price: 0 },
      { date: '12/16', lowest_price: 1 }, { date: '2026-12-17' },
    ])).toEqual([{ date: '2026-12-14', price: 50000 }])
  })
})

describe('가짜 데이터로 동기화', () => {
  it('enabled 만 받아 사이드 테이블에 쓰고, 다시 돌려도 중복이 없다', async () => {
    const { raw, DB } = freshDb()
    const s = createOndaSupplier({})
    expect(s.mode).toBe('mock')
    const r1 = await syncExternalSupplier(DB, s, { now: NOW, days: 14 })
    expect(r1).toMatchObject({ mode: 'mock', total: 4, processed: 4, saved: 4, pricesSaved: 56, nextOffset: null, failed: [] })
    await syncExternalSupplier(DB, s, { now: NOW, days: 14 })
    expect(raw.prepare('SELECT COUNT(*) n FROM external_supply_listings').get()).toEqual({ n: 4 })
    expect(raw.prepare('SELECT COUNT(*) n FROM external_supply_prices').get()).toEqual({ n: 56 })
    const deleted = raw.prepare(`SELECT COUNT(*) n FROM external_supply_listings WHERE external_id='mock-9999'`).get()
    expect(deleted).toEqual({ n: 0 })
  })
  it('한 번에 limit 만큼, nextOffset 으로 이어서', async () => {
    const { DB } = freshDb()
    const s = createOndaSupplier({})
    const a = await syncExternalSupplier(DB, s, { now: NOW, limit: 3 })
    expect(a).toMatchObject({ processed: 3, nextOffset: 3 })
    const b = await syncExternalSupplier(DB, s, { now: NOW, limit: 3, offset: a.nextOffset! })
    expect(b).toMatchObject({ processed: 1, nextOffset: null })
  })
  it('목록에 오늘 이후 최저가가 붙고 상세에 날짜별 가격·환불 규정이 있다', async () => {
    const { DB } = freshDb()
    await syncExternalSupplier(DB, createOndaSupplier({}), { now: NOW, days: 14 })
    const today = kstDate(NOW)
    expect(today).toBe('2026-12-14')
    const list = await listExternalListings(DB, 'onda', 50, 0, today)
    expect(list.total).toBe(4)
    const pension = list.rows.find((r) => r.external_id === 'mock-1001')!
    expect(pension).toMatchObject({ min_price: 89000, price_days: 14, source_mode: 'mock' })
    const detail = await getExternalListing(DB, 'onda', 'mock-1001', today) as Record<string, unknown> & { prices: unknown[]; detail: { refundTable: unknown } }
    expect(detail.prices).toHaveLength(14)
    expect(detail.detail.refundTable).toEqual({ '0': 0, '1': 0, '3': 50, '5': 50, '10': 100 })
    expect(detail).not.toHaveProperty('detail_json')
  })
  it('공급처가 그날을 빼면 옛 가격도 지운다', async () => {
    const { raw, DB } = freshDb()
    const base = createOndaSupplier({})
    await syncExternalSupplier(DB, base, { now: NOW, days: 7 })
    const fewer: ExternalSupplier = { ...base, lowestPrices: async (id, f, t) => (await base.lowestPrices(id, f, t)).slice(0, 2) }
    await syncExternalSupplier(DB, fewer, { now: NOW, days: 7 })
    expect(raw.prepare(`SELECT COUNT(*) n FROM external_supply_prices WHERE external_id='mock-1001'`).get()).toEqual({ n: 2 })
  })
  it('한 곳이 실패해도 나머지는 저장한다', async () => {
    const { DB } = freshDb()
    const base = createOndaSupplier({})
    const flaky: ExternalSupplier = { ...base, getListing: async (id) => { if (id === 'mock-1002') throw new Error('boom'); return base.getListing(id) } }
    const r = await syncExternalSupplier(DB, flaky, { now: NOW })
    expect(r.saved).toBe(3)
    expect(r.failed).toEqual([{ externalId: 'mock-1002', error: 'boom' }])
  })
})

describe('실제 호출(live)', () => {
  const env = { ONDA_API_KEY: 'SECRET-KEY-123', ONDA_API_BASE_URL: 'https://onda.example/' }
  const calls: Array<{ url: string; headers: Record<string, string> }> = []
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: init?.headers as Record<string, string> })
    if (url.endsWith('/properties?status=enabled')) {
      return new Response(JSON.stringify({ properties: [{ id: '20631', name: '테스트 호텔', status: 'enabled' }] }))
    }
    if (url.includes('/lowest_price?')) return new Response(JSON.stringify({ lowest_prices: [{ date: '2026-12-14', lowest_price: 70000 }] }))
    if (url.endsWith('/properties/20631')) return new Response(JSON.stringify({ property: { id: '20631', name: '테스트 호텔', status: 'enabled' } }))
    return new Response('{}', { status: 500 })
  }) as unknown as typeof fetch

  it('문서대로 경로·헤더(접두어 없는 키)를 쓰고, 처음 실제 동기화 때 가짜 행을 지운다', async () => {
    const { raw, DB } = freshDb()
    await syncExternalSupplier(DB, createOndaSupplier({}), { now: NOW, days: 3 })
    const r = await syncExternalSupplier(DB, createOndaSupplier(env, fakeFetch), { now: NOW, days: 3 })
    expect(r).toMatchObject({ mode: 'live', saved: 1, pricesSaved: 1 })
    expect(r.removedMockRows).toBe(4 + 12)
    expect(calls[0].url).toBe('https://onda.example/gds/diglett/properties?status=enabled')
    expect(calls[0].headers.Authorization).toBe('SECRET-KEY-123')
    expect(calls[0].headers.locale).toBe('ko-KR')
    expect(calls.some((c) => c.url === 'https://onda.example/gds/diglett/properties/20631/lowest_price?from=2026-12-14&to=2026-12-16')).toBe(true)
    expect(raw.prepare(`SELECT COUNT(*) n FROM external_supply_listings WHERE source_mode='mock'`).get()).toEqual({ n: 0 })
  })
  it('실패 메시지에 키가 실리지 않는다', async () => {
    const s = createOndaSupplier(env, (async () => new Response('nope', { status: 401 })) as unknown as typeof fetch)
    const err = await s.listListings().catch((e: Error) => e)
    expect(String(err)).toContain('ONDA 401')
    expect(String(err)).not.toContain('SECRET-KEY-123')
  })
})

describe('🧱 1단계는 머니 경로·소비자 카탈로그를 건드리지 않는다', () => {
  const files = [
    ...readdirSync('src/worker/utils/external-supply').filter((f) => f.endsWith('.ts')).map((f) => `src/worker/utils/external-supply/${f}`),
    ...readdirSync('src/worker/utils/external-supply/onda').map((f) => `src/worker/utils/external-supply/onda/${f}`),
    'src/features/admin/api/admin-external-supply.routes.ts',
  ]
  const FORBIDDEN = /\b(INTO|UPDATE|FROM|JOIN)\s+(products|orders|vouchers|order_items|stay_bookings|payments|ledger_\w+|user_points)\b|tosspayments|confirmTossPayment|refundOrderFully/i
  it.each(files)('%s', (f) => {
    expect(readFileSync(f, 'utf8')).not.toMatch(FORBIDDEN)
  })
  it('검사가 헛돌지 않는다(주입하면 잡힌다)', () => {
    expect('INSERT INTO products (name) VALUES (?)').toMatch(FORBIDDEN)
    expect('SELECT * FROM vouchers').toMatch(FORBIDDEN)
    expect(files.length).toBeGreaterThanOrEqual(8)
  })
})

describe('🙈 가짜 데이터는 손님에게 안 보인다', () => {
  // 어드민 전용 — 가짜 행을 보여 줘도 되는 곳은 이 둘뿐이다.
  const ADMIN_ONLY = new Set([
    'src/worker/utils/external-supply/store.ts',
    'src/features/admin/api/admin-external-supply.routes.ts',
  ])
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`
    if (e.isDirectory()) return e.name === 'tests' || e.name === 'node_modules' ? [] : walk(p)
    return /\.(ts|tsx)$/.test(e.name) ? [p] : []
  })
  const LIVE_ONLY = /source_mode\s*=\s*'live'/
  const readers = (paths: string[], read: (f: string) => string) =>
    paths.filter((f) => !ADMIN_ONLY.has(f) && /external_supply_(listings|prices)/.test(read(f)) && !LIVE_ONLY.test(read(f)))

  it('어드민 밖에서 공급처 표를 읽는 파일은 전부 live 만 거른다', () => {
    const src = walk('src')
    expect(src.length).toBeGreaterThan(500)
    expect(readers(src, (f) => readFileSync(f, 'utf8'))).toEqual([])
  })
  it('검사가 헛돌지 않는다(거름 없는 손님 화면 코드를 넣으면 잡힌다)', () => {
    const fake: Record<string, string> = {
      'src/features/group-buy/api/stays-public.routes.ts': 'SELECT * FROM external_supply_listings WHERE region = ?',
      'src/pages/StaysPage.tsx': "SELECT * FROM external_supply_prices WHERE source_mode = 'live'",
      'src/worker/utils/external-supply/store.ts': 'SELECT * FROM external_supply_listings',
    }
    expect(readers(Object.keys(fake), (f) => fake[f])).toEqual(['src/features/group-buy/api/stays-public.routes.ts'])
  })
})
