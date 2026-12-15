/**
 * 📦 tracker.delivery GraphQL 클라이언트 — 택배 자동 추적의 **유일한** 호출부(SSOT).
 *
 * 🩸 2026-12-14 라이브 실측(`GET /api/shipping/track/cj/…`): 응답이 전부 `"Authorization header is missing."` 였다.
 *   2026-05-25 작성 때 머리말이 *"무료 공개 API — API key 불필요"* 라고 적었고 그 전제로 인증 없이 불렀다 →
 *   **자동 추적이 처음부터 한 번도 안 됐다**(배송완료는 7일 추정으로만 넘어갔다). 이제 자격을 붙여 부른다:
 *   `Authorization: TRACKQL-API-KEY <client_id>:<client_secret>` (tracker.delivery 콘솔에서 발급).
 *   자격은 환경변수 `TRACKER_DELIVERY_CLIENT_ID`/`_SECRET` 우선, 없으면 `platform_settings` 의 같은 이름 소문자 키
 *   (어드민 플랫폼 설정 → 연동 자격 칸에서 넣는다). 자격이 없으면 호출하지 않고 `error:'no_credentials'` 를 돌려준다.
 * 🩸 같은 날 정정: 호출부가 둘이었고 쿼리 모양이 서로 달랐다(`features/orders` 쪽 `trackId`+edges vs 여기 `trackingNumber`+배열).
 *   이제 여기 하나다. 응답은 두 모양(edges/node · 배열, status.code · status.id)을 모두 받아 정규화한다.
 * ✅ 2026-12-15 공식 문서 대조(tracker.delivery/docs — tracking-api · authentication · api-schema): 질의 모양
 *   (`track(carrierId, trackingNumber){ lastEvent events(last:N){ edges{ node } } }`)·인증 헤더·상태 코드 9개가 문서와 같다.
 *   문서 대조로 고친 것: 장소(`location { name }`)를 받지 않고 있었다 · `AVAILABLE_FOR_PICKUP`(편의점 도착)을 unknown 으로 버렸다.
 */

import { SHIPPING_DEFAULTS } from '../../shared/constants/policy'

export interface TrackerProgress {
  time: string         // ISO 8601
  status: { id: string; text: string }
  location: { name: string | null } | null
  description: string | null
}

export interface TrackerResult {
  ok: boolean
  /** 정규화된 status — 우리 시스템 enum */
  status: 'pending' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'returned' | 'error' | 'unknown'
  /** 마지막 이벤트 */
  lastProgress: TrackerProgress | null
  /** 전체 progresses (audit 용) */
  progresses: TrackerProgress[]
  /** raw 에러 메시지 (있다면) */
  error?: string
}

/**
 * tracker.delivery status.id → 우리 시스템 enum.
 * tracker.delivery v2 `TrackEventStatusCode`(공식 스키마, 대문자): UNKNOWN / INFORMATION_RECEIVED / AT_PICKUP /
 *   IN_TRANSIT / OUT_FOR_DELIVERY / ATTEMPT_FAIL / DELIVERED / AVAILABLE_FOR_PICKUP / EXCEPTION
 */
function normalizeStatus(id: string): TrackerResult['status'] {
  const v = String(id || '').toLowerCase() // v2 는 'DELIVERED' 같은 대문자 code — 소문자로 맞춘다
  if (v === 'delivered') return 'delivered'
  if (v === 'out_for_delivery') return 'out_for_delivery'
  // 편의점 택배(CU·GS)는 '점포 도착 · 찾아가세요' 가 사실상 도착이다 — 배송 출발과 같은 칸으로 본다(배송완료는 아님).
  if (v === 'available_for_pickup') return 'out_for_delivery'
  if (v === 'in_transit' || v === 'at_pickup') return 'in_transit'
  if (v === 'information_received') return 'pending'
  if (v === 'exception' || v === 'attempt_fail') return 'error'
  if (v === 'returned') return 'returned'
  return 'unknown'
}

const TRACK_QUERY = `
query Track($carrierId: ID!, $trackingNumber: String!) {
  track(carrierId: $carrierId, trackingNumber: $trackingNumber) {
    lastEvent { time status { code name } location { name } description }
    events(last: 30) { edges { node { time status { code name } location { name } description } } }
  }
}
`

type TrackerEnv = { DB?: D1Database; TRACKER_DELIVERY_CLIENT_ID?: string; TRACKER_DELIVERY_CLIENT_SECRET?: string } | Record<string, unknown>

