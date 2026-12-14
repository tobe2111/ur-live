/**
 * 🗄️ 외부 공급처 사이드 테이블 + 동기화 (2026-12-14).
 *
 * 공급처 상품은 **products 에 넣지 않는다** — 1단계는 받아 두기만 하고 소비자 노출은 다음 단계의 결정이다.
 * 그래서 별도 테이블 두 개(`external_supply_listings` · `external_supply_prices`)에만 쓴다.
 * 시험이 이 파일과 어댑터가 products·orders·vouchers 를 건드리지 않음을 고정한다.
 *
 * 가짜(mock) 행은 `source_mode='mock'` 으로 표시한다. 실제 키로 처음 동기화하면(offset 0) 그 공급처의
 * 가짜 행을 먼저 지운다 — 가짜 숙소가 진짜 사이에 남지 않게.
 */
import type { ExternalSupplier } from './types'

const ready = new WeakSet<object>()

export async function ensureExternalSupplyTables(DB: D1Database): Promise<void> {
  if (ready.has(DB as unknown as object)) return
  await DB.batch([
    DB.prepare(`CREATE TABLE IF NOT EXISTS external_supply_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier TEXT NOT NULL,
      external_id TEXT NOT NULL,
      name TEXT NOT NULL,
      status TEXT,
      kind TEXT,
      region TEXT,
      city TEXT,
      address TEXT,
      latitude REAL,
      longitude REAL,
      checkin TEXT,
      checkout TEXT,
      image_url TEXT,
      detail_json TEXT,
      source_mode TEXT NOT NULL,
      source_updated_at TEXT,
      synced_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(supplier, external_id)
    )`),
    DB.prepare(`CREATE TABLE IF NOT EXISTS external_supply_prices (
      supplier TEXT NOT NULL,
      external_id TEXT NOT NULL,
      date TEXT NOT NULL,
      lowest_price INTEGER NOT NULL,
      source_mode TEXT NOT NULL,
      synced_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (supplier, external_id, date)
    )`),
  ])
  ready.add(DB as unknown as object)
}

/** 한국 날짜 YYYY-MM-DD(+days). 워커는 UTC 라 그대로 쓰면 0~9시에 어제가 된다. */
export function kstDate(now: number, plusDays = 0): string {
  return new Date(now + 9 * 3600000 + plusDays * 86400000).toISOString().slice(0, 10)
}

export interface SyncOptions {
  offset?: number
  /** 한 번에 처리할 숙소 수. 숙소당 바깥 호출 2번이라 무료 플랜 호출 한도(50) 안에 들게 최대 15. */
  limit?: number
  /** 오늘부터 며칠치 최저가를 받을지. 최대 92. */
  days?: number
  now?: number
}

export interface SyncResult {
  supplier: string
  mode: string
  total: number
  offset: number
  processed: number
  saved: number
  pricesSaved: number
  failed: Array<{ externalId: string; error: string }>
  /** 남은 게 있으면 다음 호출의 offset. 끝났으면 null. */
  nextOffset: number | null
  removedMockRows: number
}

const clampInt = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt
}

