/**
 * 🎯 2026-06-20 (대표 — 선착순 응모 상품): 초기 시딩 전략용 "선착순 N/M명" 상품.
 *
 * 모델: (a) 응모형 — 결제 없음. 운영자가 어드민에서 등록한 (반)시드 공구 상품에 유저가 '지원'.
 *   - 모집정원(spots) 은 어드민에서 세팅 (product_supply_meta, K-V 사이드테이블).
 *   - 표시 지원수 = **실제 지원수**(fcfs_applications). 2026-12-22 까지 더하던 지어낸 시드는 없앴다(대표 "모두 고쳐줘").
 *   - 상위노출: 일반 공구보다 리스트 상단(클라가 fcfs active 를 앞에 병합).
 *   - 선정: 어드민에서 수동 선택 또는 랜덤 N명 → 선정자 알림(notifications).
 *
 * 라우트:
 *   공개:  GET  /api/fcfs/active                  — 활성 선착순 상품(+config) 목록 (상위노출/배지용)
 *          GET  /api/fcfs/:productId              — 단일 config + 표시 지원수
 *   유저:  POST /api/fcfs/:productId/apply        — 지원(1인 1회, 결제 X). 시범 상품이면 오픈 알림 신청  [requireAuth]
 *          GET  /api/fcfs/:productId/me           — 내 지원 상태           [requireAuth]
 *   어드민: PUT  /api/admin/fcfs/:productId        — 선착순 설정(enabled/spots/deadline)
 *          GET  /api/admin/fcfs/:productId/applicants — 지원자 목록
 *          POST /api/admin/fcfs/:productId/select — 선정(winners[] 또는 count 랜덤) + 알림
 */
import { notShippingProductSql } from '../../../shared/shipping-deals-sql'
import { Hono } from 'hono'; import { swallow } from '../../../worker/utils/swallow'
import { toOpenAlertFcfs, toPublicProductRows } from '@/shared/constants/demo-products'
import type { Env } from '@/worker/types/env'
import { requireAdmin, requireUser } from '@/worker/middleware/auth'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { publicCache, markDegraded } from '@/worker/middleware/edge-cache'
import { chunkForBinds } from '@/shared/db/d1-binds'
import { isVoucherCategory } from '@/shared/constants/voucher-categories'
import { setSupplyMeta, getSupplyMeta } from '@/worker/utils/product-supply-meta'
import { safeError } from '@/worker/utils/safe-error'

type Vars = { user?: { id: string | number; email?: string } }

const _ensured = new WeakSet<object>()
async function ensureFcfsTable(DB: D1Database) {
  if (_ensured.has(DB)) return
  _ensured.add(DB)
  try {
    await DB.prepare(`CREATE TABLE IF NOT EXISTS fcfs_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      status TEXT DEFAULT 'applied',
      created_at DATETIME DEFAULT (datetime('now')),
      selected_at DATETIME,
      UNIQUE(product_id, user_id)
    )`).run()
    await DB.prepare("CREATE INDEX IF NOT EXISTS idx_fcfs_app_product ON fcfs_applications(product_id, status)").run()
    // 🎲 2026-07-05 (운영 감사 Q9 — 추첨 공정성 증빙): 추첨 실행 기록. "당첨이 조작 아니냐"에
    //   답할 수 있도록 실행자·방식·응모자 풀 스냅샷·당첨자를 영구 보관. 지자체(B2G) 체험단
    //   사업 정산 증빙으로도 제출 가능.
    await DB.prepare(`CREATE TABLE IF NOT EXISTS fcfs_draw_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      admin_id TEXT,
      method TEXT NOT NULL,
      requested_count INTEGER,
      pool_size INTEGER NOT NULL,
      pool_snapshot TEXT,
      winners TEXT NOT NULL,
      created_at DATETIME DEFAULT (datetime('now'))
    )`).run()
    await DB.prepare("CREATE INDEX IF NOT EXISTS idx_fcfs_draw_product ON fcfs_draw_logs(product_id, created_at)").run()
  } catch { /* ignore */ }
}

/**
 * 편향 없는 crypto 정수 [0, maxExclusive) — modulo 편향을 rejection sampling 으로 제거.
 * SQLite RANDOM() 은 시드/구현이 불투명해 공정성 증빙에 부적합 — WebCrypto CSPRNG 사용.
 */
function cryptoInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return buf[0] % maxExclusive
  }
}

