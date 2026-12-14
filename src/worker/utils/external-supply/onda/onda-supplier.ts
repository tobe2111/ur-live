/**
 * 🏨 온다(ONDA) 공급처 어댑터 — 외부 공급처 연결의 첫 번째 (2026-12-14).
 *
 * `ONDA_API_KEY` 와 `ONDA_API_BASE_URL` 이 **둘 다** 있으면 실제 온다를 부르고, 아니면 가짜 데이터로 돈다.
 * 둘 다 같은 응답 모양을 같은 변환기(`onda-map.ts`)에 넣는다 — 키를 넣는 날 바뀌는 것은 '어디서 받느냐' 뿐.
 *
 * 🔐 키는 로그·에러·응답 어디에도 싣지 않는다. 실패 메시지는 HTTP 상태와 경로만.
 */
import type { ExternalSupplier, SupplierProfile, SupplyMode } from '../types'
import { mapOndaLowestPrices, mapOndaProperty, mapOndaSummary } from './onda-map'
import { mockOndaLowestPrices, mockOndaPropertyDetail, mockOndaPropertyList } from './onda-mock'
import type { OndaLowestPrice, OndaProperty, OndaPropertySummary } from './onda-types'

export const ONDA_PROFILE: SupplierProfile = {
  id: 'onda',
  label: '온다(ONDA) 숙박',
  category: 'stay_voucher',
  // 온다 숙소 직원은 유어딜 QR 을 스캔하지 않는다 — 예약은 온다 시스템으로 받는다.
  // 그래서 '사장님 스캔' 이 아니라 이용일이 지나면 자동 사용 처리가 기본(예약 단계에서 확정).
  usage: 'auto_after_date',
  stock: 'supplier',
  refundPolicy: 'supplier',
  stage: 'content',
}

export interface OndaEnv {
  ONDA_API_KEY?: string
  ONDA_API_BASE_URL?: string
}

/** 실제 호출 조건. 주소는 https 만 받는다(키를 평문으로 흘리지 않게). */
export function ondaMode(env: OndaEnv): SupplyMode {
  const key = (env.ONDA_API_KEY ?? '').trim()
  const base = (env.ONDA_API_BASE_URL ?? '').trim()
  return key && /^https:\/\//.test(base) ? 'live' : 'mock'
}

type Fetcher = typeof fetch

async function ondaGet<T>(env: OndaEnv, path: string, fetcher: Fetcher): Promise<T | null> {
  const base = (env.ONDA_API_BASE_URL ?? '').trim().replace(/\/+$/, '')
  const res = await fetcher(`${base}/gds/diglett${path}`, {
    headers: {
      Accept: 'application/json',
      locale: 'ko-KR',
      Authorization: (env.ONDA_API_KEY ?? '').trim(),
    },
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`ONDA ${res.status} ${path.split('?')[0]}`)
  return (await res.json()) as T
}

/** `fetcher` 는 시험에서 바꿔 끼우려고 받는다. */
export function createOndaSupplier(env: OndaEnv, fetcher: Fetcher = fetch): ExternalSupplier {
  const mode = ondaMode(env)
  return {
    profile: ONDA_PROFILE,
    mode,

    async listListings() {
      const raw = mode === 'live'
        ? await ondaGet<{ properties?: OndaPropertySummary[] }>(env, '/properties?status=enabled', fetcher)
        : mockOndaPropertyList()
      return (raw?.properties ?? [])
        .map(mapOndaSummary)
        .filter((x): x is NonNullable<typeof x> => !!x && x.status === 'enabled')
    },

    async getListing(externalId) {
      const id = encodeURIComponent(externalId)
      const raw = mode === 'live'
        ? await ondaGet<{ property?: OndaProperty }>(env, `/properties/${id}`, fetcher)
        : mockOndaPropertyDetail(externalId)
      return raw?.property ? mapOndaProperty(raw.property) : null
    },

    async lowestPrices(externalId, from, to) {
      const id = encodeURIComponent(externalId)
      const q = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      const raw = mode === 'live'
        ? await ondaGet<{ lowest_prices?: OndaLowestPrice[] }>(env, `/properties/${id}/lowest_price?${q}`, fetcher)
        : mockOndaLowestPrices(externalId, from, to)
      return mapOndaLowestPrices(raw?.lowest_prices)
    },
  }
}
