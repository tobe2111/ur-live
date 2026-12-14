/**
 * 🔌 어드민 — 외부 공급처 연결 (2026-12-14, 1단계: 상품 정보·최저가 받아 두기).
 *
 *   GET  /admin/external-supply                              — 공급처 목록 + 가짜/실제 여부 + 받아 둔 수
 *   POST /admin/external-supply/:supplier/sync?offset&limit&days — 받아 오기(한 번에 최대 15곳, nextOffset 으로 이어서)
 *   GET  /admin/external-supply/:supplier/listings?limit&offset  — 받아 둔 상품 + 오늘 이후 최저가
 *   GET  /admin/external-supply/:supplier/listings/:externalId   — 상품 상세 + 날짜별 최저가
 *
 * 인증: adminApp.use('*', requireAdmin()).
 * 소비자 노출·결제·예약 없음 — 사이드 테이블에만 쓴다(`worker/utils/external-supply/store.ts`).
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { safeError } from '../../../worker/utils/safe-error'
import { EXTERNAL_SUPPLIER_IDS, getExternalSupplier } from '../../../worker/utils/external-supply/registry'
import {
  ensureExternalSupplyTables, getExternalListing, kstDate, listExternalListings, syncExternalSupplier,
} from '../../../worker/utils/external-supply/store'

export const adminExternalSupplyRoutes = new Hono<{ Bindings: Env }>()

const intQ = (v: string | undefined, lo: number, hi: number, dflt: number) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt
}

adminExternalSupplyRoutes.get('/external-supply', async (c) => {
  try {
    await ensureExternalSupplyTables(c.env.DB)
    const counts = await c.env.DB.prepare(
      `SELECT supplier, source_mode, COUNT(*) AS n FROM external_supply_listings GROUP BY supplier, source_mode`,
    ).all<{ supplier: string; source_mode: string; n: number }>()
    const suppliers = EXTERNAL_SUPPLIER_IDS.map((id) => {
      const s = getExternalSupplier(c.env, id)!
      const mine = (counts.results ?? []).filter((r) => r.supplier === id)
      return {
        ...s.profile,
        mode: s.mode,
        listings: Object.fromEntries(mine.map((r) => [r.source_mode, r.n])),
      }
    })
    return c.json({ success: true, data: { suppliers } })
  } catch (err) {
    return safeError(c, err, '공급처 목록을 불러오지 못했습니다', '[external-supply]')
  }
})

adminExternalSupplyRoutes.post('/external-supply/:supplier/sync', async (c) => {
  try {
    const s = getExternalSupplier(c.env, c.req.param('supplier'))
    if (!s) return c.json({ success: false, error: '없는 공급처입니다' }, 404)
    const result = await syncExternalSupplier(c.env.DB, s, {
      offset: intQ(c.req.query('offset'), 0, 1_000_000, 0),
      limit: intQ(c.req.query('limit'), 1, 15, 10),
      days: intQ(c.req.query('days'), 1, 92, 60),
    })
    return c.json({ success: true, data: result })
  } catch (err) {
    return safeError(c, err, '공급처에서 받아 오지 못했습니다', '[external-supply]')
  }
})

adminExternalSupplyRoutes.get('/external-supply/:supplier/listings', async (c) => {
  try {
    const supplier = c.req.param('supplier')
    if (!EXTERNAL_SUPPLIER_IDS.includes(supplier)) return c.json({ success: false, error: '없는 공급처입니다' }, 404)
    const limit = intQ(c.req.query('limit'), 1, 100, 50)
    const offset = intQ(c.req.query('offset'), 0, 1_000_000, 0)
    const data = await listExternalListings(c.env.DB, supplier, limit, offset, kstDate(Date.now()))
    return c.json({ success: true, data: { ...data, limit, offset } })
  } catch (err) {
    return safeError(c, err, '받아 둔 상품을 불러오지 못했습니다', '[external-supply]')
  }
})

adminExternalSupplyRoutes.get('/external-supply/:supplier/listings/:externalId', async (c) => {
  try {
    const supplier = c.req.param('supplier')
    if (!EXTERNAL_SUPPLIER_IDS.includes(supplier)) return c.json({ success: false, error: '없는 공급처입니다' }, 404)
    const row = await getExternalListing(c.env.DB, supplier, c.req.param('externalId'), kstDate(Date.now()))
    if (!row) return c.json({ success: false, error: '받아 둔 상품이 아닙니다' }, 404)
    return c.json({ success: true, data: row })
  } catch (err) {
    return safeError(c, err, '상품을 불러오지 못했습니다', '[external-supply]')
  }
})