/** Fisher-Yates (crypto) — 앞에서 n 개가 당첨. 원본 배열 비파괴. */
function cryptoShuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = cryptoInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

interface FcfsConfig { enabled: boolean; spots: number; deadline: string | null }
function parseConfig(rec: Record<string, string> | undefined): FcfsConfig {
  return {
    enabled: rec?.fcfs_enabled === '1',
    spots: Math.max(0, parseInt(rec?.fcfs_spots || '0', 10) || 0),
    deadline: rec?.fcfs_deadline || null,
  }
}
// 🧯 2026-07-05 (대표 "데모로 만드는 건 실 유저가 추첨될 수 없는 형태여야"): 데모 상품 판별 —
//   seed-demo 시드 동네딜/이용권은 slug 'demo-deal-N' 이 유일 식별자(어드민 삭제/집계와 동일 기준).
async function isDemoProduct(DB: D1Database, productId: number): Promise<boolean> {
  const row = await DB.prepare('SELECT slug FROM products WHERE id=?')
    .bind(productId).first<{ slug: string | null }>().catch(() => null)
  return (row?.slug || '').startsWith('demo-')
}

// 추첨 응모자 수. 'demo'(시범 상품의 오픈 알림 신청)는 추첨이 아니라 세지 않는다 — 시범 상품은 이 수를 화면에 싣지도 않는다.
async function realAppliedCount(DB: D1Database, productId: number): Promise<number> {
  const r = await DB.prepare("SELECT COUNT(*) as n FROM fcfs_applications WHERE product_id=? AND status IN ('applied','selected')")
    .bind(productId).first<{ n: number }>().catch(() => null)
  return r?.n || 0
}

// ─────────────────────────────── 공개 ───────────────────────────────
const publicApp = new Hono<{ Bindings: Env; Variables: Vars }>()

