/**
 * 🎉 소비자 공개 API — 우리 동네 새 가게(신규 개업) (2026-07-27 대표 "모두 진행" 승인).
 *   store_prospects 의 개업 감지분(공공 인허가 데이터)을 소비자에게 노출 — 동네 새 가게 발견 가치 +
 *   영업 시 "이미 유어딜에 노출 중" 세일즈 포인트.
 *
 *   ⚠️ 공개 필드 최소화: 상호·업종·지역·도로명주소·인허가일만 — **전화/이메일/좌표는 미노출**
 *   (그건 내부 아웃리치용. 공개 API 로 연락처를 재배포하지 않는다).
 *   무인증 + 캐시(브라우저 60s / CDN 15분 — 기존 공개 리스트 패턴) — D1 부하 0에 수렴.
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { intParam } from '@/shared/pagination'
import { normalizeSido } from '@/shared/constants/region-slugs'
import { ensureProspectSchema } from './store-prospects'
import { publicCache } from '../../../worker/middleware/edge-cache'
import { adsLeadsDb } from '../../../shared/ads/leads-db'

const app = new Hono<{ Bindings: Env }>()

/**
 * 🍽️ 2026-12-22 (대표 승인 "응" · 개선 6건) — 식당·카페·미용만 싣는다. 종전엔 업종을 안 걸러, 양이 많은 학원·교습소가
 *   날짜순 목록을 통째로 차지했다(라이브 실측: 앞 120건이 전부 학원). 화면 소개 글은 "식당·카페·뷰티숍" 이라고 말한다.
 *   편의점은 '휴게음식점' 인허가라 같이 오므로 뺀다. 업종 이름은 `LICENSE_UPJONG` 의 값과 글자가 같아야 한다.
 */
export const OPENING_CATEGORIES = ['일반음식점', '휴게음식점', '미용업'] as const
export const KIND_SQL = `category IN (${OPENING_CATEGORIES.map(c => `'${c}'`).join(', ')}) AND COALESCE(uptae, '') != '편의점'`
const ADDR_SQL = `COALESCE(NULLIF(addr_road, ''), addr_lot, '')`
/** 주소 첫 낱말(시·도 정식 이름). */
export const SIDO_SQL = `substr(${ADDR_SQL}, 1, instr(${ADDR_SQL} || ' ', ' ') - 1)`

/** 광주와 전남은 2026 년에 한 특별시로 합쳐져 주소 첫 낱말이 같다. 옛 주소도 한 버튼으로 모은다. */
const openingSido = (token: string): string | null => {
  const s = normalizeSido(token)
  return s === '광주' || s === '전남' ? '전남·광주' : s
}

/** 시·도별 건수. 모르는 첫 낱말(주소 없음·군구만)은 버튼으로 안 만든다. 많은 순. */
export function groupOpeningRegions(rows: Array<{ k: string; n: number }>): { regions: Array<{ k: string; n: number }>; tokens: Record<string, string[]> } {
  const n: Record<string, number> = {}, tokens: Record<string, string[]> = {}
  for (const r of rows) {
    const key = openingSido(r.k)
    if (!key) continue
    n[key] = (n[key] || 0) + Number(r.n || 0)
    ;(tokens[key] ||= []).push(r.k)
  }
  return { regions: Object.entries(n).map(([k, v]) => ({ k, n: v })).sort((a, b) => b.n - a.n), tokens }
}

// GET /api/public/new-openings?region=&days=30&limit=60   (region = 응답 regions[].k)
app.get('/', publicCache(300), async (c) => {
  const DB = adsLeadsDb(c.env)
  await ensureProspectSchema(DB)
  const days = Math.min(60, Math.max(3, intParam(c.req.query('days'), 30)))
  const limit = Math.min(120, Math.max(6, intParam(c.req.query('limit'), 60)))
  const region = (c.req.query('region') || '').trim().slice(0, 20)
  const d = new Date(Date.now() - days * 86400_000)
  const cutoff = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
  const base = `active = 1 AND is_new_open = 1 AND apv_perm_ymd >= ? AND ${KIND_SQL}`
  const { regions, tokens } = groupOpeningRegions((await DB.prepare(
    `SELECT ${SIDO_SQL} AS k, COUNT(*) AS n FROM store_prospects WHERE ${base} GROUP BY k ORDER BY n DESC LIMIT 60`)
    .bind(cutoff).all<{ k: string; n: number }>().catch(() => null))?.results || [])
  const names = region ? tokens[region] || [] : []
  const inSido = names.map(() => '?').join(', ') // d1-bind-ok: 한 시·도의 표기 몇 가지뿐(위 LIMIT 60 이 상한)
  const rows = region && !names.length ? [] : (await DB.prepare(
    `SELECT biz_name, category, uptae, region, addr_road, apv_perm_ymd FROM store_prospects
     WHERE ${base}${names.length ? ` AND ${SIDO_SQL} IN (${inSido})` : ''} ORDER BY apv_perm_ymd DESC, id DESC LIMIT ?`)
    .bind(cutoff, ...names, limit).all<Record<string, unknown>>().catch(() => null))?.results || []
  // 공개 리스트 캐시 패턴(브라우저 짧게 / CDN 길게) — 익명 트래픽이 D1 에 닿지 않게.
  c.header('Cache-Control', 'public, max-age=60')
  c.header('CDN-Cache-Control', 'public, max-age=900')
  return c.json({ success: true, days, region: region || null, openings: rows, regions })
})

export const newOpeningsPublicRoutes = app
