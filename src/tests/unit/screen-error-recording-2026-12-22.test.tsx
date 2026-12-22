/**
 * 📮 2026-12-22 (대표 "페이지마다 에러들이 아직 있는 경우가 많았어. 어떻게 해결할까?")
 *   화면이 깨진 것과 버튼이 거절된 것이 **우리 기록에 남는지**.
 * ⚠️ 못 막는 것: 라이브 D1 에 실제로 쌓이는지(배포 뒤 조회로 판정) · 문구만 틀린 오류.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import ErrorBoundary from '@/components/ErrorBoundary'
import { watchApiFailures } from '@/lib/error-telemetry'
import { maskApiPath, shouldReportApi } from '@/lib/api-failure-report'

const sent: Array<Record<string, string>> = []
beforeEach(() => {
  sent.length = 0
  localStorage.clear()
  // 기록은 sendBeacon 이 안 되면 fetch 로 간다 — jsdom 은 Blob 본문을 못 읽어 그 길로 받는다.
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: () => false })
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(null, { status: 204 }) }))
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
function watched(reply: () => Promise<Response>) {
  const target = { fetch: vi.fn(reply) as unknown as typeof fetch, location: { origin: 'https://urdeal.kr' } }
  watchApiFailures(target)
  return target
}
const settle = () => new Promise((r) => setTimeout(r, 30))

describe('📮 버튼이 거절되면 남는다', () => {
  it('실패한 요청을 적고, 부른 쪽은 본문을 그대로 읽는다', async () => {
    const t = watched(async () => json(400, { success: false, code: 'BAD_PRICE', error: '가격을 확인해 주세요' }))
    const res = await t.fetch('/api/seller/products/3123?x=1', { method: 'PATCH' })
    expect(await res.json()).toMatchObject({ code: 'BAD_PRICE' })
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].type).toBe('api')
    expect(sent[0].message).toBe('[요청 실패] PATCH /api/seller/products/N → 400 BAD_PRICE · 가격을 확인해 주세요')
  })

  it('전화번호·메일은 적지 않는다', async () => {
    const t = watched(async () => json(409, { error: '010-1234-5678 a@b.com 은 이미 있어요' }))
    await t.fetch('/api/store')
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].message).not.toMatch(/1234|a@b/)
  })

  it('성공·로그인 안 함·남의 주소·기록 요청 자신은 적지 않는다', async () => {
    await watched(async () => json(200, {})).fetch('/api/a')
    await watched(async () => json(401, {})).fetch('/api/a')
    await watched(async () => json(500, {})).fetch('https://example.com/api/a')
    await watched(async () => json(500, {})).fetch('/api/_errors/log')
    await settle()
    expect(sent).toHaveLength(0)
    expect(shouldReportApi('/api/a', 500)).toBe(true)
  })

  it('연결이 끊기면 부른 쪽이 그 에러를 그대로 받는다', async () => {
    await expect(watched(async () => { throw new TypeError('Failed to fetch') }).fetch('/api/a')).rejects.toThrow('Failed to fetch')
  })

  it('주소의 번호·초대 토큰을 가린다', () => {
    expect(maskApiPath('/api/orders/95/refund?a=1')).toBe('/api/orders/N/refund')
    expect(maskApiPath('/api/store/agency/abcdefghijklmnopqrstuvwxyzabcdefghijk')).toBe('/api/store/agency/N')
  })
})

describe('📮 화면이 깨지면 남는다', () => {
  it('오류 화면을 그리면서 기록도 보낸다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => { throw new Error('x.map is not a function') }
    render(<ErrorBoundary><Broken /></ErrorBoundary>)
    expect(screen.queryAllByText(/문제|오류/).length).toBeGreaterThan(0)
    await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0))
    expect(sent[0].message).toContain('화면 깨짐')
    expect(sent[0].message).toContain('x.map is not a function')
  })
})
