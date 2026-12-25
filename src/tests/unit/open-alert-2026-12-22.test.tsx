/**
 * 🔔 시범 상품은 추첨이 아니라 "오픈 알림 받기" 다 (2026-12-22 대표 "응 추천한 대로 세 가지 모두 진행해줘").
 *   라이브와 같은 구조의 SQLite 에서 실제 라우트와 회차를 돌린다.
 *   ⚠️ 못 보는 것: 폰에 푸시가 실제로 뜨는지 · 라이브에 짝이 맞는 매장이 있는지.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { d1, insert, makeCtx, openLiveSchema, q, SECRET, userToken, type Raw } from '../helpers/live-d1'
import { fcfsRoutes } from '@/features/group-buy/api/fcfs.routes'
import { buildDetailMeta } from '@/features/group-buy/api/detail-meta-enrich'
import { handleOpenAlertNotify, townKey } from '@/worker/cron/open-alert-notify'
import FcfsApplyBlock from '@/features/group-buy/FcfsApplyBlock'
import FcfsBadge from '@/features/group-buy/FcfsBadge'
import DetailTitleHeader from '@/pages/group-buy/DetailTitleHeader'
import DealBottomBar from '@/pages/group-buy/DealBottomBar'
import { __resetFcfsDetailStore } from '@/features/group-buy/useFcfsDetail'
import { fcfsRank } from '@/shared/fcfs-rank'
import type { Env } from '@/worker/types/env'

vi.mock('@/lib/system-push', () => ({ sendSystemPush: vi.fn(async () => undefined) }))
const get = vi.fn()
const post = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }))
const toastOk = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/useToast', () => ({ toast: { error: vi.fn(), success: toastOk } }))

const NOON = Date.parse('2026-12-22T03:00:00Z') // 한국시간 낮 12시
const NIGHT = Date.parse('2026-12-22T18:25:00Z') // 한국시간 새벽 3시 25분
vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => undefined } })
let db: Raw
let env: Env
const meta = (id: number, m: Record<string, string>) => Object.entries(m).forEach(([key, value]) => insert(db, 'product_supply_meta', { product_id: id, key, value }))
const status = (user: string) => q<{ status: string }>(db, 'SELECT status FROM fcfs_applications WHERE user_id = ? ORDER BY product_id', user).map((r) => r.status)
const inbox = () => q<{ user_id: string; title: string; message: string; link: string }>(db, 'SELECT user_id, title, message, link FROM user_notifications ORDER BY id')
const call = async (path: string, method = 'GET', user?: number) => {
  const { ctx, drain } = makeCtx()
  const headers: Record<string, string> = user ? { Authorization: `Bearer ${await userToken(user)}` } : {}
  const r = await fcfsRoutes.request(path, { method, headers }, env as never, ctx)
  await drain()
  return { status: r.status, body: await r.json() as { success: boolean; data: Record<string, unknown>; error?: string } }
}

beforeEach(() => {
  db = openLiveSchema()
  env = { DB: d1(db), JWT_SECRET: SECRET, ENVIRONMENT: 'development' } as unknown as Env
  db.exec(`CREATE TABLE IF NOT EXISTS fcfs_applications (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, user_id TEXT NOT NULL, status TEXT DEFAULT 'applied', created_at DATETIME DEFAULT (datetime('now')), selected_at DATETIME, UNIQUE(product_id, user_id))`)
  insert(db, 'users', { id: 7, name: '손님', email: 'a@test', created_at: new Date(Date.now() - 3600_000).toISOString().slice(0, 19).replace('T', ' ') })
  insert(db, 'sellers', { id: 34, name: '진짜 매장', status: 'approved', is_active: 1 })
  // 시범 상품 둘(부산 연제구 식사) + 지난 마감 + 정원. 화면 주소는 가려져 있고 원래 주소는 메타에 있다.
  insert(db, 'products', { id: 1, name: '소금빵', slug: 'demo-deal-1', category: 'meal_voucher', is_active: 1, seller_id: null, restaurant_address: '부산 연제구' })
  insert(db, 'products', { id: 2, name: '국밥', slug: 'demo-deal-2', category: 'meal_voucher', is_active: 1, seller_id: null, restaurant_address: '부산 연제구' })
  meta(1, { fcfs_enabled: '1', fcfs_spots: '5', fcfs_deadline: '2020-01-01T00:00:00Z', demo_src_addr: '부산 연제구 중앙천로39번길 13' })
  meta(2, { fcfs_enabled: '1', fcfs_spots: '3', fcfs_deadline: '2099-01-01T00:00:00Z' })
  // 진짜 추첨 상품
  insert(db, 'products', { id: 3, name: '진짜 추첨', slug: null, category: 'meal_voucher', is_active: 1, seller_id: 34, restaurant_address: '서울 마포구 양화로 1' })
  meta(3, { fcfs_enabled: '1', fcfs_spots: '4', fcfs_deadline: '2020-01-01T00:00:00Z' })
})
const openStore = (id: number, over: Record<string, unknown> = {}) => insert(db, 'products', {
  id, name: '돈까스 정식', slug: null, category: 'meal_voucher', is_active: 1, seller_id: 34, restaurant_name: '진짜돈까스', restaurant_address: '부산광역시 연제구 월드컵대로 1', ...over,
})

describe('① 서버가 알려 주는 값', () => {
  it('시범 상품은 정원·응모 수·마감을 싣지 않고 alert 만 싣는다. 결제를 막는 enabled 는 남는다', async () => {
    const r = await call('/1')
    expect(r.body.data).toMatchObject({ enabled: true, alert: true, spots: 0, appliedDisplay: 0, deadline: null })
    expect(JSON.stringify(r.body)).not.toContain('demo')
    const list = (await call('/active')).body.data as unknown as Array<{ id: number; fcfs: Record<string, unknown> }>
    expect(list.find((p) => p.id === 1)?.fcfs).toMatchObject({ alert: true, boost: false, spots: 0 })
    expect(JSON.stringify(list)).not.toContain('demo')
  })
  it('진짜 추첨은 그대로다', async () => {
    const r = await call('/3')
    expect(r.body.data).toMatchObject({ enabled: true, spots: 4, deadline: '2020-01-01T00:00:00Z' })
    expect(r.body.data.alert).toBeUndefined()
  })
  it('상세 응답도 같은 판정이라 자리 예약 글자가 맞는다', async () => {
    const m = (id: number) => buildDetailMeta(env.DB, id, new Map([[id, { fcfs_enabled: '1', fcfs_deadline: '2020-01-01T00:00:00Z' }]]), null)
    expect(await m(1)).toMatchObject({ fcfs_enabled: true, fcfs_alert: true, fcfs_deadline: null })
    expect(await m(3)).toMatchObject({ fcfs_enabled: true, fcfs_alert: false, fcfs_deadline: '2020-01-01T00:00:00Z' })
  })
})

describe('② 신청', () => {
  it('마감이 지났고 가입한 지 하루가 안 됐어도 알림은 신청된다. 두 번 눌러도 하나다', async () => {
    const a = await call('/1/apply', 'POST', 7)
    expect(a.body, JSON.stringify(a.body)).toMatchObject({ success: true, data: { applied: true, alert: true, already: false } })
    expect((await call('/1/apply', 'POST', 7)).body.data.already).toBe(true)
    expect(status('7')).toEqual(['demo'])
  })
  it('진짜 추첨의 마감과 가입 하루 제한은 그대로 막는다', async () => {
    expect((await call('/3/apply', 'POST', 7)).status).toBe(403)
    db.exec("UPDATE users SET created_at = '2020-01-01 00:00:00'")
    expect((await call('/3/apply', 'POST', 7)).body.error).toContain('마감')
  })
})

describe('③ 발송', () => {
  const wait = async () => { await call('/1/apply', 'POST', 7); await call('/2/apply', 'POST', 7) }
  it('같은 동네·같은 종류에 실제 이용권이 열리면 한 번 알린다. 여러 개 신청했어도 알림은 하나다', async () => {
    await wait()
    expect(await handleOpenAlertNotify(env, NOON)).toEqual({ notified: 0, closed: 0 })
    openStore(50)
    expect(await handleOpenAlertNotify(env, NOON)).toEqual({ notified: 1, closed: 2 })
    expect(inbox()).toEqual([{ user_id: '7', title: '부산 연제구에 이용권이 열렸어요', message: '진짜돈까스 · 돈까스 정식', link: '/pass/50' }])
    expect(status('7')).toEqual(['notified', 'notified'])
    expect(await handleOpenAlertNotify(env, NOON)).toEqual({ notified: 0, closed: 0 })
  })
  it('다시 신청하면 받을 수 있지만 같은 이용권으로 또 보내지 않는다', async () => {
    await wait(); openStore(50); await handleOpenAlertNotify(env, NOON)
    expect((await call('/1/me', 'GET', 7)).body.data.status).toBe('notified')
    expect((await call('/1/apply', 'POST', 7)).body.data.already).toBe(false)
    expect((await handleOpenAlertNotify(env, NOON)).notified).toBe(0)
    openStore(51, { name: '우동' })
    expect((await handleOpenAlertNotify(env, NOON)).notified).toBe(1)
  })
  it.each([
    ['다른 구', { restaurant_address: '부산 해운대구 우동 1' }],
    ['다른 종류', { category: 'beauty_voucher' }],
    ['꺼진 상품', { is_active: 0 }],
    ['또 다른 시범 상품', { slug: 'demo-deal-9', seller_id: null }],
    ['주소 없음', { restaurant_address: null }],
  ])('%s 이면 보내지 않는다', async (_n, over) => {
    await wait(); openStore(50, over)
    expect((await handleOpenAlertNotify(env, NOON)).notified).toBe(0)
    expect(status('7')).toEqual(['demo', 'demo'])
  })
  it('승인 전 매장이면 보내지 않는다', async () => {
    await wait(); db.exec("UPDATE sellers SET status = 'pending'"); openStore(50)
    expect((await handleOpenAlertNotify(env, NOON)).notified).toBe(0)
  })
  it('밤에는 보내지 않고 신청을 그대로 둔다', async () => {
    await wait(); openStore(50)
    expect(await handleOpenAlertNotify(env, NIGHT)).toMatchObject({ notified: 0, quiet: true })
    expect(status('7')).toEqual(['demo', 'demo'])
  })
  it('진짜 추첨 응모자는 건드리지 않는다', async () => {
    insert(db, 'fcfs_applications', { product_id: 3, user_id: '8', status: 'applied' })
    openStore(50, { restaurant_address: '서울 마포구 양화로 2' })
    expect((await handleOpenAlertNotify(env, NOON)).notified).toBe(0)
    expect(status('8')).toEqual(['applied'])
  })
  it('광역시 표기가 달라도 같은 동네로 읽는다', () => {
    expect(townKey('부산광역시 연제구 월드컵대로 1', 'x')).toBe(townKey('부산 연제구', 'x'))
    expect(townKey('부산', 'x')).toBeNull()
  })
})

describe('④ 화면', () => {
  const ok = (data: unknown) => Promise.resolve({ data: { success: true, data } })
  beforeEach(() => {
    __resetFcfsDetailStore(); localStorage.setItem('user_id', '7'); toastOk.mockReset(); get.mockReset(); post.mockReset()
    get.mockImplementation((u: string) => ok(u.endsWith('/me') ? { status: null } : { enabled: true, alert: true, spots: 0, appliedDisplay: 0, deadline: null }))
    post.mockImplementation(() => ok({ applied: true, alert: true, already: false }))
  })
  const RAFFLE = /응모|추첨|당첨|뽑|마감/
  it('응모 칸과 하단 버튼에 추첨 말이 없고, 누르면 신청 완료가 된다', async () => {
    const { container } = render(<><FcfsApplyBlock productId={1} reserve reserveAlert />
      <DealBottomBar isJoinable isPrelaunch={false} buyable joining={false} quantity={1} total={9000} setQuantity={() => {}} maxQty={5} unitPrice={9000} refPrice={12000} discountPct={25}
        dealPlan={null} dealUse={null} setDealUse={() => {}} canPayWithDeal={false} dealBalance={0} productId={1} onJoin={() => { throw new Error('결제가 열렸다') }} /></>)
    expect(container.querySelector('[data-fcfs-placeholder]'), '곧 사라질 빈 칸을 그리지 않는다').toBeNull()
    const btns = await screen.findAllByRole('button', { name: '오픈 알림 받기' })
    expect(btns, '같은 버튼이 한 화면에 둘이면 어느 것을 눌러야 하는지 망설인다').toHaveLength(1)
    expect(container.textContent).not.toMatch(RAFFLE)
    expect(container.textContent).not.toContain('오픈 예정')
    fireEvent.click(btns[0])
    await screen.findByRole('button', { name: '알림 신청 완료' })
    expect(container.textContent).not.toMatch(RAFFLE)
    await waitFor(() => expect(toastOk).toHaveBeenCalledWith(expect.stringContaining('이용권이 열리면 알려드릴게요')))
  })
  it('오픈 알림 상품은 목록에 아무 표시도 없다(대표 "오픈 예정 이거 빼줘"). 진짜 추첨 배지는 그대로다', () => {
    const t = (info: object) => { const { container } = render(<FcfsBadge info={info as never} />); return container.textContent }
    expect(t({ alert: true, spots: 5, appliedDisplay: 3 })).toBe('')
    expect(t({ alert: true, prelaunch: true, spots: 0, appliedDisplay: 0 })).toBe('')
    expect(t({ spots: 5, appliedDisplay: 3 })).toContain('뽑는데')
  })
  it('동네 상권 화면의 체험단 모집에 오픈 알림 상품을 섞지 않는다', () => {
    expect(readFileSync('src/pages/LocalTownPage.tsx', 'utf8')).toContain('filter((p) => !p.fcfs?.alert)')
  })
})

describe('④-2 PC 머리', () => {
  it('입점하지 않은 가게를 정식 등록 매장이라고 적지 않는다', () => {
    const t = (openAlert: boolean) => render(<DetailTitleHeader name="소금빵" storeName="연제구 베이커리" openAlert={openAlert} />).container.textContent
    expect(t(true)).toContain('연제구 베이커리')
    expect(t(true)).not.toContain('오픈 예정')
    expect(t(true)).not.toContain('정식 등록')
    expect(t(false)).toContain('정식 등록 매장')
    expect(readFileSync('src/worker/utils/detail-ssr-body.ts', 'utf8')).toContain("d.fcfs_alert ? '' : DETAIL_PC_COPY.registeredStore")
  })
})

describe('⑤ 지도 순서', () => {
  it('실제 추첨 → 입점 매장 → 오픈 예정. 거리순에서는 순서를 바꾸지 않는다', () => {
    const rows = [{ id: 1, f: { boost: false } }, { id: 2, f: undefined }, { id: 3, f: { boost: true } }]
    expect(rows.sort((a, b) => fcfsRank(b.f) - fcfsRank(a.f)).map((r) => r.id)).toEqual([3, 2, 1])
    expect(readFileSync('src/pages/RestaurantMapPage.tsx', 'utf8')).toContain("effectiveSort(sortBy, !!userLoc) === 'distance') return filtered")
  })
})
