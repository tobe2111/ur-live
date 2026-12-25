/**
 * 🐶 부산 애견 동반 안내 (2026-12-23 대표 "응 만들어줘"): 관광공사 정보 수집 · 공개 API · 서버 첫 화면 = 앱.
 * 못 보는 것: 관광공사가 실제로 주는 값(이 환경에서 그 서버가 막혀 있다. 라이브 응답의 `state` 로 확인) · 라이브 속도.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { DatabaseSync as Db } from 'node:sqlite'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (p: string) => Db }
const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))
vi.mock('@/components/SEO', () => ({ default: (p: { noindex?: boolean }) => <i data-noindex={String(!!p.noindex)} /> }))
vi.mock('@/components/main/SiteFooter', () => ({ default: () => null }))
vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } })
import PetBusanPage from '@/pages/PetBusanPage'
import { cleanText, guOf, parseDetail, parseList, PET_STATE_KEY, PET_TABLES, runPetPlacesSync, stateOf } from '@/features/pet-places/api/pet-places-sync'
import { petPlacesRoutes } from '@/features/pet-places/api/pet-places.routes'
import { buildPetPlacesFirstScreen, PET_FS_ROWS } from '@/worker/utils/pet-places-first-screen'
import { parsePetPlaces, petMapHref, petNoPlaces, petThin, petThinPath, PET_COPY, PET_SEED_PATH } from '@/shared/pet-places-page'
import { cfImage } from '@/utils/cf-image'
import { AUX_TABLE_REPAIRS } from '@/worker/routes/repair-schema/aux-tables'
import { firstScreenApplies, criticalSurfaceOf } from '@/worker/utils/css-first-boot'
import { routeSurface } from '@/shared/route-surface'

/** 진짜 SQLite 위의 D1 흉내. */
function d1() {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE platform_settings (key TEXT PRIMARY KEY, value TEXT)')
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
  })
  return { db, DB: { prepare: (s: string) => stmt(s), batch: async (l: Array<{ run: () => Promise<unknown> }>) => { for (const x of l) await x.run() } } as never }
}
const item = (id: string, o: Record<string, string> = {}) => ({ contentid: id, contenttypeid: '12', title: `장소${id}`, addr1: '부산광역시 영도구 태종로 1', mapx: '129.05', mapy: '35.09', ...o })
const listBody = (items: unknown[], total = items.length) => ({ response: { header: { resultCode: '0000' }, body: { totalCount: total, items: { item: items } } } })
const detailBody = (...items: unknown[]) => ({ response: { header: { resultCode: '0000' }, body: { items: items.length ? { item: items } : '' } } })
let calls: string[] = []
const api = (list: () => unknown, detail: (id: string) => unknown) => vi.stubGlobal('fetch', async (u: string) => {
  calls.push(u)
  const v = u.includes('areaBasedList2') ? list() : detail(/contentId=(\d+)/.exec(u)![1])
  return v instanceof Response ? v : new Response(JSON.stringify(v), { status: 200 })
})
const OKDETAIL = (id: string) => detailBody({ contentid: id, acmpyTypeCd: '전구역 동반가능', acmpyPsblCpam: '10kg 이하', acmpyNeedMtr: '목줄 착용', etcAcmpyInfo: '' })
const stateIn = (db: Db) => JSON.parse((db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(PET_STATE_KEY) as { value: string }).value)
beforeEach(() => { calls = [] })
afterEach(() => { cleanup(); document.getElementById('__SSR_INITIAL_PETPLACES__')?.remove(); get.mockReset() })