export async function syncExternalSupplier(DB: D1Database, s: ExternalSupplier, opts: SyncOptions = {}): Promise<SyncResult> {
  await ensureExternalSupplyTables(DB)
  const offset = clampInt(opts.offset, 0, 1_000_000, 0)
  const limit = clampInt(opts.limit, 1, 15, 10)
  const days = clampInt(opts.days, 1, 92, 60)
  const now = opts.now ?? Date.now()
  const from = kstDate(now)
  const to = kstDate(now, days - 1)
  const supplier = s.profile.id

  let removedMockRows = 0
  if (s.mode === 'live' && offset === 0) {
    const r = await DB.batch([
      DB.prepare(`DELETE FROM external_supply_listings WHERE supplier = ? AND source_mode = 'mock'`).bind(supplier),
      DB.prepare(`DELETE FROM external_supply_prices WHERE supplier = ? AND source_mode = 'mock'`).bind(supplier),
    ])
    removedMockRows = r.reduce((n, x) => n + (x.meta?.changes ?? 0), 0)
  }

  const all = await s.listListings()
  const slice = all.slice(offset, offset + limit)
  const failed: SyncResult['failed'] = []
  let saved = 0
  let pricesSaved = 0

  for (const item of slice) {
    try {
      const [listing, prices] = await Promise.all([
        s.getListing(item.externalId),
        s.lowestPrices(item.externalId, from, to),
      ])
      if (!listing) { failed.push({ externalId: item.externalId, error: 'not_found' }); continue }
      const detail = JSON.stringify({
        imageUrls: listing.imageUrls,
        description: listing.description,
        refundText: listing.refundText,
        refundTable: listing.refundTable,
      })
      const stmts = [
        DB.prepare(`INSERT INTO external_supply_listings
            (supplier, external_id, name, status, kind, region, city, address, latitude, longitude,
             checkin, checkout, image_url, detail_json, source_mode, source_updated_at, synced_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          ON CONFLICT(supplier, external_id) DO UPDATE SET
            name = excluded.name, status = excluded.status, kind = excluded.kind, region = excluded.region,
            city = excluded.city, address = excluded.address, latitude = excluded.latitude,
            longitude = excluded.longitude, checkin = excluded.checkin, checkout = excluded.checkout,
            image_url = excluded.image_url, detail_json = excluded.detail_json,
            source_mode = excluded.source_mode, source_updated_at = excluded.source_updated_at,
            synced_at = datetime('now')`).bind(
          supplier, listing.externalId, listing.name, listing.status, listing.kind, listing.region,
          listing.city, listing.address, listing.latitude, listing.longitude, listing.checkin,
          listing.checkout, listing.imageUrl, detail, s.mode, listing.updatedAt,
        ),
        // 받은 기간의 옛 가격을 먼저 지운다 — 공급처가 그날을 빼면(팔 수 없음) 우리 쪽에도 남지 않게.
        DB.prepare(`DELETE FROM external_supply_prices WHERE supplier = ? AND external_id = ? AND date BETWEEN ? AND ?`)
          .bind(supplier, listing.externalId, from, to),
        ...prices.map((p) => DB.prepare(
          `INSERT OR REPLACE INTO external_supply_prices (supplier, external_id, date, lowest_price, source_mode, synced_at)
           VALUES (?, ?, ?, ?, ?, datetime('now'))`,
        ).bind(supplier, listing.externalId, p.date, p.price, s.mode)),
      ]
      await DB.batch(stmts)
      saved++
      pricesSaved += prices.length
    } catch (err) {
      failed.push({ externalId: item.externalId, error: err instanceof Error ? err.message.slice(0, 120) : 'error' })
    }
  }

  const next = offset + slice.length
  return {
    supplier,
    mode: s.mode,
    total: all.length,
    offset,
    processed: slice.length,
    saved,
    pricesSaved,
    failed,
    nextOffset: next < all.length ? next : null,
    removedMockRows,
  }
}

export interface ListingRow {
  external_id: string
  name: string
  status: string | null
  kind: string | null
  region: string | null
  city: string | null
  address: string | null
  image_url: string | null
  source_mode: string
  synced_at: string
  min_price: number | null
  min_price_date: string | null
  price_days: number
}

/** 어드민 목록 — 숙소마다 오늘 이후 최저가 하나를 붙인다. */
export async function listExternalListings(DB: D1Database, supplier: string, limit: number, offset: number, today: string) {
  await ensureExternalSupplyTables(DB)
  const rows = await DB.prepare(`
    SELECT l.external_id, l.name, l.status, l.kind, l.region, l.city, l.address, l.image_url,
           l.source_mode, l.synced_at,
           (SELECT MIN(p.lowest_price) FROM external_supply_prices p
              WHERE p.supplier = l.supplier AND p.external_id = l.external_id AND p.date >= ?) AS min_price,
           (SELECT p.date FROM external_supply_prices p
              WHERE p.supplier = l.supplier AND p.external_id = l.external_id AND p.date >= ?
              ORDER BY p.lowest_price ASC, p.date ASC LIMIT 1) AS min_price_date,
           (SELECT COUNT(*) FROM external_supply_prices p
              WHERE p.supplier = l.supplier AND p.external_id = l.external_id AND p.date >= ?) AS price_days
      FROM external_supply_listings l
     WHERE l.supplier = ?
     ORDER BY l.name ASC, l.id ASC
     LIMIT ? OFFSET ?`).bind(today, today, today, supplier, limit, offset).all<ListingRow>()
  const total = await DB.prepare(`SELECT COUNT(*) AS n FROM external_supply_listings WHERE supplier = ?`)
    .bind(supplier).first<{ n: number }>()
  return { rows: rows.results ?? [], total: total?.n ?? 0 }
}

export async function getExternalListing(DB: D1Database, supplier: string, externalId: string, today: string) {
  await ensureExternalSupplyTables(DB)
  const row = await DB.prepare(`SELECT * FROM external_supply_listings WHERE supplier = ? AND external_id = ?`)
    .bind(supplier, externalId).first<Record<string, unknown>>()
  if (!row) return null
  const prices = await DB.prepare(`SELECT date, lowest_price FROM external_supply_prices
      WHERE supplier = ? AND external_id = ? AND date >= ? ORDER BY date ASC LIMIT 92`)
    .bind(supplier, externalId, today).all<{ date: string; lowest_price: number }>()
  let detail: unknown = null
  try { detail = row.detail_json ? JSON.parse(String(row.detail_json)) : null } catch { detail = null }
  const { detail_json: _omit, ...rest } = row
  return { ...rest, detail, prices: prices.results ?? [] }
}
