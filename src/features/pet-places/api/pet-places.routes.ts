/**
 * 🐶 공개 API: 부산 애견 동반 장소 + 부산에서 살 수 있는 애견 동반 이용권 (2026-12-23 대표 "응 만들어줘").
 *   GET /api/public/pet-places?area=busan&gu=영도구
 *   무인증 + 캐시(브라우저 60초 / CDN 15분). 응답 뒤에 장소 목록을 조금씩 채운다(`pet-places-sync.ts`).
 *   조건을 아직 못 받은 장소는 싣지 않는다: "들어갈 수 있다" 고만 말하면 가서 못 들어간다.
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { publicCache } from '../../../worker/middleware/edge-cache'
import { approvedSellerProductSql, consumerVisibleProductSql } from '../../../shared/db/consumer-visible-product'
import type { PetDeal, PetPlace } from '../../../shared/pet-places-page'
import { ensurePetTables, PET_STATE_KEY, runPetPlacesSync } from './pet-places-sync'

const app = new Hono<{ Bindings: Env }>()
const LIVE = `area = 'busan' AND active = 1 AND checked_at IS NOT NULL`

app.get('/', publicCache(300), async (c) => {
  const DB = c.env.DB
  await ensurePetTables(DB)
  const gu = (c.req.query('gu') || '').trim().slice(0, 10)
  const [gus, places, deals, state] = await Promise.all([
    DB.prepare(`SELECT gu AS k, COUNT(*) AS n FROM pet_places WHERE ${LIVE} AND gu IS NOT NULL GROUP BY gu ORDER BY n DESC, gu`).all<{ k: string; n: number }>(),
    DB.prepare(`SELECT content_id AS id, name, kind, gu, addr, lat, lng, scope, animals, need, etc, img FROM pet_places
       WHERE ${LIVE}${gu ? ' AND gu = ?' : ''} ORDER BY scope IS NULL, animals IS NULL, name LIMIT ?`).bind(...(gu ? [gu] : []), gu ? 200 : 60).all<PetPlace>(),
    // 우리가 파는 것: 매장이 직접 올린(판매자 있는) 부산 상품 가운데 이름에 애견 동반이 드러난 것.
    DB.prepare(`SELECT p.id, p.name, p.category, p.price, p.original_price, p.image_url, p.restaurant_name, p.restaurant_address FROM products p
       WHERE p.is_active = 1 AND p.group_buy_status = 'active' AND p.seller_id IS NOT NULL AND COALESCE(p.deal_only, 0) = 0
         AND p.restaurant_address LIKE '부산%' AND (p.name LIKE '%애견%' OR p.name LIKE '%반려%' OR p.name LIKE '%강아지%')
         AND ${consumerVisibleProductSql('p')} AND ${approvedSellerProductSql('p')} ORDER BY p.created_at DESC LIMIT 6`).all<PetDeal>(),
    DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(PET_STATE_KEY).first<{ value: string }>(),
  ])
  let sync = 'NEW'
  try { if (state?.value) sync = String((JSON.parse(state.value) as { state?: string }).state || 'NEW') } catch { /* 다음 회차가 다시 쓴다 */ }
  try { c.executionCtx.waitUntil(runPetPlacesSync(c.env as never).catch((e) => { console.error('[pet-places] sync', e) })) } catch { /* 실행 맥락 없음(시험) */ }
  const list = gus.results || []
  c.header('Cache-Control', 'public, max-age=60')
  c.header('CDN-Cache-Control', 'public, max-age=900')
  return c.json({ success: true, area: 'busan', gu: gu || null, total: list.reduce((a, r) => a + Number(r.n), 0), gus: list, places: places.results || [], deals: deals.results || [], state: sync })
})

export const petPlacesRoutes = app