describe('관광공사 응답 읽기', () => {
  it('숙박·축제와 부산 밖은 안 싣는다', () => {
    const p = parseList(listBody([item('1'), item('2', { contenttypeid: '32' }), item('3', { contenttypeid: '15' }), item('4', { addr1: '경상남도 김해시' })]))!
    expect(p.rows.map((r) => r.id)).toEqual(['1']); expect(p.foreign).toBe(1); expect(p.rows[0]).toMatchObject({ gu: '영도구', kind: '관광지', lat: 35.09 })
  })
  it('하나뿐이면 배열이 아니라 객체로, 없으면 빈 글자로 온다', () => {
    expect(parseList({ response: { header: { resultCode: '0000' }, body: { totalCount: 1, items: { item: item('9') } } } })!.rows).toHaveLength(1)
    expect(parseList({ response: { header: { resultCode: '0000' }, body: { totalCount: 0, items: '' } } })!.rows).toEqual([])
    expect(parseList({ response: { header: { resultCode: '22' }, body: {} } })).toBeNull()
  })
  it('🔴 다른 장소의 조건이 앞에 섞여 와도 물어본 곳의 것만 쓴다', () => {
    const d = parseDetail(detailBody({ contentid: '7', acmpyTypeCd: '일부구역 동반가능', acmpyPsblCpam: '5kg 이내' }, { contentid: '8', acmpyTypeCd: '전구역 동반가능', acmpyPsblCpam: '전 견종' }), '8')!
    expect(d).toMatchObject({ scope: '전 구역 동반 가능', animals: '전 견종', banned: false })
  })
  it('동반 불가와 안내견만 되는 곳은 싣지 않는다', () => {
    expect(parseDetail(detailBody({ contentid: '1', acmpyTypeCd: '동반불가' }), '1')!.banned).toBe(true)
    expect(parseDetail(detailBody({ contentid: '1', acmpyTypeCd: '전구역 동반가능', acmpyPsblCpam: '안내견' }), '1')!.banned).toBe(true)
  })
  it('글자 정리 · 구 이름 · 상태 이름', () => {
    expect(cleanText('- 맹견 입마개<br>- 배변봉투')).toBe('맹견 입마개 배변봉투'); expect(cleanText('해당없음')).toBeNull()
    expect(guOf('부산광역시 기장군 기장읍')).toBe('기장군'); expect(guOf('부산 영도구')).toBe('영도구')
    expect(stateOf('HTTP 403 · SERVICE_KEY_IS_NOT_REGISTERED_ERROR')).toBe('APPLY_NEEDED'); expect(stateOf('NETWORK')).toBe('RETRY')
  })
})

describe('사진', () => {
  const pic = (cpyrhtDivCd: string, firstimage = 'http://tong.visitkorea.or.kr/cms/a.jpg') => parseList(listBody([item('1', { cpyrhtDivCd, firstimage })]))!.rows[0].img
  it('🔴 출처만 적으면 되는 사진만 쓴다(변경 금지 · 표시 없음 · 다른 서버는 안 쓴다)', () => {
    expect(pic('Type1')).toBe('https://tong.visitkorea.or.kr/cms/a.jpg')
    expect([pic('Type3'), pic(''), pic('Type1', ''), pic('Type1', 'https://evil.example/visitkorea.or.kr/a.jpg')]).toEqual([null, null, null, null])
  })
  it('줄여 받는 길에 그 서버가 양쪽 다 있다(한쪽만이면 사진이 안 뜬다)', () => {
    expect(cfImage('https://tong.visitkorea.or.kr/cms/a.jpg', { width: 160 })).toContain('/api/image/resize')
    expect(readFileSync('src/worker/index.ts', 'utf8')).toContain("ALLOWED_HOSTS = ['tong.visitkorea.or.kr'")
  })
})

