/**
 * 🔌 유어딜 공개 API — 이용권 조회 (2026-12-14 대표 *"API 문서 페이지를 만들어서 연동할 수 있게"* → *"1단계부터"*)
 *
 * 1단계는 **읽기 전용**이다. 결제·정산·사용 처리는 이 모듈에 없다(머니 경로는 3단계, 따로 결정).
 * REST(`/api/open/v1/*`)와 MCP(`/mcp`)가 **이 파일 하나**를 부른다 — 두 입구가 다른 상품을 보여 주면 안 된다.
 *
 * ## 무엇을 내보내나 (전부 AND)
 * - 판매 중인 **이용권**만: `is_active=1` · `group_buy_status='active'` · 이용권 카테고리 · 교환권(`deal_only`) 아님
 * - 도매 상품 아님(`consumerVisibleProductSql`) · 승인·노출 시작된 매장(`approvedSellerProductSql`) · 정지 매장 아님
 * - **데모 상품 아님** — 사이트 안에선 뒤 채움으로 보이지만, 외부 AI 가 가짜 매장을 추천하면 안 된다
 * - **외부 검색 숨김 상품 아님**(`search_noindex`) — 사장님이 "외부 노출 끔" 을 고른 상품은 API 에도 안 나간다
 * - 유어딜 본진 상품만(`COALESCE(mall_id,1)=1`) — 공구 서비스(운영자 몰) 상품은 다른 서비스다
 *
 * ## 좁게 연다 (대표 결정 그대로 — 2026-08-22 *"크롤링도 마찬가지"* · 결재 `archive/2026-10-19-ai-agent-channel.md`)
 * 가격표 통째 수확을 막아 둔 결정을 뒤집지 않는다: **검색어·지역·위치 중 하나가 있어야** 목록을 주고
 * (`needsNarrowing`), 한 번에 최대 `OPEN_MAX_LIMIT` 건 · `OPEN_MAX_PAGE` 쪽까지다. 상세는 id 하나씩.
 * 같은 결재로 열린 `/api/agent/search`(최대 10건, 검색어 필수)와 같은 수준이다.
 *
 * ## 무엇을 안 내보내나
 * 매장 id·셀러 정보·수수료·원가·재고·내부 메모. 응답 필드는 아래 `toOpenDeal` 이 **허용 목록으로** 만든다
 * (SELECT 를 넓혀도 응답이 넓어지지 않는다). 가드 `open-api-2026-12-14.test.ts`.
 */
import { publicCategorySql } from '../../shared/life-closed'
import { VOUCHER_CATEGORY_LABEL } from '@/shared/constants/voucher-categories'
import { consumerVisibleProductSql, approvedSellerProductSql, activeSellerProductSql } from '@/shared/db/consumer-visible-product'
import { demoSlugSql } from '@/shared/constants/demo-products'
import { searchHiddenExcludeSql } from '@/shared/search-visibility'
import { priceDisplay } from '@/shared/price-display'

export const OPEN_API_BASE = 'https://urdeal.kr'
export const OPEN_MAX_LIMIT = 10
export const OPEN_MAX_PAGE = 5
/** 어드민 설정 `open_api_disabled = true` 면 공개 API·MCP 를 즉시 닫는다(남용 대응 — 기본은 열림). */
export const OPEN_API_KILL_SWITCH = 'open_api_disabled'
export const NARROWING_REQUIRED_MESSAGE = '검색어(q), 지역(area), 위치(lat·lng) 중 하나는 꼭 주세요. 전체 목록은 제공하지 않습니다.'

/** 공개 카테고리 키 ↔ DB 카테고리. 키는 짧은 영문(외부 개발자용), 라벨은 명칭 SSOT 의 short. */
export const OPEN_CATEGORIES = [
  { key: 'meal', db: ['meal_voucher'], label: '식사' },
  { key: 'beauty', db: ['beauty_voucher', 'health_voucher'], label: '미용' },
  { key: 'stay', db: ['stay_voucher'], label: '숙소' },
  { key: 'home', db: ['home_voucher'], label: '생활' },
  { key: 'etc', db: ['etc_voucher', 'pet_voucher', 'activity_voucher'], label: '기타' },
] as const