let _authCache: { at: number; value: string | null } | null = null
/** 자격 → Authorization 헤더 값. 없으면 null. platform_settings 조회는 isolate 당 5분 캐시. */
export async function resolveTrackerAuth(env: TrackerEnv | undefined): Promise<string | null> {
  const e = (env ?? {}) as { DB?: D1Database; TRACKER_DELIVERY_CLIENT_ID?: string; TRACKER_DELIVERY_CLIENT_SECRET?: string }
  const id = String(e.TRACKER_DELIVERY_CLIENT_ID ?? '').trim()
  const secret = String(e.TRACKER_DELIVERY_CLIENT_SECRET ?? '').trim()
  if (id && secret) return `TRACKQL-API-KEY ${id}:${secret}`
  if (!e.DB) return null
  if (_authCache && Date.now() - _authCache.at < 300_000) return _authCache.value
  let value: string | null = null
  try {
    const { results } = await e.DB.prepare(
      "SELECT key, value FROM platform_settings WHERE key IN ('tracker_delivery_client_id','tracker_delivery_client_secret')",
    ).all<{ key: string; value: string | null }>()
    const m = new Map((results ?? []).map(r => [r.key, String(r.value ?? '').trim()]))
    const pid = m.get('tracker_delivery_client_id'), psec = m.get('tracker_delivery_client_secret')
    if (pid && psec) value = `TRACKQL-API-KEY ${pid}:${psec}`
  } catch { /* 표 없음 등 — 자격 없음으로 */ }
  _authCache = { at: Date.now(), value }
  return value
}

/**
 * tracker.delivery API 호출.
 * carrierId: 'kr.cjlogistics' 같은 표준 코드 (courier-codes.ts 의 trackerCode).
 */
export async function fetchTrackerDelivery(
  carrierId: string,
  trackingNumber: string,
  options: { timeoutMs?: number; env?: TrackerEnv } = {},
): Promise<TrackerResult> {
  if (!carrierId || !trackingNumber) {
    return { ok: false, status: 'error', lastProgress: null, progresses: [], error: 'invalid_input' }
  }
  const auth = await resolveTrackerAuth(options.env)
  if (!auth) return { ok: false, status: 'error', lastProgress: null, progresses: [], error: 'no_credentials' }

  const timeout = options.timeoutMs ?? 5000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)

  try {
    const res = await fetch(SHIPPING_DEFAULTS.TRACKER_DELIVERY_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', Authorization: auth },
      body: JSON.stringify({
        query: TRACK_QUERY,
        variables: { carrierId, trackingNumber: trackingNumber.replace(/\s+/g, '') },
      }),
      signal: controller.signal,
    })
    clearTimeout(timer)

    if (!res.ok) {
      return { ok: false, status: 'error', lastProgress: null, progresses: [], error: `HTTP ${res.status}` }
    }

    const data = await res.json().catch(() => null) as any
    if (!data) {
      return { ok: false, status: 'error', lastProgress: null, progresses: [], error: 'invalid_json' }
    }

    if (data.errors) {
      const msg = (data.errors[0]?.message || 'graphql_error') as string
      return { ok: false, status: 'error', lastProgress: null, progresses: [], error: msg.slice(0, 100) }
    }

    const track = data?.data?.track
    if (!track) {
      return { ok: false, status: 'unknown', lastProgress: null, progresses: [] }
    }

    // events — v2 는 edges/node 연결, 옛 모양은 배열. 둘 다 받는다.
    type RawEv = { time: string; status: { id?: string; code?: string; name?: string; text?: string }; location?: { name?: string | null } | null; description?: string | null }
    const evs = track.events ?? track.progresses ?? []
    const eventsRaw = (Array.isArray(evs) ? evs : (evs.edges ?? []).map((e: { node: RawEv }) => e.node)) as RawEv[]

    const progresses: TrackerProgress[] = eventsRaw.map(ev => ({
      time: ev.time,
      status: { id: ev.status?.code || ev.status?.id || '', text: ev.status?.name || ev.status?.text || '' },
      location: ev.location ? { name: ev.location.name ?? null } : null,
      description: ev.description ?? null,
    }))

    const last = (track.lastEvent ?? eventsRaw[eventsRaw.length - 1]) as any
    const lastProgress: TrackerProgress | null = last
      ? {
          time: last.time,
          status: { id: last.status?.code || last.status?.id || '', text: last.status?.name || last.status?.text || '' },
          location: last.location ? { name: last.location.name ?? null } : null,
          description: last.description ?? null,
        }
      : null

    const status = lastProgress ? normalizeStatus(lastProgress.status.id) : 'unknown'

    return { ok: true, status, lastProgress, progresses }
  } catch (err: any) {
    clearTimeout(timer)
    const msg = err?.name === 'AbortError' ? 'timeout' : (err?.message || 'fetch_failed')
    return { ok: false, status: 'error', lastProgress: null, progresses: [], error: String(msg).slice(0, 100) }
  }
}