describe('수집', () => {
  it('목록을 받고 조건까지 채운다 · 쉬는 동안엔 요청 0', async () => {
    const { db, DB } = d1(); api(() => listBody([item('1'), item('2')]), OKDETAIL)
    expect(await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12)).toBe('OK')
    expect(db.prepare('SELECT animals FROM pet_places').all()).toEqual([{ animals: '10kg 이하' }, { animals: '10kg 이하' }])
    const n = calls.length
    expect(await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12 + 60_000)).toBe('WAIT'); expect(calls.length).toBe(n)
  })
  it('🔴 활용신청 전: 장소를 만들지 않고 이유를 남긴다', async () => {
    const { db, DB } = d1(); api(() => new Response('<returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg>', { status: 403 }), OKDETAIL)
    expect(await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12)).toBe('APPLY_NEEDED')
    expect(stateIn(db).state).toBe('APPLY_NEEDED'); expect(db.prepare('SELECT COUNT(*) n FROM pet_places').get()).toEqual({ n: 0 })
  })
  it('🔴 지역 조건이 안 먹으면 저장하지 않는다', async () => {
    const { db, DB } = d1(); api(() => listBody([item('1'), item('2', { addr1: '서울특별시 중구' })]), OKDETAIL)
    expect(await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12)).toBe('FOREIGN'); expect(db.prepare('SELECT COUNT(*) n FROM pet_places').get()).toEqual({ n: 0 })
  })
  it('목록에서 사라진 곳은 내린다 · 다음 회차가 실패하면 있던 것을 그대로 둔다', async () => {
    const { db, DB } = d1(); let list: () => unknown = () => listBody([item('1'), item('2')]); api(() => list(), OKDETAIL)
    await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12)
    list = () => new Response('x', { status: 500 })
    expect(await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12 + 8 * 86400_000)).toBe('RETRY'); expect(db.prepare('SELECT COUNT(*) n FROM pet_places').get()).toEqual({ n: 2 })
    list = () => listBody([item('2')])
    await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12 + 9 * 86400_000); expect(db.prepare('SELECT content_id id FROM pet_places').all()).toEqual([{ id: '2' }])
  })
  it('정의 두 벌(그때 만드는 것 · 배포 수리)이 같다', () => {
    const flat = (s: string) => s.replace(/\s+/g, ' ')
    for (const t of PET_TABLES) expect(flat(AUX_TABLE_REPAIRS.find((x) => x.name === t.name)!.sql)).toBe(flat(t.sql))
  })
})

const SEED = {
  success: true, total: 40, state: 'OK', gus: [{ k: '영도구', n: 30 }, { k: '중구', n: 10 }],
  deals: [{ id: 3126, name: '[플레이가비] 애견동반 1박', category: 'stay_voucher', price: 144000, original_price: 160000, image_url: 'https://media.ur-team.com/a.jpg', restaurant_name: '플레이가비', restaurant_address: '부산 영도구 목련길 48' }, { id: 3123, name: '찜질방', category: 'etc_voucher', price: 28000, original_price: null, image_url: null, restaurant_name: null, restaurant_address: null }],
  places: Array.from({ length: 20 }, (_, i) => ({ id: String(i), name: i === 1 ? '<b>곳</b> & 숲' : `곳${i}`, kind: '관광지', gu: i === 2 ? null : '영도구', addr: '부산 영도구 1', lat: i === 3 ? null : 35.1, lng: 129, scope: i === 4 ? null : '전 구역 동반 가능', animals: '10kg 이하', need: i % 2 ? '목줄 착용' : null, etc: i === 6 ? '실외 자리만' : null, img: i % 2 ? null : `https://tong.visitkorea.or.kr/cms/${i}.jpg` })),
}
const json = JSON.stringify(SEED), LOADER = '<div style="min-height:100dvh">L</div>'
/** 딜 카드는 공용 카드라 그 시험이 따로 본다. 여기서는 우리가 그린 줄만 견준다. */
const noDeals = (root: Element) => { for (const g of root.querySelectorAll('.gap-y-8')) g.remove(); return root }
const dom = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d }
const skin = (root: Element) => [...root.querySelectorAll('h1,h2,p,button,span,div,a,img')].filter((e) => !e.querySelector('*') && (e.textContent || e.tagName === 'IMG')).map((e) => `${e.className}|${e.textContent}|${e.getAttribute('href') ?? e.getAttribute('src') ?? ''}`)
const seedDoc = (s = json) => { const e = document.createElement('script'); e.id = '__SSR_INITIAL_PETPLACES__'; e.type = 'application/json'; e.textContent = s; document.head.appendChild(e) }
const page = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><PetBusanPage /></MemoryRouter></QueryClientProvider>)