export type OpenCategoryKey = typeof OPEN_CATEGORIES[number]['key']
export const OPEN_SORTS = ['popular', 'newest', 'discount', 'price', 'rating', 'distance'] as const
export type OpenSort = typeof OPEN_SORTS[number]

const ALL_DB_CATS: string[] = OPEN_CATEGORIES.flatMap((c) => [...c.db])

function categoryKeyOf(dbCat: string | null | undefined): OpenCategoryKey {
  const hit = OPEN_CATEGORIES.find((c) => (c.db as readonly string[]).includes(String(dbCat || '')))
  return hit ? hit.key : 'etc'
}

/** 외부에 내보내도 되는 이용권인가 — SQL 조각(별칭 `p`). REST·MCP·목록·상세가 전부 이것을 쓴다. */
export function openDealWhereSql(): string {
  return [
    'p.is_active = 1',
    "p.group_buy_status = 'active'",
    `p.category IN (${ALL_DB_CATS.map((c) => `'${c}'`).join(',')})`,
    publicCategorySql('p.category'),
    'COALESCE(p.deal_only, 0) = 0',
    consumerVisibleProductSql('p'),
    approvedSellerProductSql('p'),
    activeSellerProductSql('p'),
    `NOT (${demoSlugSql('p')})`,
    searchHiddenExcludeSql('p.id'),
    'COALESCE(p.mall_id, 1) = 1',
  ].join('\n  AND ')
}

const SELECT_COLS = `p.id, p.name, p.price, p.original_price, p.discount_rate, p.image_url, p.images, p.category,
  p.restaurant_name, p.restaurant_address, p.restaurant_phone, p.restaurant_lat, p.restaurant_lng,
  p.group_buy_deadline, p.avg_rating, p.review_count, p.sold_count, p.group_buy_current, p.seller_id`

const DETAIL_COLS = `${SELECT_COLS}, p.description, p.voucher_terms, p.voucher_expiry, p.booking_required`

export interface SearchParams {
  q?: string
  category?: OpenCategoryKey
  area?: string
  near?: { lat: number; lng: number }
  sort?: OpenSort
  limit?: number
  page?: number
}

export interface OpenDeal {
  id: number
  name: string
  category: OpenCategoryKey
  category_label: string
  price: number
  original_price: number | null
  discount_percent: number
  image_url: string | null
  store: { name: string | null; address: string | null; phone: string | null; lat: number | null; lng: number | null }
  rating: number | null
  review_count: number
  sold_count: number
  sale_ends_at: string | null
  url: string
  distance_km?: number
}

export interface OpenDealDetail extends OpenDeal {
  description: string
  terms: string
  valid_until: string | null
  booking_required: boolean
  images: string[]
}

type Row = Record<string, unknown>

const num = (v: unknown): number | null => {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) ? null : n
}

/** D1 의 시각은 `Z` 없는 UTC 문자열이다 — ISO(UTC, `Z`)로 바꿔 내보낸다. 모양이 이상하면 null. */
export function toIsoUtc(v: unknown): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  const withZone = s.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(s) ? s : `${s.replace(' ', 'T')}Z`
  const d = new Date(withZone)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** HTML 태그·여러 줄 공백을 걷어 내고 길이를 자른다(외부 응답은 글자만). */
