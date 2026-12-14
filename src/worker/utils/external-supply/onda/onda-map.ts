/**
 * 온다 응답 → 유어딜 공통 모양(`ExternalListing`). 순수 함수라 시험으로 고정한다.
 */
import type { ExternalListing, ExternalListingSummary, LowestPrice } from '../types'
import type { OndaLowestPrice, OndaProperty, OndaPropertySummary } from './onda-types'

const str = (v: unknown): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t ? t : null
}
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function mapOndaSummary(p: OndaPropertySummary): ExternalListingSummary | null {
  const externalId = str(p.id)
  const name = str(p.name)
  if (!externalId || !name) return null
  return { externalId, name, status: str(p.status) ?? 'enabled', updatedAt: str(p.updated_at) }
}

/** 이미지 하나에서 쓸 주소: 1000px → 500px → 원본 순(원본은 너무 크다). */
function pickImage(img: NonNullable<OndaProperty['images']>[number]): string | null {
  return str(img['1000px']) ?? str(img['500px']) ?? str(img.original)
}

/** `{ "10d": 100, "0d": 0 }` → `{ "10": 100, "0": 0 }`. 숫자가 아닌 키·값은 버린다. */
export function mapOndaRefundTable(raw: OndaProperty['property_refunds']): Record<string, number> | null {
  if (!raw || typeof raw !== 'object') return null
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw)) {
    const m = /^(\d+)d$/.exec(k)
    if (!m || typeof v !== 'number' || !Number.isFinite(v)) continue
    out[m[1]] = Math.max(0, Math.min(100, v))
  }
  return Object.keys(out).length ? out : null
}

export function mapOndaProperty(p: OndaProperty): ExternalListing | null {
  const externalId = str(p.id)
  const name = str(p.name)
  if (!externalId || !name) return null
  const a = p.address ?? {}
  const images = [...(p.images ?? [])]
    .sort((x, y) => (num(x.order) ?? 999) - (num(y.order) ?? 999))
    .map(pickImage)
    .filter((u): u is string => !!u && /^https:\/\//.test(u))
  const address = [str(a.address1), str(a.address2)].filter(Boolean).join(' ') || null
  return {
    externalId,
    name,
    status: str(p.status) ?? 'enabled',
    kind: str(p.classifications?.[0]),
    region: str(a.region),
    city: str(a.city),
    address,
    latitude: num(a.location?.latitude),
    longitude: num(a.location?.longitude),
    checkin: str(p.checkin),
    checkout: str(p.checkout),
    imageUrl: images[0] ?? null,
    imageUrls: images,
    description: str(p.descriptions?.property),
    refundText: str(p.descriptions?.refund),
    refundTable: mapOndaRefundTable(p.property_refunds),
    updatedAt: str(p.updated_at),
  }
}

/** 0 이하·날짜 형식이 아닌 줄은 버린다(온다 문서: lowest_price 기본값 0 = 요금 없음). */
export function mapOndaLowestPrices(rows: OndaLowestPrice[] | undefined): LowestPrice[] {
  const out: LowestPrice[] = []
  for (const r of rows ?? []) {
    const date = str(r.date)
    const price = num(r.lowest_price)
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    if (price == null || price <= 0) continue
    out.push({ date, price: Math.round(price) })
  }
  return out
}