describe('화면', () => {
  it('서버 첫 화면과 앱 첫 렌더가 같다(처음 열두 곳) · 요청을 또 안 한다', () => {
    seedDoc()
    const srv = skin(noDeals(dom(buildPetPlacesFirstScreen(json, LOADER)).querySelector('#ur-first-screen')!))
    expect(srv.length).toBeGreaterThan(50); expect(skin(noDeals(page().container)).filter((x) => x !== '||').slice(0, srv.length)).toEqual(srv)
    expect(srv.join()).toContain(`곳${PET_FS_ROWS - 1}`); expect(get).not.toHaveBeenCalled()
    expect(dom(buildPetPlacesFirstScreen(json, LOADER)).querySelector('b')).toBeNull()
  })
  it('우리 이용권은 그 상품 화면으로, 장소는 지도로 간다', () => {
    seedDoc()
    for (const root of [page().container, dom(buildPetPlacesFirstScreen(json, LOADER))]) {
      expect([...root.querySelectorAll('.gap-y-8 a')].map((a) => a.getAttribute('href'))).toEqual(['/stays/3126', '/pass/3123']); expect(root.textContent).toContain('10%144,000원')
    }
    expect(petMapHref(SEED.places[0] as never)).toContain('/link/map/'); expect(petMapHref(SEED.places[3] as never)).toContain('/link/search/')
  })
  it('구를 누르면 그 구를 받는다 · 못 받으면 못 받았다고 말하고 다시 받을 수 있다', async () => {
    get.mockResolvedValueOnce({ data: SEED }).mockRejectedValueOnce(new Error('x')).mockResolvedValue({ data: SEED })
    const r = page(); await act(async () => {}); expect(get.mock.calls[0][0]).toBe(PET_SEED_PATH)
    await act(async () => { r.getByText('영도구 30').click() }); expect(get.mock.calls[1][0]).toBe(`${PET_SEED_PATH}&gu=${encodeURIComponent('영도구')}`)
    expect(r.container.textContent).toContain('장소를 불러오지 못했어요')
    await act(async () => { r.getByText('다시 불러오기').click() }); expect(r.container.textContent).not.toContain('불러오지 못했어요')
  })
  it('🔴 장소가 차기 전에는 검색에 안 내보낸다 · 못 읽은 것은 얇음이 아니다', () => {
    const empty = JSON.stringify({ ...SEED, total: 0, places: [], gus: [] })
    expect(petThin(parsePetPlaces(empty))).toBe(true); expect(petThin(parsePetPlaces(json))).toBe(false); expect(petThin(null)).toBe(false)
    expect(petThinPath('/pet/busan', empty)).toBe(true); expect(petThinPath('/stays', empty)).toBe(false)
    seedDoc(empty); const c = page().container; expect(c.querySelector('[data-noindex="true"]')).not.toBeNull(); 
    // 🙈 2026-12-25 장소가 0곳이면 빈 구역 제목·안내·출처를 그리지 않는다(화면과 서버가 같이). 살 수 있는 이용권은 그대로 남는다.
    const fs = buildPetPlacesFirstScreen(empty, LOADER)
    for (const t of [c.textContent!, fs]) {
      for (const gone of [PET_COPY.places, PET_COPY.intro, PET_COPY.sub, PET_COPY.empty]) expect(t).not.toContain(gone)
      expect(t).toContain(PET_COPY.subDealsOnly); expect(t).toContain(PET_COPY.deals)
    }
    expect(c.textContent).not.toContain(PET_COPY.source); expect(petNoPlaces(null)).toBe(false); expect(petNoPlaces(parsePetPlaces(json))).toBe(false)
  })
})