export function plainText(v: unknown, max = 1500): string {
  const s = String(v ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return s.length > max ? `${s.slice(0, max)}…` : s
}

/** 할인율 — 화면과 같은 계산(`priceDisplay` SSOT). 0~99 로 자른다. */
export function discountPercent(price: number, original: number | null, stored: number | null): number {
  const d = priceDisplay({ price, original_price: original, discount_rate: stored }).discount
  return Math.max(0, Math.min(99, Math.round(d)))
}

/** 두 좌표 사이 거리(km, 소수 1자리). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10
}

/** DB 행 → 공개 응답. **허용 목록** — 여기 없는 필드는 절대 안 나간다. */
export function toOpenDeal(r: Row, near?: { lat: number; lng: number }): OpenDeal {
  const id = Number(r.id)
  const price = num(r.price) ?? 0
  const original = num(r.original_price)
  const cat = categoryKeyOf(r.category as string)
  const lat = num(r.restaurant_lat)
  const lng = num(r.restaurant_lng)
  const deal: OpenDeal = {
    id,
    name: String(r.name ?? ''),
    category: cat,
    category_label: OPEN_CATEGORIES.find((c) => c.key === cat)?.label ?? VOUCHER_CATEGORY_LABEL[String(r.category)]?.short ?? '기타',
    price,
    original_price: original && original > price ? original : null,
    discount_percent: discountPercent(price, original, num(r.discount_rate)),
    image_url: (r.image_url as string) || null,
    store: {
      name: (r.restaurant_name as string) || null,
      address: (r.restaurant_address as string) || null,
      phone: (r.restaurant_phone as string) || null,
      lat,
      lng,
    },
    rating: num(r.avg_rating) && Number(r.review_count) > 0 ? Math.round(Number(r.avg_rating) * 10) / 10 : null,
    review_count: Math.max(0, num(r.review_count) ?? 0),
    sold_count: Math.max(0, num(r.sold_count) ?? num(r.group_buy_current) ?? 0),
    sale_ends_at: toIsoUtc(r.group_buy_deadline),
    url: `${OPEN_API_BASE}/pass/${id}`,
  }
  if (near && lat != null && lng != null) deal.distance_km = distanceKm(near, { lat, lng })
  return deal
}

function parseImages(v: unknown, fallback: string | null): string[] {
  let arr: unknown = v
  if (typeof v === 'string') {
    try { arr = JSON.parse(v) } catch { arr = [] }
  }
  const list = Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string' && /^https?:\/\//.test(x)) : []
  if (fallback && !list.includes(fallback)) list.unshift(fallback)
  return list.slice(0, 10)
}

export function toOpenDealDetail(r: Row): OpenDealDetail {
  const base = toOpenDeal(r)
  return {
    ...base,
    description: plainText(r.description),
    terms: plainText(r.voucher_terms),
    valid_until: toIsoUtc(r.voucher_expiry),
    booking_required: Number(r.booking_required) === 1,
    images: parseImages(r.images, base.image_url),
  }
}

const ORDER: Record<Exclude<OpenSort, 'distance'>, string> = {
  popular: 'COALESCE(p.sold_count, p.group_buy_current, 0) DESC, p.id DESC',
  newest: 'p.created_at DESC, p.id DESC',
  discount: 'CASE WHEN p.original_price > p.price AND p.original_price > 0 THEN (p.original_price - p.price) * 1.0 / p.original_price ELSE 0 END DESC, p.id DESC',
  price: 'p.price ASC, p.id DESC',
  rating: 'p.avg_rating DESC, p.review_count DESC, p.id DESC',
}

/** 입력 검증 — 숫자 범위·길이·허용 값. 틀린 값은 버리고 기본값으로(외부 입력이라 400 대신 관대하게). */
export function normalizeSearch(raw: Record<string, unknown>): SearchParams {
  const str = (v: unknown, max: number) => String(v ?? '').replace(/[%_\\]/g, '').trim().slice(0, max)
  const q = str(raw.q ?? raw.query, 40)
  const area = str(raw.area, 30)
  const catRaw = String(raw.category ?? '').trim()
  const category = OPEN_CATEGORIES.some((c) => c.key === catRaw) ? (catRaw as OpenCategoryKey) : undefined
  let near: SearchParams['near']
  const lat = Number(raw.lat)
  const lng = Number(raw.lng)
  if (raw.lat != null && raw.lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    near = { lat, lng }
  }
  const sortRaw = String(raw.sort ?? '').trim()
  let sort: OpenSort = (OPEN_SORTS as readonly string[]).includes(sortRaw) ? (sortRaw as OpenSort) : (near ? 'distance' : 'popular')
  if (sort === 'distance' && !near) sort = 'popular'
  const limitN = Math.floor(Number(raw.limit))
  const pageN = Math.floor(Number(raw.page))
  return {
    q: q || undefined,
    area: area || undefined,
    category,
    near,
    sort,
    limit: Number.isFinite(limitN) ? Math.min(OPEN_MAX_LIMIT, Math.max(1, limitN)) : OPEN_MAX_LIMIT,
    page: Number.isFinite(pageN) ? Math.min(OPEN_MAX_PAGE, Math.max(1, pageN)) : 1,
  }
}

/** 검색어·지역·위치가 하나도 없으면 true — 그 요청엔 목록을 주지 않는다(벌크 수확 차단). */
export function needsNarrowing(p: SearchParams): boolean {
  return !p.q && !(p.area && p.area.length >= 2) && !p.near
}

export interface SearchResult {
  deals: OpenDeal[]
  page: number
  limit: number
  has_more: boolean
}

export async function searchOpenDeals(DB: D1Database, p: SearchParams): Promise<SearchResult> {
  // 방어 이중화 — 호출부가 needsNarrowing 을 빼먹어도 전체 목록은 안 나간다.
  if (needsNarrowing(p)) return { deals: [], page: 1, limit: 0, has_more: false }
  const { rows, page, limit } = await queryOpenDealRows(DB, p)
  return {
    deals: rows.slice(0, limit).map((r) => toOpenDeal(r, p.near)),
    page,
    limit,
    has_more: rows.length > limit && page < OPEN_MAX_PAGE,
  }
}

/** 범위를 더 좁히는 조건(파트너 API: "내가 소개비를 받는 매장"). 공개 조건(`openDealWhereSql`)에 AND 로만 붙는다. */
export interface DealScope { where: string[]; binds: unknown[] }

/**
 * 행 조회 본체 — 공개 검색과 파트너 검색이 **같은 판매 조건**을 쓰게 한 곳에 둔다.
 * ⚠️ 이 함수는 좁히기 검사를 하지 않는다. 부르는 쪽이 `needsNarrowing` 또는 `scope` 로 범위를 반드시 줄일 것.
 */
export async function queryOpenDealRows(DB: D1Database, p: SearchParams, scope?: DealScope): Promise<{ rows: Row[]; page: number; limit: number }> {
  const limit = Math.min(OPEN_MAX_LIMIT, p.limit ?? OPEN_MAX_LIMIT)
  const page = Math.min(OPEN_MAX_PAGE, p.page ?? 1)
  const where: string[] = [openDealWhereSql(), ...(scope?.where ?? [])]
  const binds: unknown[] = [...(scope?.binds ?? [])]
  if (p.category) {
    const cats = OPEN_CATEGORIES.find((c) => c.key === p.category)!.db
    where.push(`p.category IN (${cats.map(() => '?').join(',')})`) // d1-bind-ok: 공개 카테고리 하나가 가리키는 DB 카테고리(옛 이름 포함) 최대 3개
    binds.push(...cats)
  }
  if (p.q) {
    where.push('(p.name LIKE ? OR p.restaurant_name LIKE ?)')
    binds.push(`%${p.q}%`, `%${p.q}%`)
  }
  if (p.area) {
    where.push('p.restaurant_address LIKE ?')
    binds.push(`%${p.area}%`)
  }
  let order: string
  if (p.sort === 'distance' && p.near) {
    // 위도 1도 ≈ 경도 1/cos(lat)도 — 정렬용 근사(정확한 km 는 응답에서 따로 계산).
    const k = Math.cos((p.near.lat * Math.PI) / 180) ** 2
    where.push('p.restaurant_lat IS NOT NULL AND p.restaurant_lng IS NOT NULL')
    order = `((p.restaurant_lat - ?) * (p.restaurant_lat - ?) + (p.restaurant_lng - ?) * (p.restaurant_lng - ?) * ${k.toFixed(6)}) ASC, p.id DESC`
    binds.push(p.near.lat, p.near.lat, p.near.lng, p.near.lng)
  } else {
    order = ORDER[(p.sort ?? 'popular') as Exclude<OpenSort, 'distance'>] ?? ORDER.popular
  }
  const sql = `SELECT ${SELECT_COLS} FROM products p WHERE ${where.join('\n  AND ')} ORDER BY ${order} LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`
  const res = await DB.prepare(sql).bind(...binds).all<Row>()
  return { rows: res.results ?? [], page, limit }
}

export async function getOpenDeal(DB: D1Database, id: number): Promise<OpenDealDetail | null> {
  if (!Number.isInteger(id) || id <= 0) return null
  const row = await DB.prepare(`SELECT ${DETAIL_COLS} FROM products p WHERE p.id = ? AND ${openDealWhereSql()} LIMIT 1`)
    .bind(id)
    .first<Row>()
  return row ? toOpenDealDetail(row) : null
}

export function listOpenCategories(): Array<{ key: OpenCategoryKey; label: string }> {
  return OPEN_CATEGORIES.map((c) => ({ key: c.key, label: c.label }))
}