publicApp.get('/active', async (c) => {
  // 🩹 2026-11-04 — 핵심 두 조회가 실패하면 빈 목록이 '정상'으로 나가 캐시(30s)와 예비 사본을 덮었다 → 실패 표시(markDegraded).
  let failed = false
  try {
    const DB = c.env.DB
    await ensureFcfsTable(DB)
    // fcfs_enabled='1' 인 product_id 들 → 상품 정보 join
    const { results: metaRows } = await DB.prepare(
      "SELECT product_id, key, value FROM product_supply_meta WHERE key LIKE 'fcfs_%' OR key = 'prelaunch'"
    ).all<{ product_id: number; key: string; value: string | null }>().catch(() => { failed = true; return { results: [] as { product_id: number; key: string; value: string | null }[] } })
    const byId = new Map<number, Record<string, string>>()
    for (const m of metaRows || []) {
      const rec = byId.get(m.product_id) || {}; rec[m.key] = m.value ?? ''; byId.set(m.product_id, rec)
    }
    const enabledIds = [...byId.entries()].filter(([, rec]) => rec.fcfs_enabled === '1').map(([id]) => id)
    if (enabledIds.length === 0) { if (failed) markDegraded(c); return c.json({ success: true, data: [] }) }
    //   🧮 2026-10-26 (라이브에서 **이미 터져 있던** 것): 종전엔 `p.id IN (${enabledIds})` 로 걸렀는데
    //     라이브 `fcfs_enabled='1'` 상품이 **395개**라 바인딩 395 > D1 한도 100 → 두 쿼리가 모두 터지고
    //     `.catch(() => ({results:[]}))` 가 삼켜 이 엔드포인트가 **`success:true, data:[]`** 를 돌려줬다
    //     (실측). 지도 선착순 배지·상권관 체험단 목록이 통째로 비어 있었고 **200 이라 아무도 몰랐다.**
    //     ⇒ 쪼개서 JS 로 다시 정렬하지 않는다(ORDER BY 를 두 벌로 베끼면 갈린다). **필터를 SQL 로**
    //     옮긴다 — `product_supply_meta` 는 `PRIMARY KEY (product_id, key)` 라 JOIN 이 행을 늘리지
    //     않는다(실측 중복 0). 바인딩은 region 분기의 **0~1개**뿐이고 정렬은 한 글자도 안 바뀐다.
    const fcfsJoin = "JOIN product_supply_meta mf ON mf.product_id = p.id AND mf.key = 'fcfs_enabled' AND mf.value = '1'"
    // 🏙️ 2026-07-04 (상권관 랜딩): ?region=<지역코드 5~12자리> 면 product_regions prefix 필터(additive).
    //   group-buy-public 의 region 분기와 동일 패턴 — 미전달 시 기존 쿼리 그대로.
    const regionRaw = String(c.req.query('region') || '').trim()
    const regionParam = /^\d{5,12}$/.test(regionRaw) ? regionRaw : ''
    const regionJoin = regionParam ? 'JOIN product_regions pr ON pr.product_id = p.id' : ''
    const regionWhere = regionParam ? 'AND pr.region_dong_code LIKE ?' : ''
    const regionBinds = regionParam ? [`${regionParam}%`] : []
    // 🎯 2026-07-04 (대표 "데모 이용권 노출은 항상 후순위"): is_demo 플래그 + 데모-후순위 정렬 —
    //   이 목록을 직접 렌더하는 표면(상권관 랜딩 등)에서도 실 상품 먼저, 데모는 뒤.
    const { results: prods } = await DB.prepare(
      `SELECT p.id, p.name, p.price, p.original_price, p.image_url, p.restaurant_name, p.restaurant_address, p.category,
              (CASE WHEN COALESCE(p.slug,'') LIKE 'demo-%' THEN 1 ELSE 0 END) AS is_demo
         FROM products p ${fcfsJoin} ${regionJoin}
        WHERE p.is_active=1 ${regionWhere}
          AND ${notShippingProductSql('p')} -- 🚧 2026-12-14 택배 상품은 이용권 선착순·체험단 목록에 안 뜬다
        ORDER BY is_demo, p.created_at DESC`
    ).bind(...regionBinds).all<Record<string, unknown>>().catch(() => { failed = true; return { results: [] as Record<string, unknown>[] } })
    // 🧯 2026-07-02: 상품별 COUNT 루프(N+1) → GROUP BY 단일 쿼리 — 캐시 miss 시에도 D1 왕복 상수화.
    const countRows = await DB.prepare(
      `SELECT a.product_id AS product_id, COUNT(*) as n FROM fcfs_applications a
         JOIN product_supply_meta mf ON mf.product_id = a.product_id AND mf.key = 'fcfs_enabled' AND mf.value = '1'
        WHERE a.status IN ('applied','selected') GROUP BY a.product_id`
    ).all<{ product_id: number; n: number }>().catch(() => ({ results: [] as { product_id: number; n: number }[] }))
    const countById = new Map((countRows.results || []).map(r => [r.product_id, r.n]))
    const out = []
    for (const p of prods || []) {
      const cfg = parseConfig(byId.get(p.id as number))
      const real = countById.get(p.id as number) || 0
      out.push({ ...p, fcfs: { ...cfg, prelaunch: (byId.get(p.id as number)?.prelaunch === '1'), appliedDisplay: real, realApplied: real, demo: p.is_demo === 1 } })
    }
    // 🙈 2026-10-12 (대표 "데모인 것을 티내지마"): `is_demo` alias 는 **정렬에만** 쓰고
    //   응답에서는 지운다(`toPublicProductRows` — 데모 SSOT 와 같은 파일).
    if (failed) markDegraded(c)
    return c.json({ success: true, data: toPublicProductRows(out) })
  } catch (err) { return safeError(c, err, '선착순 목록 조회 실패', '[fcfs]') }
})

// 🧯 2026-07-02 (폭주 점검): 공개 config+카운트 — 상세 표면 폭주 시 D1 직행이던 것 30s 엣지 캐시.
//   publicApp 한정이라 인증 경로(/:id/me, /:id/apply — userApp)와 URL 충돌 없음. 응모 직후 fresh 카운트는 POST 응답이 담당.
publicApp.get('/:productId', publicCache(30), async (c) => {
  try {
    const DB = c.env.DB
    const productId = parseInt(c.req.param('productId') || '', 10)
    if (!Number.isFinite(productId)) return c.json({ success: false, error: 'bad id' }, 400)
    await ensureFcfsTable(DB)
    const meta = await getSupplyMeta(DB, [productId])
    const cfg = parseConfig(meta.get(productId))
    // 🔔 시범 상품은 추첨이 아니라 "오픈 알림 받기" 다(정원·응모 수·마감 없음) — `toOpenAlertFcfs` 머리말.
    if (cfg.enabled && await isDemoProduct(DB, productId)) return c.json({ success: true, data: toOpenAlertFcfs({ ...cfg }) })
    const real = await realAppliedCount(DB, productId)
    return c.json({ success: true, data: { ...cfg, appliedDisplay: real, realApplied: real } })
  } catch (err) { return safeError(c, err, '선착순 조회 실패', '[fcfs]') }
})