describe('공개 API', () => {
  it('조건을 확인한 곳만, 판매 중인 우리 상품만 싣는다', async () => {
    const { db, DB } = d1(); api(() => listBody([item('1'), item('2'), item('3')]), (id) => id === '3' ? detailBody({ contentid: '3', acmpyTypeCd: '동반불가' }) : OKDETAIL(id))
    await runPetPlacesSync({ DB, NTS_API_KEY: 'k' }, 1e12); db.exec("UPDATE pet_places SET checked_at = NULL WHERE content_id = '2'")
    db.exec(`CREATE TABLE products (id INTEGER, name TEXT, category TEXT, price INTEGER, original_price INTEGER, image_url TEXT, restaurant_name TEXT, restaurant_address TEXT, is_active INTEGER, group_buy_status TEXT, seller_id INTEGER, deal_only INTEGER, created_at TEXT, is_supply_product INTEGER, supply_source_id INTEGER);
      CREATE TABLE sellers (id INTEGER, status TEXT, name TEXT, business_name TEXT, address TEXT, phone TEXT); CREATE TABLE seller_meta (seller_id INTEGER, key TEXT, value TEXT); CREATE TABLE product_supply_meta (product_id INTEGER, key TEXT, value TEXT);
      INSERT INTO sellers (id, status) VALUES (34, 'approved');
      INSERT INTO products VALUES (1,'애견동반 숙소','stay_voucher',1,2,NULL,NULL,'부산 영도구',1,'active',34,0,'2026-12-01',0,0),(2,'애견동반 예시','etc_voucher',1,2,NULL,NULL,'부산 영도구',1,'active',NULL,0,'2026-12-01',0,0),(3,'강아지 미용','etc_voucher',1,2,NULL,NULL,'서울 중구',1,'active',34,0,'2026-12-01',0,0),(4,'반려견 세트','etc_voucher',1,2,NULL,NULL,'부산 중구',0,'active',34,0,'2026-12-01',0,0)`)
    const r = await petPlacesRoutes.request('/?area=busan', {}, { DB } as never, { waitUntil() {}, passThroughOnException() {} } as never)
    const j = await r.json() as { places: Array<{ id: string }>; deals: Array<{ id: number }>; total: number; state: string }
    expect(j.places.map((p) => p.id)).toEqual(['1']); expect(j.total).toBe(1); expect(j.deals.map((p) => p.id)).toEqual([1]); expect(j.state).toBe('OK')
  })
})

describe('배선', () => {
  const W = readFileSync('src/worker/index.ts', 'utf8'), M = readFileSync('src/worker/routes/sitemap.routes.ts', 'utf8')
  it('서버가 시드로 그리고, 얇으면 검색에서 빼고, 사이트맵도 같은 문턱을 본다', () => {
    expect(W).toContain("ssrTarget = { slot: 'PETPLACES', path: PET_SEED_PATH }"); expect(W).toContain("ssrTarget.slot === 'PETPLACES' ? withSeedDeadline(seedP, OPENINGS_SEED_DEADLINE_MS)")
    expect(W).toContain('smRaw && petThinPath(url.pathname, ssrPayload) ? { ...smRaw, noindex: true }'); expect(W).toContain('buildPetPlacesFirstScreen(ssrPayload, urdealLoaderHtml')
    expect(M).toContain('>= PET_INDEX_MIN) urls.push({ loc: \'/pet/busan\'')
    expect(readFileSync('src/worker/cron/cache-prewarm.ts', 'utf8')).toContain(`'${PET_SEED_PATH}'`)
  })
  it('폰 · PC 모두 첫 화면 CSS 와 화면 코드를 먼저 싣는다', () => {
    for (const ua of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1']) expect(firstScreenApplies('/pet/busan', ua)).toBe(true)
    expect(criticalSurfaceOf('/pet/busan')).toBe('petBusan'); expect(routeSurface('/pet/busan', true, false)).toBe('petBusan')
  })
})
