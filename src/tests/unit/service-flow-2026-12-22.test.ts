/**
 * 🧭 2026-12-22 대표 "5번 정산부분 수정하고, 비즈니스모델 개선. 서비스 흐름도 개선해줘."
 *   ① 정산 안내 날짜가 실제 규칙(월요일 09:45 회차 + 결제 7일)과 같다: 진짜 유보 SQL 로 날짜를 굴려 대조
 *   ② 비밀번호 찾기: 진짜 라우트를 라이브 구조 DB 위에서
 *   ③ 교환권 탭 → 지도, 빈 지역 안내, 구성 필수, 방문 기록
 * ⚠️ 못 보는 것: 실제 메일 도착, 브라우저 화면, 운영자가 목요일에 실제로 이체하는지.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { Hono } from 'hono'
import { nextUnbatchedPayoutDateKst, STORE_PAYOUT_WHEN } from '@/shared/store-payout-day'
import { buildPayoutHoldSql } from '@/worker/utils/payout-hold'
import { PARTNER_FACTS } from '@/shared/partners-facts'
import { PC_TOPNAV_SERVICES } from '@/shared/pc-topnav-first'
import { hashPassword, verifyPassword } from '@/lib/password'
import { d1, insert, openLiveSchema, q, q1, SECRET, type Raw } from '../helpers/live-d1'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
const mails: { to: string; html: string }[] = []
vi.mock('@/services/email', () => ({ sendEmail: vi.fn(async (m: { to: string; html: string }) => { mails.push(m); return { success: true } }) }))
import { passwordResetRouter } from '@/worker/routes/auth-password-reset'

const R = (p: string) => readFileSync(p, 'utf8')
const kst = (s: string) => Date.parse(`${s}+09:00`)
const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ')

describe('① 정산 안내 = 실제 규칙', () => {
  it('아직 안 묶인 돈의 날짜: 월요일 09:45 전이면 이번 주, 뒤면 다음 주 목요일', () => {
    expect(nextUnbatchedPayoutDateKst(kst('2026-12-21T09:44:00'))).toBe('2026-12-24')
    expect(nextUnbatchedPayoutDateKst(kst('2026-12-21T09:45:00'))).toBe('2026-12-31')
    expect(nextUnbatchedPayoutDateKst(kst('2026-12-22T12:00:00'))).toBe('2026-12-31')
    expect(nextUnbatchedPayoutDateKst(kst('2026-12-27T23:00:00'))).toBe('2026-12-31')
  })

  /** 쓴 시각·결제 시각 → 실제 유보 SQL 을 매주 월요일 회차에 돌려 처음 잡히는 주의 목요일. */
  function realPayday(usedAt: string, paidAt: string): string {
    const db = new DatabaseSync(':memory:')
    db.exec('CREATE TABLE vouchers (id INTEGER, created_at TEXT); CREATE TABLE ledger_entries (event_type TEXT, reference_id TEXT, created_at TEXT)')
    db.prepare('INSERT INTO vouchers VALUES (1, ?)').run(utc(kst(paidAt)))
    db.prepare("INSERT INTO ledger_entries VALUES ('voucher_used', 'voucher:1', ?)").run(utc(kst(usedAt)))
    const { sql } = buildPayoutHoldSql(14, 7)
    for (let monday = kst('2026-12-07T09:45:00'); ; monday += 7 * 86_400_000) {
      if (monday < kst(usedAt)) continue
      const at = sql.replaceAll("'now'", `'${utc(monday)}'`)
      const n = (db.prepare(`SELECT COUNT(*) n FROM ledger_entries WHERE 1=1 ${at}`).get() as { n: number }).n
      if (n) return new Date(monday + 3 * 86_400_000 + 9 * 3600_000).toISOString().slice(0, 10)
    }
  }
  it('약속은 "사용한 다음 주 목요일, 늦어도 그다음 주": 한 주의 모든 요일과 모든 결제 시점에서 참', () => {
    expect(STORE_PAYOUT_WHEN).toBe('사용한 다음 주 목요일, 늦어도 그다음 주 목요일')
    expect(realPayday('2026-12-09T12:00:00', '2026-11-20T12:00:00'), '미리 산 이용권').toBe('2026-12-17')
    expect(realPayday('2026-12-09T12:00:00', '2026-12-09T11:00:00'), '사자마자 쓴 이용권').toBe('2026-12-24')
    for (let d = 7; d <= 13; d++) for (const hh of ['00', '12', '23']) for (const paidBefore of [0, 1, 3, 6, 7, 8, 30]) {
      const used = `2026-12-${String(d).padStart(2, '0')}T${hh}:30:00`
      const paid = new Date(kst(used) - paidBefore * 86_400_000 + 9 * 3600_000).toISOString().slice(0, 19)
      expect(['2026-12-17', '2026-12-24'], `${used} · 결제 ${paidBefore}일 전`).toContain(realPayday(used, paid))
    }
  })
  it('손님·사장님·제안서가 같은 말을 하고, 옛 약속이 없다', () => {
    expect(PARTNER_FACTS.storePayoutRange).toBe('사용한 다음 주, 늦어도 그다음 주')
    expect(R('docs/business/proposals/deck-common.mjs')).toContain(`storePayoutRange: '${PARTNER_FACTS.storePayoutRange}'`)
    for (const f of ['src/pages/store-new/StoreBankPage.tsx', 'src/pages/user-profile/seller-section/PayoutSheet.tsx']) expect(R(f)).toContain('STORE_PAYOUT_WHEN}')
    for (const f of ['src/pages/store-new/StoreBankPage.tsx', 'src/pages/user-profile/seller-section/PayoutSheet.tsx', 'src/shared/landing-faq.ts', 'src/features/cs/api/cs-faq.ts'])
      expect(R(f), f).not.toMatch(/지난주 사용분을 매주 목요일|매주 목요일, 지난주/)
  })
})

