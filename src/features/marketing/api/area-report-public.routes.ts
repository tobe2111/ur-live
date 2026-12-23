/**
 * 📊 소비자 공개 API — 우리 동네 상권 리포트 (2026-07-27 대표 "다음 구현" — 이메일 아웃리치 미끼 자료).
 *   store_prospects(공공 인허가 수집분) 지역 집계: 최근 90일 새로 연 식당·카페·미용 + 최근 개업 목록.
 *   아웃리치 이메일에 "사장님 동네 리포트" 링크로 첨부 → 열어보면 유어딜 입점 CTA — lead magnet.
 *
 *   ⚠️ 공개 필드 최소화(new-openings 와 동일 원칙): 상호·업종·지역·인허가일만, 연락처/좌표 미노출.
 *   무인증 + 캐시(브라우저 60s/CDN 15분). 수치는 전부 자체 수집분 SQL 집계 — 추정치 0(허위 0).
 */
import { Hono } from 'hono'
import type { Env } from '@/worker/types/env'
import { ensureProspectSchema } from './store-prospects'
import { publicCache } from '../../../worker/middleware/edge-cache'
import { adsLeadsDb } from '../../../shared/ads/leads-db'
import { KIND_SQL, SIDO_SQL, groupOpeningRegions } from './new-openings-public.routes'

const app = new Hono<{ Bindings: Env }>()

/**
 * 🔎 수집 상태를 **정해진 낱말로만** 알린다(2026-12-23). 두 달 동안 자료가 멈춰도 밖에서는 아무 표시가 없었고,
 *   원인을 보려면 관리자 자격이 필요했다. 정부 서버의 답 원문·건수는 싣지 않는다(공개 주소다).
 */
export function openingsCollectState(value: string | null | undefined): { state: string; at: string | null } {
  if (!value) return { state: 'not_run', at: null }
  try {
    const s = JSON.parse(value) as { last_run?: string; diag?: { error?: string } }
    const at = /^\d{4}-\d\d-\d\d \d\d:\d\d/.exec(s.last_run || '')?.[0] ?? null
    const err = s.diag?.error || ''
    if (!err) return { state: 'ok', at }
    const kind = (['NOT_CONFIGURED', 'FILTER_IGNORED', 'STALE', 'API'] as const).find((k) => err.startsWith(k))
    if (!kind) return { state: 'error', at }
    const http = /HTTP (\d{3})/.exec(err)?.[1]
    const hint = kind === 'FILTER_IGNORED' ? [err.includes('0건') && 'empty', err.includes('기간 밖') && 'mixed'].filter(Boolean).join('_') : ''
    return { state: [kind.toLowerCase(), hint, http].filter(Boolean).join('_'), at }
  } catch { return { state: 'error', at: null } }
}

const ymdDaysAgo = (days: number): string => {
  const d = new Date(Date.now() - days * 86400_000)
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
}

// GET /api/public/area-report?region=서울: 최근 90일 새로 연 식당·카페·미용. region 없으면 지역 목록만.
// 📉 2026-12-23 (대표 "응 모두 고치고"): '영업 중 N곳' 과 폐업 수를 뺐다. 수집이 업종마다 일부라 서울이
//   병원 19,970 · 음식점 1,293 으로 나와 실제와 달랐다. 새로 연 곳은 인허가 날짜가 있어 말할 수 있는 숫자다.
//   지역 버튼은 새 가게 화면과 같은 시·도 묶음(`groupOpeningRegions`)이다. 종전 "북 · 남 · 서" 는 어느 도시인지 몰랐다.
//   옛 메일 링크(`/area-report/강남`)는 시·군·구 이름으로 그대로 찾는다.
app.get('/', publicCache(300), async (c) => {
  const DB = adsLeadsDb(c.env)
  await ensureProspectSchema(DB)
  const region = (c.req.query('region') || '').trim().slice(0, 20)
  const base = `active = 1 AND apv_perm_ymd >= ? AND ${KIND_SQL}`
  const cut90 = ymdDaysAgo(90)
  c.header('Cache-Control', 'public, max-age=60')
  c.header('CDN-Cache-Control', 'public, max-age=900')

  // 🩹 2026-12-23: 조회 실패를 '0곳' 으로 답하지 않는다. 라이브에서 서울·부산이 잠깐 0곳으로 나왔고(자료는 121·36 그대로),
  //   그 답이 엣지에 15분 남는다. 실패는 503 + no-store 로 말하면 화면은 다시 받는다.
  const failed = () => c.json({ success: false, error: '잠시 뒤 다시 시도해 주세요' }, 503, { 'Cache-Control': 'no-store', 'CDN-Cache-Control': 'no-store' })
  const regionRows = (await DB.prepare(
    `SELECT ${SIDO_SQL} AS k, COUNT(*) AS n FROM store_prospects WHERE ${base} GROUP BY k ORDER BY n DESC LIMIT 60`)
    .bind(cut90).all<{ k: string; n: number }>().catch(() => null))?.results
  if (!regionRows) return failed()
  const { regions, tokens } = groupOpeningRegions(regionRows)
  const collect = openingsCollectState((await DB.prepare("SELECT value FROM platform_settings WHERE key = 'ads_openings_stats'")
    .first<{ value: string }>().catch(() => null))?.value)
  if (!region) return c.json({ success: true, regions, collect })

  const names = tokens[region] || []
  const inSido = names.map(() => '?').join(', ') // d1-bind-ok: 한 시·도의 표기 몇 가지뿐(위 LIMIT 60 이 상한)
  const where = `${base} AND ${names.length ? `${SIDO_SQL} IN (${inSido})` : 'region = ?'}`
  const bind = [cut90, ...(names.length ? names : [region])]
  const byCategory = (await DB.prepare(
    `SELECT category AS k, COUNT(*) AS opened_90d FROM store_prospects WHERE ${where} GROUP BY category ORDER BY opened_90d DESC`)
    .bind(...bind).all<{ k: string; opened_90d: number }>().catch(() => null))?.results
  const recent = (await DB.prepare(
    `SELECT biz_name, category, uptae, addr_road, apv_perm_ymd FROM store_prospects WHERE ${where} ORDER BY apv_perm_ymd DESC, id DESC LIMIT 10`)
    .bind(...bind).all<Record<string, unknown>>().catch(() => null))?.results
  if (!byCategory || !recent) return failed()
  const opened_90d = byCategory.reduce((n, r) => n + Number(r.opened_90d || 0), 0)
  return c.json({ success: true, region, totals: { opened_90d }, byCategory, recent, regions, collect })
})

export const areaReportPublicRoutes = app