// ─────────────────────────────── 유저 ───────────────────────────────
const userApp = new Hono<{ Bindings: Env; Variables: Vars }>()
userApp.use('*', requireUser()) // 🔒 2026-11-25: 손님 토큰만 — 셀러·어드민 토큰의 번호를 손님 번호로 읽지 않는다

// 🧯 2026-07-02 (대표 "트래픽 폭주에도 이상적으로"): 오픈런 표면 — IP당 10회/분 캡.
//   정상 유저는 1탭 1회(멱등)라 무영향, 봇/연타만 차단. INSERT OR IGNORE 멱등은 기존 유지.
userApp.post('/:productId/apply', rateLimit({ action: 'fcfs_apply', max: 10, windowSec: 60 }), async (c) => {
  try {
    const DB = c.env.DB
    const productId = parseInt(c.req.param('productId') || '', 10)
    const userId = String(c.get('user')?.id || '')
    if (!Number.isFinite(productId) || !userId) return c.json({ success: false, error: 'bad request' }, 400)
    // 🔔 2026-12-22 시범 상품은 추첨이 아니라 **오픈 알림 신청**이다. 봇이 노릴 당첨이 없으니 가입 24시간 제한도,
    //   마감도 없다. 알림을 이미 보낸 신청('notified')을 다시 누르면 새로 받는다(cron `open-alert-notify`).
    if (await isDemoProduct(DB, productId)) {
      await ensureFcfsTable(DB)
      const on = parseConfig((await getSupplyMeta(DB, [productId])).get(productId)).enabled
      if (!on) return c.json({ success: false, error: '알림을 받을 수 없는 상품이에요' }, 400)
      const r = await DB.prepare(
        `INSERT INTO fcfs_applications (product_id, user_id, status) VALUES (?, ?, 'demo')
           ON CONFLICT(product_id, user_id) DO UPDATE SET status = 'demo', created_at = datetime('now')
           WHERE fcfs_applications.status = 'notified'`,
      ).bind(productId, userId).run()
      return c.json({ success: true, data: { applied: true, alert: true, already: (r.meta?.changes || 0) === 0 } })
    }
    // 🛡️ 2026-07-02 (감사 26 — 봇 응모 방어): 가입 24시간 미만 신규 계정 응모 제한.
    //   무료 응모 특성상 계정 양산 봇의 1순위 표적 — 최소 숙성 기간 요구(조회 실패 시 fail-open).
    try {
      const u = await DB.prepare('SELECT created_at FROM users WHERE id = ?').bind(userId)
        .first<{ created_at: string | null }>()
      const createdMs = u?.created_at ? Date.parse(String(u.created_at).replace(' ', 'T') + 'Z') : NaN
      if (Number.isFinite(createdMs) && Date.now() - createdMs < 24 * 60 * 60 * 1000) {
        return c.json({ success: false, error: '가입 후 24시간이 지나야 응모할 수 있어요' }, 403)
      }
    } catch { /* fail-open */ }
    await ensureFcfsTable(DB)
    const meta = await getSupplyMeta(DB, [productId])
    const cfg = parseConfig(meta.get(productId))
    if (!cfg.enabled) return c.json({ success: false, error: '선착순 응모 대상이 아닙니다' }, 400)
    if (cfg.deadline && new Date(cfg.deadline).getTime() < Date.now()) return c.json({ success: false, error: '응모가 마감되었습니다' }, 400)
    // 1인 1회 (UNIQUE) — INSERT OR IGNORE 멱등. 시범 상품은 위에서 이미 갈라졌다(status 'demo' = 오픈 알림 신청, 추첨 풀에 못 들어온다).
    const res = await DB.prepare("INSERT OR IGNORE INTO fcfs_applications (product_id, user_id, status) VALUES (?, ?, 'applied')")
      .bind(productId, userId).run()
    const already = (res.meta?.changes || 0) === 0
    const real = await realAppliedCount(DB, productId)
    return c.json({ success: true, data: { applied: true, already, appliedDisplay: real } })
  } catch (err) { return safeError(c, err, '응모 처리 실패', '[fcfs]') }
})

