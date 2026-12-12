/**
 * 🏨 온다(ONDA) 판매처(Channel) API 클라이언트 — 2026-12-12 연동 뼈대.
 *
 * - 인증: `Authorization: {발급 키}` — Bearer 접두사 **없이** 보낸다(온다 FAQ).
 * - 주소(base URL)와 키는 제휴 계약 뒤 온다 담당자가 준다. 레포에 적지 않는다(시크릿).
 * - `fetchImpl` 을 주입받는다 → 테스트는 가짜 응답만 쓴다. 실 키·라이브 호출 없음.
 *
 * 🛑 이 파일은 아직 어디에도 배선되지 않았다(라우터·cron·결제 경로 무접촉).
 *    켜는 순서는 docs/design/onda-channel-integration-2026-12.md §6.
 */
import type {
  OndaBooking, OndaCancelBody, OndaCancelResult, OndaCheckAvail, OndaCreateBookingBody,
  OndaInventory, OndaLocale, OndaRefundPolicy,
} from './types'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface OndaChannelConfig {
  baseUrl: string
  apiKey: string
  fetchImpl?: FetchLike
  timeoutMs?: number
  locale?: OndaLocale
}

export class OndaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
    readonly path: string,
  ) {
    super(message)
    this.name = 'OndaApiError'
  }
}

/** 같은 channel_booking_number 로 두 번 만들 때 온다가 주는 400 문구 */
export const ONDA_DUPLICATE_BOOKING_MESSAGE = 'channel booking number is exist already'

export function isDuplicateBookingError(err: unknown): boolean {
  if (!(err instanceof OndaApiError) || err.status !== 400) return false
  const text = typeof err.body === 'string' ? err.body : JSON.stringify(err.body ?? '')
  return text.toLowerCase().includes(ONDA_DUPLICATE_BOOKING_MESSAGE)
}

function cleanBase(url: string): string {
  const u = String(url || '').trim().replace(/\/+$/, '')
  if (!/^https:\/\//.test(u)) throw new Error('ONDA base URL 은 https 여야 합니다')
  return u
}

function qs(params: Record<string, string | number | Array<string | number> | undefined>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '') continue
    if (Array.isArray(v)) for (const x of v) sp.append(k, String(x))
    else sp.append(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

const enc = (v: string | number) => encodeURIComponent(String(v))

export function createOndaChannelClient(cfg: OndaChannelConfig) {
  if (!cfg.apiKey) throw new Error('ONDA API 키가 없습니다 (계약 후 발급)')
  const base = cleanBase(cfg.baseUrl)
  const doFetch: FetchLike = cfg.fetchImpl ?? ((i, init) => fetch(i, init))
  const timeoutMs = cfg.timeoutMs ?? 10_000

  async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const headers: Record<string, string> = {
        Authorization: cfg.apiKey,
        Accept: 'application/json',
      }
      if (cfg.locale) headers.locale = cfg.locale
      if (body !== undefined) headers['Content-Type'] = 'application/json'
      const res = await doFetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      })
      const text = await res.text()
      let parsed: unknown = text
      try { parsed = text ? JSON.parse(text) : null } catch { /* JSON 아님 — 원문 유지 */ }
      if (!res.ok) {
        // 키·개인정보가 섞일 수 있어 본문은 메시지에 넣지 않는다(필드로만 보관).
        throw new OndaApiError(`ONDA ${method} ${path} → ${res.status}`, res.status, parsed, path)
      }
      return parsed as T
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    /** GET / — 서버 확인 */
    checkServer: () => call<unknown>('GET', '/'),

    // ── 콘텐츠 ──
    getProperty: (propertyId: string) => call<Record<string, unknown>>('GET', `/properties/${enc(propertyId)}`),
    getRoomtypes: (propertyId: string) => call<Record<string, unknown>>('GET', `/properties/${enc(propertyId)}/roomtypes`),
    getRateplans: (propertyId: string, roomtypeId: string) =>
      call<Record<string, unknown>>('GET', `/properties/${enc(propertyId)}/roomtypes/${enc(roomtypeId)}/rateplans`),

    // ── 재고·요금 ──
    /** GET /inventories — 요금제들의 기간 재고·요금 */
    async getInventories(rateplanIds: string[], from: string, to: string): Promise<OndaInventory[]> {
      const r = await call<{ inventories?: OndaInventory[] }>('GET', `/inventories${qs({ rateplan_id: rateplanIds, from, to })}`)
      return Array.isArray(r?.inventories) ? r.inventories : []
    },

    /** 결제 직전 재확인 — 투숙일별 재고 */
    checkAvail: (propertyId: string, roomtypeId: string, rateplanId: string, checkin: string, checkout: string) =>
      call<OndaCheckAvail>('GET',
        `/properties/${enc(propertyId)}/roomtypes/${enc(roomtypeId)}/rateplans/${enc(rateplanId)}/checkavail${qs({ checkin, checkout })}`),

    /** 결제 직전 필수 — 실제 적용될 취소·환불 정책(Dynamic Policy). 고객에게 이걸 보여줘야 한다. */
    getRefundPolicy: (propertyId: string, roomtypeId: string, rateplanId: string, checkin: string, checkout: string) =>
      call<OndaRefundPolicy>('GET',
        `/properties/${enc(propertyId)}/roomtypes/${enc(roomtypeId)}/rateplans/${enc(rateplanId)}/refund_policy${qs({ checkin, checkout })}`),

    // ── 예약 ──
    /**
     * 예약 생성. 온다가 "같은 판매처 예약번호가 이미 있다" 400 을 주면 **실패로 처리하지 말고**
     * 판매처 예약번호로 조회해서 있으면 성공으로 본다(온다 문서의 지정 절차).
     */
    async createBooking(propertyId: string, body: OndaCreateBookingBody): Promise<OndaBooking> {
      try {
        return await call<OndaBooking>('POST', `/properties/${enc(propertyId)}/bookings`, body)
      } catch (err) {
        if (!isDuplicateBookingError(err)) throw err
        const existing = await call<OndaBooking>('GET',
          `/properties/${enc(propertyId)}/bookings/${enc(body.channel_booking_number)}${qs({ type: 'channel_booking_number' })}`)
        if (existing && existing.booking_number) return existing
        throw err
      }
    },

    getBooking: (propertyId: string, bookingNumber: string, type: 'booking_number' | 'channel_booking_number' = 'booking_number') =>
      call<OndaBooking>('GET', `/properties/${enc(propertyId)}/bookings/${enc(bookingNumber)}${qs({ type })}`),

    cancelBooking: (propertyId: string, bookingNumber: string, body: OndaCancelBody) =>
      call<OndaCancelResult>('PUT', `/properties/${enc(propertyId)}/bookings/${enc(bookingNumber)}/cancel`, body),
  }
}

export type OndaChannelClient = ReturnType<typeof createOndaChannelClient>
