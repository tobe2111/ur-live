/**
 * 라이브 오류 기록 3주치(126건)를 갈라 고친 것 〔2026-12-23 대표 "에러도 웬만한 것들 다 잡아줘"〕
 *
 * 못 막는 것: `safeError` 를 안 쓰고 직접 500 을 주는 라우트.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Hono } from 'hono'
import { sign } from 'hono/jwt'
import { safeError, maskTokens } from '@/worker/utils/safe-error'
import { verifyLogin } from '@/worker/utils/login-token-policy'
import { isForeignError } from '@/worker/routes/error-telemetry.routes'
import { generateSecureFilename } from '@/lib/upload-security'
import { readCode } from '../helpers/source-text'

const recorded = vi.fn(async (..._a: unknown[]) => {})
vi.mock('@/worker/utils/server-error-alert', () => ({ recordServerError: (...a: unknown[]) => recorded(...a) }))
beforeEach(() => recorded.mockClear())

const S = 'k'.repeat(32)
const app = (run: () => Promise<unknown>) => {
  const a = new Hono<{ Bindings: { DB: unknown } }>()
  a.get('/x', async (c) => { try { await run(); return c.json({ ok: 1 }) } catch (e) { return safeError(c, e, '요청 처리 중 오류가 발생했습니다', '[t]') } })
  return a.request('/x', {}, { DB: {} })
}

describe('로그인이 만료된 채 화면을 열면', () => {
  it('500 이 아니라 401 이다(앱이 자동으로 다시 로그인한다) · 장애로 적지 않는다', async () => {
    const t = await sign({ seller_id: 1, type: 'seller', exp: 1 }, S, 'HS256')
    const r = await app(() => verifyLogin(t, S))
    expect(r.status).toBe(401)
    expect(await r.json()).toMatchObject({ success: false, code: 'TOKEN_EXPIRED' })
    expect(recorded).not.toHaveBeenCalled()
  })
  it('로그인 토큰이 아닌 것도 401', async () => {
    const t = await sign({ purpose: 'pin', exp: 9999999999 }, S, 'HS256')
    expect((await app(() => verifyLogin(t, S))).status).toBe(401)
  })
  it('진짜 장애는 그대로 500 이고 적힌다', async () => {
    expect((await app(async () => { throw new Error('D1_ERROR') })).status).toBe(500)
    await vi.waitFor(() => expect(recorded).toHaveBeenCalled())
  })
  it('기록되는 문장에 토큰이 안 남는다', () => {
    expect(maskTokens('token (eyJhbGciOi.eyJzdWIi.4oV5Zg_pH-b) expired')).toBe('token (***) expired')
  })
})

describe('오류 기록 — 우리 것만', () => {
  it.each(['Uncaught Error: Error invoking postMessage: Java object is gone', 'Object Not Found Matching Id:3, MethodName:update, ParamCount:4', 'Script error.', 'Failed to fetch dynamically imported module: http://localhost:5199/src/x.tsx'])('버린다: %s', (m) => expect(isForeignError(m)).toBe(true))
  it.each(["Cannot read properties of null (reading 'id')", '[요청 실패] GET /api/orders → 500', 'Kakao Maps SDK load failed'])('남긴다: %s', (m) => expect(isForeignError(m)).toBe(false))
  it('받는 곳이 실제로 거른다', () => expect(readCode('src/worker/routes/error-telemetry.routes.ts')).toMatch(/if \(!message \|\| isForeignError\(message\)\) return/))
})

it('옛 안드로이드 앱에서도 사진 이름을 만든다 (randomUUID 없음)', () => {
  const real = crypto.randomUUID
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  try { expect(generateSecureFilename('a.jpg')).toMatch(/^upload_\d+_[0-9a-f]{8}\.jpg$/) } finally { Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true }) }
})

it('앱에 뒤로가기 기능이 없으면 붙이지 않는다', () => {
  expect(readCode('src/lib/native.ts')).toMatch(/isPluginAvailable\('App'\)\) throw/)
})