userApp.get('/:productId/me', async (c) => {
  try {
    const DB = c.env.DB
    const productId = parseInt(c.req.param('productId') || '', 10)
    const userId = String(c.get('user')?.id || '')
    if (!Number.isFinite(productId) || !userId) return c.json({ success: false, error: 'bad request' }, 400)
    await ensureFcfsTable(DB)
    const row = await DB.prepare("SELECT status FROM fcfs_applications WHERE product_id=? AND user_id=?")
      .bind(productId, userId).first<{ status: string }>().catch(() => null)
    return c.json({ success: true, data: { status: row?.status || null } })
  } catch (err) { return safeError(c, err, '응모 상태 조회 실패', '[fcfs]') }
})

// ─────────────────────────────── 어드민 ───────────────────────────────
const adminApp = new Hono<{ Bindings: Env; Variables: Vars }>()
adminApp.use('*', requireAdmin())

adminApp.put('/:productId', async (c) => {
  try {
    const DB = c.env.DB
    const productId = parseInt(c.req.param('productId') || '', 10)
    if (!Number.isFinite(productId)) return c.json({ success: false, error: 'bad id' }, 400)
    const body = await c.req.json<{ enabled?: boolean; spots?: number; deadline?: string | null }>()
    await ensureFcfsTable(DB)
    await setSupplyMeta(DB, productId, {
      fcfs_enabled: body.enabled ? '1' : '0',
      fcfs_spots: Math.max(0, Math.floor(Number(body.spots) || 0)),
      fcfs_deadline: body.deadline || null,
    })
    return c.json({ success: true })
  } catch (err) { return safeError(c, err, '선착순 설정 저장 실패', '[fcfs]') }
})

adminApp.get('/:productId/applicants', async (c) => {
  try {
    const DB = c.env.DB
    const productId = parseInt(c.req.param('productId') || '', 10)
    await ensureFcfsTable(DB)
    const { results } = await DB.prepare(
      `SELECT a.id, a.user_id, a.status, a.created_at, a.selected_at, u.name as user_name, u.phone as user_phone
       FROM fcfs_applications a LEFT JOIN users u ON u.id = a.user_id
       WHERE a.product_id=? ORDER BY a.created_at ASC`
    ).bind(productId).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] }))
    return c.json({ success: true, data: results || [] })
  } catch (err) { return safeError(c, err, '지원자 조회 실패', '[fcfs]') }
})

// 🎲 2026-07-05 (Q9): 추첨 실행 이력 — 공정성 증빙 열람용(실행자·방식·풀 크기·당첨자).
adminApp.get('/:productId/draws', async (c) => {
  try {
    const DB = c.env.DB
    const productId = parseInt(c.req.param('productId') || '', 10)
    if (!Number.isFinite(productId)) return c.json({ success: false, error: 'bad id' }, 400)
    await ensureFcfsTable(DB)
    const { results } = await DB.prepare(
      `SELECT id, admin_id, method, requested_count, pool_size, winners, created_at
       FROM fcfs_draw_logs WHERE product_id=? ORDER BY created_at DESC LIMIT 50`
    ).bind(productId).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] }))
    return c.json({ success: true, data: results || [] })
  } catch (err) { return safeError(c, err, '추첨 이력 조회 실패', '[fcfs]') }
})

