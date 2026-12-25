/**
 * 🧭 2026-12-22 (대표 *"응 모두 한 번에 고쳐서 배포해줘"*): 검색과 막다른 길 여섯 가지.
 *   ① 검색에서 입점 매장이 견본보다 먼저  ② 비로그인 신청은 로그인으로 보내고 돌아오면 이어진다
 *   ③ 없는 상품 화면에 영어 오류가 안 뜬다  ④ 입점 첫 화면 제목은 치기 시작할 때만 접힌다
 *   ⑤ '강아지' 로도 '애견' 이용권을 찾는다  ⑥ 추천 검색어는 결과가 있는 말만
 * 검색은 진짜 `searchByText` 를 라이브 컬럼 그대로 만든 SQLite 에 돌린다.
 * 못 보는 것: 카카오 로그인이 실제로 돌아오는지(라이브 확인) · 화면 폭별 모양.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useFcfsDetail, __resetFcfsDetailStore, applyLoginPath, takeApplyResume } from '@/features/group-buy/useFcfsDetail'
import { ProductRepository } from '@/features/products/repositories/ProductRepository'
import { SEARCH_PICKS, loadSearchPicks } from '@/features/products/api/search-picks'
import { safeInternalPath } from '@/utils/safe-internal-path'
import { readCode } from '../helpers/source-text'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const post = vi.fn()
const get = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }))
vi.mock('@/hooks/useToast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const snap = JSON.parse(readFileSync('src/shared/db/live-schema.snapshot.json', 'utf-8')) as { tables: Record<string, string> }
function d1() {
  const db = new DatabaseSync(':memory:')
  for (const t of ['products', 'sellers', 'product_supply_meta']) db.exec(`CREATE TABLE ${t} (${snap.tables[t].split(',').map((c) => (c === 'id' ? 'id INTEGER PRIMARY KEY' : `"${c}"`)).join(',')})`)
  db.exec(`INSERT INTO sellers (id, is_active, status) VALUES (9, 1, 'approved')`)
  const ins = db.prepare(`INSERT INTO products (id, name, restaurant_name, category, slug, seller_id, is_active, status, sold_count, price) VALUES (?,?,?,?,?,?,1,'active',?,1000)`)
  ins.run(1, '숙성 삼겹살 2인', '전주 견본집', 'meal_voucher', 'demo-deal-1', null, 50)
  ins.run(2, '삼겹살 실속 세트', '전주 진짜집', 'meal_voucher', null, 9, 0)
  ins.run(3, '애견동반 찜질방', '휴일도', 'etc_voucher', null, 9, 0)
  return { prepare: (sql: string) => ({ bind: (...p: never[]) => ({ all: async () => ({ results: db.prepare(sql).all(...p) }) }) }) } as never
}
const find = async (q: string) => {
  const repo = new ProductRepository(d1())
  const rows = await repo.searchByText(q, { voucherOnly: true })
  expect(repo.lastSearchMode, '랭킹 검색이 죽어 옛 검색으로 내려갔다').toBe('ranked')
  return rows.map((r) => Number(r.id))
}

describe('①⑤⑥ 검색', () => {
  it('입점 매장이 견본보다 먼저 (이름이 덜 맞아도, 덜 팔렸어도)', async () => {
    expect(await find('전주')).toEqual([2, 1])
    expect(await find('숙성')).toEqual([1]) // 견본만 맞으면 견본이 그대로 나온다
  })
  it('강아지 · 반려견으로 찾아도 애견동반 이용권이 나온다', async () => {
    expect(await find('강아지')).toEqual([3])
    expect(await find('반려견')).toEqual([3])
    expect(await find('애견')).toEqual([3])
  })
  it('추천 검색어는 결과가 있는 말만, 고른 순서대로', async () => {
    const picks = (await loadSearchPicks(d1())).map((p) => p.keyword)
    expect(picks).toEqual(['애견동반', '삼겹살'])
    expect(SEARCH_PICKS.length).toBeGreaterThan(5)
  })
})

// 시험 준비 파일이 window.location 을 고정 객체로 바꿔 둔다. 주소가 실제처럼 따라 움직이게 이어 준다.
const setLoc = (path: string) => {
  const u = new URL(path, 'http://localhost')
  Object.assign(window.location, { href: u.href, pathname: u.pathname, search: u.search, hash: u.hash })
}
// 신청 버튼은 하단 바·구매 상자가 그린다(2026-12-25 부터 본문 칸은 없다). 둘이 같이 쓰는 훅을 직접 본다.
const ApplyButton = () => { const f = useFcfsDetail(7); return f.enabled ? <button onClick={f.apply}>{f.ctaLabel}</button> : null }
const show = () => render(<MemoryRouter><ApplyButton /></MemoryRouter>)
describe('② 로그인하고 돌아와 이어지는 신청', () => {
  beforeEach(() => {
    __resetFcfsDetailStore(); post.mockReset(); get.mockReset(); localStorage.clear()
    get.mockImplementation((u: string) => Promise.resolve({ data: { success: true, data: String(u).endsWith('/me') ? { status: null } : { enabled: true, alert: true, spots: 0, appliedDisplay: 0, deadline: null } } }))
    post.mockResolvedValue({ data: { success: true, data: {} } })
    vi.spyOn(window.history, 'replaceState').mockImplementation((_s, _t, url) => setLoc(String(url)))
  })
  it('로그인 주소가 보던 화면(소개 꼬리표까지)을 들고 간다', () => {
    const u = new URL(applyLoginPath('/pass/7', '?aff=3'), 'https://x.kr')
    expect(u.pathname).toBe('/login')
    expect(u.searchParams.get('returnUrl')).toBe('/pass/7?aff=3&via=apply')
    expect(safeInternalPath(u.searchParams.get('returnUrl'), '/')).toBe('/pass/7?aff=3&via=apply')
  })
  it('돌아오면 한 번만 신청하고 주소의 표식을 지운다', async () => {
    localStorage.setItem('user_id', '3')
    setLoc('/pass/7?aff=3&via=apply')
    show(); show() // 같은 훅을 쓰는 부품 둘
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/fcfs/7/apply'))
    expect((await screen.findAllByRole('button', { name: /신청 완료/ })).length).toBeGreaterThan(0)
    expect(post).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('?aff=3')
  })
  it('표식이 없으면 저절로 신청하지 않는다', async () => {
    localStorage.setItem('user_id', '3')
    setLoc('/pass/7')
    show()
    await screen.findByRole('button', { name: /오픈 알림 받기/ })
    await waitFor(() => expect(get.mock.calls.some(([u]) => String(u).endsWith('/me'))).toBe(true))
    expect(takeApplyResume()).toBe(false)
    expect(post).not.toHaveBeenCalled()
  })
  it('로그인 안 한 손님은 서버를 부르지 않고 로그인으로 간다', () => {
    const src = readCode('src/features/group-buy/useFcfsDetail.ts')
    expect(src).toContain('if (!getUserIdSync()) { goLogin(); return }')
    expect(src, '돌아온 직후의 401 은 다시 보내지 않는다(무한 왕복)').toMatch(/status === 401 && !resumed\) goLogin\(\)/)
  })
})

describe('③④ 화면', () => {
  it('없는 상품에서 영어 원문 오류를 띄우지 않는다', () => {
    const pass = readCode('src/pages/GroupBuyDetailPage.tsx')
    expect(pass).not.toMatch(/toast\.error\(\(e as Error\)\?\.message/)
    expect(pass).toContain('e?.response?.status !== 404')
    expect(pass).not.toMatch(/error \|\| e\?\.message/)
    expect(readCode('src/pages/ProductDetailPage.tsx')).not.toContain('{error?.message ||')
  })
  it('6개 언어 모두 옛말(공구)·번역 누락이 없다', () => {
    for (const l of ['ko', 'en', 'ja', 'zh', 'es', 'fr']) {
      const d = JSON.parse(readFileSync(`public/locales/${l}/translation.json`, 'utf-8'))
      for (const v of [d.pass.backToList, d.pass.notFound, d.search.pickedKeywords]) expect(v, l).toMatch(/^(?!\[TODO)(?!.*공구).+/)
    }
  })
  it('입점 첫 화면 제목은 입력칸이 비어 있는 동안 보인다', () => {
    const page = readCode('src/pages/store-new/StoreFindStep.tsx')
    expect(page).toMatch(/<h1 className="ur-kb-hide-typed [^"]*">어떤 가게인가요\? 이름으로 찾아보세요<\/h1>/)
    expect(readFileSync('src/index.css', 'utf-8')).toContain('.ur-kb-scope:has(input:focus:not(:placeholder-shown)) .ur-kb-hide-typed { display: none; }')
  })
})
