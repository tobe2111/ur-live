/**
 * 🧹 2026-12-23 (대표 "응 모두 고치고 생활 이용권도 숨겨줘"): 판매 끝난 이용권 · 생활 숨김 · 상권 리포트 · 광고 영상 · 제목 없는 쇼츠 · 지역 빈칸.
 *   서버는 진짜 라우터를 메모리 SQLite 에 돌린다.
 * 못 보는 것: 라이브 자료의 양 · 이미 저장된 광고 영상이 실제로 내려가는 시각(공개 조회가 바로 거르고, 저장 상태는 수집 회차가 내린다).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { render, cleanup, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))
vi.mock('@/components/SEO', () => ({ default: () => null, breadcrumbJsonLd: () => ({}) }))
vi.mock('@/components/main/SiteFooter', () => ({ default: () => null }))
const regionsData = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock('@/hooks/queries/useApiQuery', () => ({ useApiQuery: () => ({ data: regionsData.data, isLoading: false }) }))

import { publicCategorySql, isPublicCategory, LIFE_PUBLIC_CLOSED } from '@/shared/life-closed'
import { areaReportPublicRoutes } from '@/features/marketing/api/area-report-public.routes'
import { isAdAgencyText, videoMatch } from '@/shared/creator-content'
import { titledFirst } from '@/shared/urshorts-display'
import { MAP_VOUCHER_LABELS } from '@/pages/restaurant-map/voucher-labels'
import { REGION_CATEGORY_CHIPS } from '@/shared/region-page'
import { STAYS_CHIPS } from '@/shared/stays-list'
import { openDealWhereSql } from '@/features/open-api/open-deals'
import AreaReportPage from '@/pages/AreaReportPage'
import RegionIndexPage from '@/pages/region/RegionIndexPage'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const read = (p: string) => readFileSync(p, 'utf8')
afterEach(() => { cleanup(); get.mockReset() })

describe('① 판매를 내린 이용권', () => {
  it('상세 응답이 마감 · 검색 제외로 바꿔 말한다(화면은 이미 마감이면 못 산다)', () => {
    const s = read('src/features/group-buy/api/group-buy-public.routes.ts')
    expect(s).toMatch(/is_active \?\? 1\) === 0 \? \{ group_buy_status: 'expired', search_hidden: true \}/)
    expect(s.indexOf('        ...product,\n')).toBeLessThan(s.indexOf("{ group_buy_status: 'expired', search_hidden: true }"))
  })
  it('버튼 글자가 이유를 말한다', () => {
    for (const f of ['DealBottomBar', 'DealPurchaseBox']) { const s = read(`src/pages/group-buy/${f}.tsx`); expect(s).toContain('판매가 끝났어요'); expect(s).not.toContain('구매 불가') }
  })
})

describe('② 생활 이용권 숨김(토스 심사 동안)', () => {
  it('SQL 조각이 생활만 뺀다(분류가 비어 있어도 안 죽는다)', () => {
    const db = new DatabaseSync(':memory:'); db.exec(`CREATE TABLE p (id INTEGER, category TEXT); INSERT INTO p VALUES (1,'meal_voucher'),(2,'home_voucher'),(3,NULL)`)
    expect(LIFE_PUBLIC_CLOSED).toBe(true)
    expect(db.prepare(`SELECT id FROM p WHERE ${publicCategorySql('category')} ORDER BY id`).all().map((r) => (r as { id: number }).id)).toEqual([1, 3])
    expect(isPublicCategory('home_voucher')).toBe(false); expect(isPublicCategory('stay_voucher')).toBe(true)
  })
  it.each([
    ['src/features/group-buy/api/group-buy-public.routes.ts', 3], ['src/worker/cron/group-buy-feed-cache.ts', 1], ['src/features/group-buy/api/regions.routes.ts', 1],
    ['src/features/products/repositories/ProductRepository.ts', 2], ['src/worker/routes/sitemap.routes.ts', 1], ['src/features/urshorts/api/urshorts.routes.ts', 1], ['src/features/affiliate/api/affiliate.routes.ts', 1],
  ])('%s 가 그 조각을 쓴다', (f, n) => { expect((read(f).match(/\$\{publicCategorySql\(/g) || []).length).toBeGreaterThanOrEqual(n as number) })
  it('공개 API 도 뺀다 · 지도 · 지역 · 숙소 칩에서 빠지고 PC 패널은 한 줄이다', () => {
    expect(openDealWhereSql()).toContain("!= 'home_voucher'")
    for (const list of [MAP_VOUCHER_LABELS, REGION_CATEGORY_CHIPS, STAYS_CHIPS]) expect(list.map((c) => c.key)).not.toContain('home_voucher')
    for (const f of ['src/pages/restaurant-map/MapTopBar.tsx', 'src/worker/utils/map-first-screen.ts']) expect(read(f), f).toContain(`'grid grid-cols-${MAP_VOUCHER_LABELS.length + 2} gap-1'`)
  })
})

describe('③ 상권 리포트', () => {
  const ymd = (ago: number) => new Date(Date.now() - ago * 86400_000).toISOString().slice(0, 10).replace(/-/g, '')
  async function report(q: string) {
    const db = new DatabaseSync(':memory:')
    db.exec(`CREATE TABLE store_prospects (id INTEGER PRIMARY KEY, biz_name TEXT, category TEXT, uptae TEXT, region TEXT, addr_road TEXT, addr_lot TEXT, apv_perm_ymd TEXT, active INTEGER, is_new_open INTEGER, last_mod_ts TEXT)`)
    const ins = db.prepare(`INSERT INTO store_prospects (biz_name, category, region, addr_road, apv_perm_ymd, active) VALUES (?,?,?,?,?,?)`)
    ins.run('새식당', '일반음식점', '강남', '서울특별시 강남구 1', ymd(5), 1); ins.run('새미용', '미용업', '서초', '서울특별시 서초구 1', ymd(20), 1)
    ins.run('옛식당', '일반음식점', '강남', '서울특별시 강남구 2', ymd(900), 1); ins.run('병원', '병원', '서울', '서울특별시 중구 1', ymd(5), 1)
    ins.run('광주학원', '학원', '남', '전남광주통합특별시 남구 1', ymd(5), 1); ins.run('부산카페', '휴게음식점', '남', '부산광역시 남구 1', ymd(5), 1)
    const DB = { prepare: (sql: string) => { const st = (p: never[]) => ({ bind: (...x: never[]) => st(x), all: async () => ({ results: db.prepare(sql).all(...p) }), first: async () => db.prepare(sql).get(...p) ?? null, run: async () => ({ meta: {} }) }); return st([]) }, batch: async () => [] }
    vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => {} } })
    const r = await areaReportPublicRoutes.request(`http://x/${q}`, {}, { DB } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never)
    vi.unstubAllGlobals()
    return (await r.json()) as { regions: Array<{ k: string; n: number }>; totals?: Record<string, number>; byCategory?: Array<{ k: string; opened_90d: number }>; recent?: Array<{ biz_name: string }> }
  }
  it('지역은 시·도로 묶고 학원·병원은 세지 않는다', async () => {
    expect((await report('')).regions).toEqual([{ k: '서울', n: 2 }, { k: '부산', n: 1 }])
  })
  it('최근 90일 새로 연 곳만 센다. 믿을 수 없는 영업 중·폐업 수는 안 준다', async () => {
    const d = await report(`?region=${encodeURIComponent('서울')}`)
    expect(d.totals).toEqual({ opened_90d: 2 }); expect(d.recent!.map((r) => r.biz_name)).toEqual(['새식당', '새미용'])
  })
  it('옛 메일 링크(시·군·구 이름)도 열린다', async () => {
    expect((await report(`?region=${encodeURIComponent('강남')}`)).recent!.map((r) => r.biz_name)).toEqual(['새식당'])
  })
  it('화면은 손님 말로 보여 준다', async () => {
    get.mockResolvedValue({ data: { success: true, region: '서울', regions: [{ k: '서울', n: 2 }], totals: { opened_90d: 2 }, byCategory: [{ k: '휴게음식점', opened_90d: 2 }], recent: [] } })
    const r = render(<MemoryRouter initialEntries={['/area-report/서울']}><Routes><Route path="/area-report/:region" element={<AreaReportPage />} /></Routes></MemoryRouter>)
    await act(async () => {})
    expect(r.container.textContent).toContain('새로 연 가게 2곳'); expect(r.container.textContent).toContain('카페·간식')
    expect(r.container.textContent).not.toMatch(/영업 중|폐업|—/)
  })
})

describe('④ 광고 영상 · 제목 없는 쇼츠 · 지역 빈칸', () => {
  it('광고 대행사 영상은 후기가 아니다. 평범한 후기는 남는다', () => {
    expect(isAdAgencyText('오만광고 - 오만원에 광고제작')).toBe(true); expect(isAdAgencyText('오만광고')).toBe(true)
    expect(videoMatch('달빛한스푼 방배 맛집 오만원에 광고제작', '달빛한스푼', '서울 서초구 방배중앙로 165')).toBe(false)
    for (const t of ['광고 아님! 방배 달빛한스푼 내돈내산', '유료광고 포함 맛집 후기', '광고문의 a@b.c 맛집 유튜버', null]) expect(isAdAgencyText(t), String(t)).toBe(false)
    expect(read('src/features/creator-content/api/content.routes.ts')).toContain('if (isAdAgencyText(r.author_name)) return false')
  })
  it('해시태그뿐인 영상은 맨 뒤로, 나머지 순서는 그대로', () => {
    const v = [{ id: 1, title: '#부산 #맛집' }, { id: 2, title: '돈까스 먹방' }, { id: 3, title: null, product_name: '초밥 세트' }, { id: 4, title: '국밥' }]
    expect(titledFirst(v).map((x) => x.id)).toEqual([2, 3, 4, 1])
    expect(read('src/features/urshorts/api/urshorts.routes.ts')).toContain('data: titledFirst(spreadSameProduct(')
  })
  it('시·군·구가 없는 지역은 한 줄로 모인다', () => {
    regionsData.data = [{ sido: '서울', count: 9, sigungu: [{ sigungu: '강남구', count: 9, indexable: true }] }, { sido: '대전', count: 1, sigungu: [{ sigungu: '중구', count: 1, indexable: false }] }, { sido: '울산', count: 1, sigungu: [] }]
    const r = render(<MemoryRouter><RegionIndexPage /></MemoryRouter>)
    expect(r.container.querySelectorAll('section')).toHaveLength(1)
    expect(r.getByText('그 밖의 지역').parentElement!.querySelectorAll('a')).toHaveLength(2)
  })
})