adminApp.post('/:productId/select', async (c) => {
  try {
    const DB = c.env.DB
    const productId = parseInt(c.req.param('productId') || '', 10)
    if (!Number.isFinite(productId)) return c.json({ success: false, error: 'bad id' }, 400)
    const body = await c.req.json<{ winners?: string[]; count?: number }>().catch(() => ({} as { winners?: string[]; count?: number }))
    await ensureFcfsTable(DB)

    // 🧯 2026-07-05 (대표 "이용권 데모의 경우 실 유저가 추첨되면 안돼"): 데모 동네딜/이용권
    //   (slug 'demo-deal-N', seed-demo 시드 — 실매장 딜 아님)은 추첨 선정 전면 차단.
    //   fcfs_applications 행은 전부 **실 유저**라 데모에서 선정하는 순간 실 유저에게
    //   "당첨! 결제하세요" 딥링크 알림이 나가 가짜 딜 결제 사고로 이어짐.
    //   수동 winners 지정도 동일 차단.
    if (await isDemoProduct(DB, productId)) {
      return c.json({ success: false, error: '데모 상품은 추첨 선정이 차단되어 있습니다 — 실 유저 당첨 방지' }, 400)
    }

    // 🎲 2026-07-05 (Q9 공정성): 추첨 방식 교체 — SQLite `ORDER BY RANDOM()`(재현/증빙 불가) →
    //   응모자 풀 전체를 읽어 WebCrypto Fisher-Yates 로 셔플. 실행 내역(실행자·방식·풀·당첨자)을
    //   fcfs_draw_logs 에 영구 기록해 "공정했는가"에 데이터로 답한다.
    const { results: poolRows } = await DB.prepare(
      "SELECT user_id FROM fcfs_applications WHERE product_id=? AND status='applied' ORDER BY created_at ASC"
    ).bind(productId).all<{ user_id: string }>().catch(() => ({ results: [] as { user_id: string }[] }))
    const pool = (poolRows || []).map(r => r.user_id)

    let winnerIds: string[] = []
    let method = 'crypto_random'
    if (Array.isArray(body.winners) && body.winners.length > 0) {
      // 수동 지정 — 풀에 실제 존재하는 응모자만 인정(임의 uid 주입 차단).
      const poolSet = new Set(pool)
      winnerIds = body.winners.map(String).filter(uid => poolSet.has(uid))
      method = 'manual'
    } else if (body.count && body.count > 0) {
      winnerIds = cryptoShuffle(pool).slice(0, Math.floor(body.count))
    }
    if (winnerIds.length === 0) return c.json({ success: false, error: '선정할 지원자가 없습니다' }, 400)

    // 감사 로그 — 알림/상태 갱신 전에 기록(실패해도 추첨은 진행, fail-soft).
    const adminId = String(c.get('user')?.id || '')
    await DB.prepare(
      `INSERT INTO fcfs_draw_logs (product_id, admin_id, method, requested_count, pool_size, pool_snapshot, winners)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      productId, adminId, method, Math.floor(Number(body.count) || winnerIds.length),
      pool.length, JSON.stringify(pool.slice(0, 5000)), JSON.stringify(winnerIds),
    ).run().catch(swallow('fcfs'))

    const prod = await DB.prepare("SELECT name, restaurant_name, category, deal_only FROM products WHERE id=?").bind(productId).first<{ name?: string; restaurant_name?: string; category?: string; deal_only?: number }>().catch(() => null)
    const dealName = prod?.restaurant_name || prod?.name || '추첨 공구'
    // 💳 2026-07-02 (대표 "당첨되면 결제되게"): 응모는 무결제 설계 그대로 — 당첨 알림에 **결제 딥링크**
    //   를 실어 당첨자가 바로 구매(일반 결제 플로우)로 이어지게 함. 경로는 종류판별 SSOT(교환권/이용권
    //   =/group-buy, 일반=/products — deal_only/isVoucherCategory, group_buy_status 사용 금지 룰 준수).
    const buyPath = (Number(prod?.deal_only) === 1 || isVoucherCategory(prod?.category))
      ? `/pass/${productId}` : `/products/${productId}`

    // 🔔 2026-07-05: 이번 선정이 '승계'(재선정)인지 판정 — 이번 winners 를 제외하고 이미 선정 이력
    //   (selected/paid)이 있으면, 초기 선정 이후의 재선정 = 예비 당첨 승계로 본다. 알림톡 문안 분기용.
    //   🧮 2026-10-26: 종전엔 `user_id NOT IN (${winnerIds})` 로 셌는데 그건 **바인딩 1 + N** 이라
    //     당첨자가 100명을 넘으면 D1 한도(100)에서 터지고, `.catch(() => null)` 이 삼켜 **승계인데
    //     "첫 선정" 문안**이 조용히 나갔다(라이브 추첨 이력 0건이라 아직 안 터진 지뢰였다).
    //     이제 선정 이력을 그대로 읽어 JS 집합으로 가른다 — 바인딩 **1개**, 그리고 풀 전체를 이미
    //     같은 방식으로 읽고 있으므로(위 poolRows) 비용 성질이 같다.
    const { results: priorRows } = await DB.prepare(
      `SELECT user_id FROM fcfs_applications WHERE product_id = ? AND status IN ('selected','paid')`,
    ).bind(productId).all<{ user_id: string }>().catch(() => ({ results: [] as { user_id: string }[] }))
    const winnerSet = new Set(winnerIds.map(String))
    const isReplacement = (priorRows || []).some((r) => !winnerSet.has(String(r.user_id)))

    for (const uid of winnerIds) {
      await DB.prepare("UPDATE fcfs_applications SET status='selected', selected_at=datetime('now') WHERE product_id=? AND user_id=?").bind(productId, uid).run().catch(swallow('fcfs'))
      // 선정 알림 + 결제 유도 딥링크
      await DB.prepare(
        "INSERT INTO notifications (user_id, user_type, type, title, message, link, created_at) VALUES (?, 'user', 'fcfs_selected', ?, ?, ?, datetime('now'))"
      ).bind(uid, '🎉 추첨 당첨!', `[${dealName}] 추첨에 당첨되셨어요! 지금 결제하시면 확정됩니다. (미결제 시 예비 당첨자에게 넘어갈 수 있어요)`, buyPath).run().catch(swallow('fcfs'))
    }

    // 🔔 2026-07-05 알림톡: 체험단 선정/승계 안내 — 앱을 안 여는 초기 유저 도달 채널 (waitUntil·fail-soft,
    //   sendSystemAlimtalk 이 dedup(phone+template 1h)·일일 캡·실패 재시도 큐 담당).
    //   ⚠️ tpl_code fcfs_selected/fcfs_replacement 는 SENS 콘솔 등록·승인(+어드민 승인 목록) 필요 — 아래 message 는 승인
    //   템플릿 본문과 일치시켜 유지할 것 ("추첨" 대신 "선정" 표기, alimtalk-templates.ts 레지스트리 등재).
    {
      const _alimBg = async () => {
        try {
          const { sendSystemAlimtalk } = await import('../../../lib/system-alimtalk')
          //   🧮 2026-10-26: 종전엔 당첨자 전원을 한 `IN (…)` 에 넣었다 — 100명을 넘으면 D1 한도에서
          //     터지고 `.catch` 가 빈 배열로 삼켜 **당첨자 전원에게 알림톡이 안 갔다**(인앱 알림만 가고,
          //     알림톡은 이 주석이 적어 둔 대로 "앱을 안 여는 초기 유저 도달 채널" 이다). 한도는 한 곳이 센다.
          const phones: Array<{ id: string; phone: string }> = []
          for (const chunk of chunkForBinds(winnerIds)) {
            const ph2 = chunk.map(() => '?').join(',')
            const r = await DB.prepare(
              `SELECT id, phone FROM users WHERE id IN (${ph2}) AND phone IS NOT NULL AND phone != ''`,
            ).bind(...chunk).all<{ id: string; phone: string }>().catch((e: unknown) => {
              console.error(`[fcfs] 당첨자 전화 조회 실패 n=${chunk.length}:`, e)
              return { results: [] as Array<{ id: string; phone: string }> }
            })
            phones.push(...(r.results || []))
          }
          const tpl = isReplacement ? 'fcfs_replacement' : 'fcfs_selected'
          const msg = isReplacement
            ? `[유어딜] ${dealName} 체험단 참여 기회가 회원님께 넘어왔어요!\n\n앞선 선정자의 미결제로 예비 순번이 승계되었습니다. 기한 내 결제하시면 참여가 확정됩니다.\n\n확정하기: https://urdeal.kr${buyPath}`
            : `[유어딜] ${dealName} 체험단에 선정되셨습니다! 🎉\n\n기한 내 결제하시면 참여가 확정됩니다. (미결제 시 예비 선정자에게 기회가 넘어갈 수 있어요)\n\n확정하기: https://urdeal.kr${buyPath}`
          for (const p of phones || []) {
            await sendSystemAlimtalk(c.env, p.phone, tpl, msg).catch(swallow('fcfs'))
          }
        } catch { /* fail-soft — 인앱 알림은 위에서 이미 기록됨 */ }
      }
      let _alimDeferred = false
      try { if (c.executionCtx?.waitUntil) { c.executionCtx.waitUntil(_alimBg()); _alimDeferred = true } } catch { /* no ctx */ }
      if (!_alimDeferred) await _alimBg()
    }
    return c.json({ success: true, data: { selected: winnerIds.length, replacement: isReplacement } })
  } catch (err) { return safeError(c, err, '선정 처리 실패', '[fcfs]') }
})

// 공개 + 유저를 한 앱으로 합쳐 export (공개가 먼저, 유저 라우트는 requireAuth)
export const fcfsRoutes = new Hono<{ Bindings: Env; Variables: Vars }>()
fcfsRoutes.route('/', publicApp)
fcfsRoutes.route('/', userApp)
export const fcfsAdminRoutes = adminApp