describe('② 비밀번호 찾기', () => {
  let raw: Raw
  const env = () => ({ DB: d1(raw), JWT_SECRET: SECRET, RESEND_API_KEY: 'x' }) as never
  const app = new Hono().route('/api/auth', passwordResetRouter as never)
  let ip = 0
  const post = (path: string, body: unknown, e: unknown = env()) => app.request(`/api/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.0.0.${++ip}` }, body: JSON.stringify(body),
  }, e as never)
  const tokenOf = (i = mails.length - 1) => /#token=([0-9a-f]{64})/.exec(mails[i].html)![1]
  const NEW = 'Newpass12!'

  beforeEach(async () => {
    mails.length = 0
    raw = openLiveSchema()
    insert(raw, 'users', { id: 1, email: 'mail@example.com', name: '이메일손님', password_hash: await hashPassword('Oldpass12!') })
    insert(raw, 'users', { id: 2, email: 'kakao@example.com', name: '카카오손님' })
  })
  afterEach(() => raw.close())

  it('링크로 새 비밀번호를 정하고, 같은 링크는 두 번 못 쓴다', async () => {
    expect((await post('forgot-password', { email: 'mail@example.com' })).status).toBe(200)
    expect(mails).toHaveLength(1)
    const token = tokenOf()
    expect(q1<{ token: string }>(raw, 'SELECT token FROM password_reset_tokens')!.token, '원문을 저장하면 안 된다').not.toContain(token)
    expect((await post('reset-password', { token, new_password: 'short' })).status).toBe(400)
    expect((await post('reset-password', { token, new_password: NEW })).status, '규칙 실패가 링크를 태우지 않는다').toBe(200)
    const h = q1<{ password_hash: string }>(raw, 'SELECT password_hash FROM users WHERE id = 1')!.password_hash
    expect((await verifyPassword(NEW, h)).valid).toBe(true)
    expect((await post('reset-password', { token, new_password: 'Another12!' })).status).toBe(400)
  })
  it('없는 이메일·카카오 전용 계정에는 안 보내고, 답은 똑같다', async () => {
    const a = await (await post('forgot-password', { email: 'mail@example.com' })).json()
    const b = await (await post('forgot-password', { email: 'nobody@example.com' })).json()
    const c = await (await post('forgot-password', { email: 'kakao@example.com' })).json()
    expect(b).toEqual(a); expect(c).toEqual(a)
    expect(mails.map((m) => m.to)).toEqual(['mail@example.com'])
  })
  it('만료된 링크·셀러용 토큰은 안 통한다', async () => {
    await post('forgot-password', { email: 'mail@example.com' })
    const token = tokenOf()
    raw.exec("UPDATE password_reset_tokens SET user_type = 'seller'")
    expect((await post('reset-password', { token, new_password: NEW })).status).toBe(400)
    raw.exec("UPDATE password_reset_tokens SET user_type = 'user', expires_at = '2020-01-01T00:00:00.000Z'")
    expect((await post('reset-password', { token, new_password: NEW })).status).toBe(400)
  })
  it('한 사람에게 살아 있는 링크는 3개까지', async () => {
    for (let i = 0; i < 5; i++) await post('forgot-password', { email: 'mail@example.com' })
    expect(mails).toHaveLength(3)
    expect(q(raw, 'SELECT id FROM password_reset_tokens')).toHaveLength(3)
  })
  it('메일 수단이 없으면 보냈다고 하지 않는다', async () => {
    expect((await post('forgot-password', { email: 'mail@example.com' }, { DB: d1(raw), JWT_SECRET: SECRET })).status).toBe(503)
  })
  it('로그인 화면에 입구가 있고 재설정 화면이 이어진다', () => {
    expect(R('src/pages/LoginPage.tsx')).toMatch(/setShowForgotPassword\(true\)/)
    expect(R('src/App.tsx')).toContain('path="/reset-password"')
    expect(R('src/worker/routes/auth.routes.ts')).toContain("authRouter.route('/', passwordResetRouter)")
  })
})

