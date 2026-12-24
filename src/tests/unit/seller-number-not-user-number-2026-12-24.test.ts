/**
 * 🔐 손님 번호를 매장 번호로 읽지 않는다 (2026-12-24)
 *
 * 상품 일괄 등록(`/api/bulk-upload/upload`)과 유튜브 신청 3곳이 로그인만 확인하고 그 번호를 `sellers.id` 로 찾았다.
 * 손님 #7 이 매장 #7 에 상품을 넣을 수 있었다. 실제 라우트를 라이브와 같은 구조의 DB 위에서 돌려 본다.
 *
 * 못 막는 것: 이 두 파일 밖에서 새로 생기는 같은 실수 중 SQL 모양이 다른 것(마지막 시험은 `id = ? OR username = ?` 모양만 본다).
 */
import { describe, it, expect } from 'vitest'
import { Hono } from 'hono'
import { sign } from 'hono/jwt'
import { execFileSync } from 'node:child_process'
import { d1, openLiveSchema, insert, makeCtx, SECRET } from '../helpers/live-d1'
import { bulkUploadRoutes } from '@/features/bulk-upload/api/bulk-upload.routes'
import { youtubeGrowthRoutes } from '@/features/youtube-growth/api/youtube-growth.routes'

const now = () => Math.floor(Date.now() / 1000)

async function setup() {
  const raw = openLiveSchema()
  const env = { DB: d1(raw), JWT_SECRET: SECRET, ENVIRONMENT: 'development' } as Record<string, unknown>
  const store = insert(raw, 'sellers', { username: 'store-a', name: '시험 매장', email: 'a@example.test', password_hash: 'x', status: 'approved' })
  const app = new Hono()
  app.route('/api/bulk-upload', bulkUploadRoutes)
  app.route('/api/youtube-growth', youtubeGrowthRoutes)
  const tok = (type: string) => sign({ type, sub: String(store), userId: store, ...(type === 'seller' ? { seller_id: store } : {}), iat: now(), exp: now() + 3600 }, SECRET)
  const call = async (method: string, path: string, token: string, body?: unknown) => {
    const { ctx, drain } = makeCtx()
    const res = await app.request(path, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}),
    }, env, ctx)
    await drain()
    return res.status
  }
  const count = () => (raw.prepare('SELECT COUNT(*) n FROM products WHERE seller_id = ?').get(store) as { n: number }).n
  return { tok, call, count }
}

const ROWS = { products: [{ name: '시험 상품', price: '1000', stock: '1' }] }

describe('매장 창구는 사장님 토큰만 받는다', () => {
  it('🔴 매장과 번호가 같은 손님이 일괄 등록을 부르면 403 이고 상품이 안 생긴다', async () => {
    const { tok, call, count } = await setup()
    expect(await call('POST', '/api/bulk-upload/upload', await tok('user'), ROWS)).toBe(403)
    expect(count()).toBe(0)
  })

  it('사장님은 그대로 등록된다', async () => {
    const { tok, call, count } = await setup()
    expect(await call('POST', '/api/bulk-upload/upload', await tok('seller'), ROWS)).toBe(200)
    expect(count()).toBe(1)
  })

  it('🔴 유튜브 신청 3곳도 손님·어드민 번호를 매장 번호로 읽지 않는다', async () => {
    const { tok, call } = await setup()
    for (const type of ['user', 'admin']) {
      const t = await tok(type)
      expect(await call('GET', '/api/youtube-growth/my', t)).toBe(403)
      expect(await call('POST', '/api/youtube-growth/request', t, { channel_url: 'https://youtube.com/@x', subscribers: 1000 })).toBe(403)
      expect(await call('POST', '/api/youtube-growth/confirm', t, { paymentKey: 'x', orderId: 'x', amount: 1 })).toBe(403)
    }
    expect(await call('GET', '/api/youtube-growth/my', await tok('seller'))).toBe(200)
  })

  it('로그인 번호를 매장 번호이자 아이디로 동시에 찾는 조회가 없다', () => {
    let hits = ''
    try { hits = execFileSync('grep', ['-rnE', 'FROM sellers WHERE (id = \\? OR username = \\?|username = \\? OR id = \\?)', 'src/features', 'src/worker', '--include=*.ts'], { encoding: 'utf8' }) } catch { /* 0건이면 grep 이 1로 끝난다 */ }
    expect(hits).toBe('')
  })
})
