/**
 * 📦 2026-12-15 tracker.delivery 공식 문서 대조 — 12-14 에 "문서 확인 전 추정" 으로 남겨 둔 것을 확정한다.
 * 대조한 곳: tracker.delivery/docs 의 tracking-api(질의 모양) · authentication(헤더) · api-schema(TrackEventStatusCode)
 *   · /carriers 와 공개 소스의 carrier 폴더(택배사 ID).
 * 이 시험이 고정하는 것: ① 우리 택배사 코드는 전부 공식 ID 다(GS 는 'kr.gspostbox' 가 없는 ID 였다 → kr.cvsnet)
 *   ② 장소(location.name)를 받아 온다 ③ 편의점 도착(AVAILABLE_FOR_PICKUP)을 버리지 않는다.
 * 못 막는 것: tracker.delivery 가 ID·스키마를 나중에 바꾸는 것(자격을 넣은 뒤 실제 송장으로 판정).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { COURIERS } from '@/worker/utils/courier-codes'
import { fetchTrackerDelivery } from '@/worker/utils/tracker-delivery'

afterEach(() => { vi.unstubAllGlobals() })

// 2026-12-15 공식 목록에서 확인한 국내 ID (필요한 것만)
const OFFICIAL_KR = new Set([
  'kr.cjlogistics', 'kr.cupost', 'kr.cvsnet', 'kr.daesin', 'kr.ilyanglogis', 'kr.kdexp', 'kr.chunilps',
  'kr.cway', 'kr.hanjin', 'kr.lotte', 'kr.epost', 'kr.logen', 'kr.coupangls', 'kr.kunyoung', 'kr.epost.ems',
])

describe('택배사 코드 = 공식 ID', () => {
  it('COURIERS 의 trackerCode 는 모두 공식 목록에 있다', () => {
    const bad = Object.entries(COURIERS).filter(([, c]) => !OFFICIAL_KR.has(c.trackerCode)).map(([k, c]) => `${k}:${c.trackerCode}`)
    expect(bad).toEqual([])
  })
  it('GS 편의점 택배는 kr.cvsnet', () => {
    expect(COURIERS.gs.trackerCode).toBe('kr.cvsnet')
  })
})

describe('질의·상태 정규화', () => {
  const env = { TRACKER_DELIVERY_CLIENT_ID: 'a', TRACKER_DELIVERY_CLIENT_SECRET: 'b' }
  it('장소를 요청하고 받아 온다', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      expect(String(init.body)).toMatch(/location \{ name \}/)
      return new Response(JSON.stringify({ data: { track: {
        lastEvent: { time: 't', status: { code: 'IN_TRANSIT', name: '이동중' }, location: { name: '옥천HUB' }, description: null },
        events: { edges: [{ node: { time: 't', status: { code: 'IN_TRANSIT', name: '이동중' }, location: { name: '옥천HUB' }, description: null } }] },
      } } }), { status: 200 })
    }))
    const r = await fetchTrackerDelivery('kr.cjlogistics', '1', { env })
    expect(r.lastProgress?.location?.name).toBe('옥천HUB')
    expect(r.progresses[0].location?.name).toBe('옥천HUB')
  })
  it('AVAILABLE_FOR_PICKUP(편의점 도착)은 배송 출발 칸, 배송완료는 아니다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { track: {
      lastEvent: { time: 't', status: { code: 'AVAILABLE_FOR_PICKUP', name: '점포도착' }, location: null, description: null },
      events: { edges: [] },
    } } }), { status: 200 })))
    const r = await fetchTrackerDelivery('kr.cvsnet', '1', { env })
    expect(r.status).toBe('out_for_delivery')
  })
})
