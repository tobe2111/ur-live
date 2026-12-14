/**
 * 📦 2026-12-14 택배 자동 추적이 **처음부터 한 번도 안 됐다** — 라이브 실측 `GET /api/shipping/track/cj/…` 응답이
 * 전부 `"Authorization header is missing."`. 작성 때 머리말이 "무료 · 키 불필요" 라고 적고 인증 없이 불렀다.
 * 그리고 호출부가 둘이라 쿼리 모양이 서로 달랐다. 이 시험은 ① 자격을 붙여 부른다 ② 자격이 없으면 부르지 않는다
 * ③ 호출부는 하나다 ④ 두 응답 모양을 모두 정규화한다를 고정한다.
 * 못 막는 것: tracker.delivery 의 실제 스키마가 또 바뀌는 것(자격을 넣은 뒤 공개 엔드포인트 응답으로 판정한다).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { execSync } from 'node:child_process'
import { fetchTrackerDelivery } from '@/worker/utils/tracker-delivery'

afterEach(() => { vi.unstubAllGlobals() })

describe('tracker.delivery 호출', () => {
  it('자격이 없으면 부르지 않고 no_credentials', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    const r = await fetchTrackerDelivery('kr.cjlogistics', '1234', { env: {} })
    expect(r.ok).toBe(false)
    expect(r.error).toBe('no_credentials')
    expect(f).not.toHaveBeenCalled()
  })

  it('환경변수 자격을 TRACKQL-API-KEY 헤더로 붙이고, edges 모양 응답·대문자 code 를 정규화한다', async () => {
    const f = vi.fn(async (_url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>).Authorization).toBe('TRACKQL-API-KEY cid:csec')
      expect(String(init.body)).toMatch(/trackingNumber/)
      return new Response(JSON.stringify({ data: { track: {
        lastEvent: { time: '2026-12-14T10:00:00+09:00', status: { code: 'DELIVERED', name: '배달완료' }, description: '문 앞' },
        events: { edges: [
          { node: { time: '2026-12-13T10:00:00+09:00', status: { code: 'IN_TRANSIT', name: '이동중' }, description: null } },
          { node: { time: '2026-12-14T10:00:00+09:00', status: { code: 'DELIVERED', name: '배달완료' }, description: '문 앞' } },
        ] },
      } } }), { status: 200 })
    })
    vi.stubGlobal('fetch', f)
    const r = await fetchTrackerDelivery('kr.cjlogistics', '12 34', { env: { TRACKER_DELIVERY_CLIENT_ID: 'cid', TRACKER_DELIVERY_CLIENT_SECRET: 'csec' } })
    expect(f).toHaveBeenCalledTimes(1)
    expect(r.ok).toBe(true)
    expect(r.status).toBe('delivered')
    expect(r.progresses).toHaveLength(2)
    expect(r.lastProgress?.status.text).toBe('배달완료')
  })

  it('GraphQL 오류 문구를 그대로 돌려준다(라이브 판정용)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ errors: [{ message: 'Unknown argument' }] }), { status: 200 })))
    const r = await fetchTrackerDelivery('kr.cjlogistics', '1', { env: { TRACKER_DELIVERY_CLIENT_ID: 'a', TRACKER_DELIVERY_CLIENT_SECRET: 'b' } })
    expect(r.error).toBe('Unknown argument')
  })
})

describe('호출부는 하나', () => {
  it('apis.tracker.delivery 를 직접 부르는 곳은 SSOT 상수뿐', () => {
    const hits = execSync("git grep -l 'apis.tracker.delivery' -- 'src/*.ts' 'src/**/*.ts' ':!src/tests'", { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
    expect(hits).toEqual(['src/shared/constants/policy.ts'])
  })
  it('모든 호출이 env 를 넘긴다(자격을 찾을 수 있게)', () => {
    const lines = execSync("git grep -h 'fetchTrackerDelivery(' -- 'src/*.ts' 'src/**/*.ts' ':!src/tests' ':!src/worker/utils/tracker-delivery.ts'", { encoding: 'utf8' }).trim().split('\n')
    expect(lines.length).toBeGreaterThanOrEqual(4)
    for (const l of lines) expect(l).toMatch(/\{ env/)
  })
})