describe('③ 막다른 길을 없앤다', () => {
  it('교환권은 메뉴 네 곳에서 빠지고 지도가 들어간다. 내 딜에서 가는 길은 남는다', () => {
    expect(PC_TOPNAV_SERVICES.map((x) => x.label)).not.toContain('교환권')
    for (const f of ['src/components/main/BottomNav.tsx', 'src/components/main/DesktopTopNav.tsx', 'src/components/DesktopLiveSidebar.tsx', 'src/components/ConsumerFrameRails.tsx'])
      expect(R(f), f).toContain('EXCHANGE_VOUCHER_TAB_HIDDEN')
    expect(R('src/pages/MyDealHistoryPage.tsx')).toContain("navigate('/vouchers')")
  })
  it('하단 탭에 지도가 있으면 떠 있는 지도 버튼은 안 그린다(같은 버튼 둘)', () => {
    expect(R('src/pages/mobile-home/MapPill.tsx')).toContain('if (EXCHANGE_VOUCHER_TAB_HIDDEN) return null')
  })
  it('딜 없는 지역에서 살 수 없는 교환권을 권하지 않는다', () => {
    const s = R('src/pages/main-home/GroupBuyFeed.tsx')
    expect(s).not.toContain('교환권은 지역과 상관없이 바로 살 수 있어요')
    expect(s).not.toContain('to="/vouchers"')
  })
  it('이용권 구성은 두 등록 화면 모두 필수', () => {
    const f = R('src/pages/store-new/FirstVoucherPage.tsx')
    expect(f).toContain('if (!name.trim() || !contents.trim() ||')
    expect(f).toContain('description: contents.trim()')
    expect(R('src/pages/SellerMealVoucherNewPage.tsx')).toMatch(/s === 1 && form\.category !== 'stay_voucher' && !form\.description\.trim\(\)/)
  })
  it('상품 조회·결제 누름을 화면이 보내고 서버가 받는다', () => {
    const d = R('src/pages/GroupBuyDetailPage.tsx')
    const stay = R('src/pages/StayDetailPage.tsx') // 🏨 2026-12-23 숙소도 같은 두 단계를 센다
    for (const e of ['product_viewed', 'buy_clicked']) {
      expect(d).toContain(`trackFunnel('${e}'`)
      expect(stay).toContain(`trackFunnel('${e}'`)
      expect(R('src/features/analytics/api/funnel.routes.ts')).toContain(`'${e}',`)
    }
  })
  it("'이 이용권 팔기' 는 이용 안내 아래", () => {
    const d = R('src/pages/GroupBuyDetailPage.tsx')
    expect(d.indexOf('<SellThisCard ')).toBeGreaterThan(d.indexOf('id="gb-sec-info"'))
  })
})
