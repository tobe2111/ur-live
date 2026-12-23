/**
 * 🏠 2026-08-04 (대표 시안 승인 "좋다 이렇게 가자"): **규칙 기반 홈 섹션** 해석기.
 *
 * `homepage_sections.source` 가 `'manual'` 이 아니면 상품을 질의로 고른다.
 * 기존 수동 큐레이션(`section_products`)은 **그대로 남아 있고 기본값이다** — 이건 추가일 뿐이다.
 *
 * ## 왜 규칙인가
 * 시안의 "지금 인기 / 오늘 마감 임박 / 주말에 떠나는 숙소"는 목록이 아니라 **질의**다.
 * 수동 큐레이션으로 만들면 어드민이 매일 손봐야 하고, 안 손보는 순간 홈 최상단이
 * 낡은 채로 방치된다. 규칙은 상품이 들어오고 나가는 대로 저절로 맞는다.
 *
 * ## 상품 선정 조건은 홈 피드와 **같아야** 한다
 * 홈 그리드(`group-buy-public` GET /products)와 다른 조건을 쓰면 "홈엔 있는데 섹션엔 없다"가
 * 생기고, 그건 사용자에게 버그로 보인다. 그래서 아래 WHERE 는 그 라우트를 그대로 따른다:
 *   category ∈ VOUCHER_CATEGORIES · is_active=1 · group_buy_status='active' · 도매 원본 제외
 * 여기에 **본진 몰 격리**(운영자 SaaS 몰 상품 배제)를 더한다 — 2026-08-03 에 지역 집계에서
 * 이 조건을 빠뜨렸다가 `sitemap-mall-scope` 가 잡았다. 소비자 집계 쿼리의 기본값으로 생각할 것.
 */

import type { Env } from '@/worker/types/env'
import { VOUCHER_CATEGORIES } from '@/shared/constants/voucher-categories'
import { HOME_HIDDEN_CATEGORIES } from '@/shared/deal-cats'
import { demoSlugSql } from '@/shared/constants/demo-products'
import { mainScopeFor } from '@/worker/utils/consumer-scope'
import { consumerVisibleProductSql, approvedSellerProductSql } from '@/shared/db/consumer-visible-product'
import {
  clampSectionLimit,
  normalizeSectionSource,
  type SectionSource,
} from '@/shared/constants/home-showcase'
import { NEAR_RADIUS_KM, type NearPoint } from '@/shared/home-near'

/**
 * 홈 카드가 실제로 쓰는 컬럼만 — `SELECT *` 는 D1 100컬럼 한도에 걸린다(2026-06-10 사고).
 *
 * ⚠️ `deal_only` 는 **화면에 안 쓰이지만 반드시 실어야 한다** — 카드가 어디로 링크할지는
 *    `canonicalDetailPath` SSOT 가 `deal_only`+`category` 로 정한다. 빼면 교환권(딜 결제)이
 *    이용권 상세로 가고, 그건 `check-payment-flow-ssot` 가 막으려는 바로 그 사고다.
 */
/**
 * 카드 한 장을 그리는 데 필요한 최소 컬럼.
 * ⭐ 2026-08-19: `avg_rating`·`review_count` 추가 — 섹션 카드도 피드와 **같은 컴포넌트**를 쓰는데
 *   이 둘이 없어 섹션에서만 평점 줄이 비어 있었다.
 * 📍 2026-10-13: `restaurant_lat`·`restaurant_lng` 추가 — 위치를 정한 홈에서 섹션 카드도 피드처럼 `N km` 를 그린다.
 * ⚠️ 설명은 **SQL 문자열 밖**에 둔다 — 안에 쓰면 워커 번들과 D1 쿼리에 매번 실려 나간다.
 */
export const CARD_COLS = `
  p.id, p.name, p.price, p.original_price, p.image_url, p.category,
  p.discount_rate, p.sold_count, p.dominant_color,
  p.avg_rating, p.review_count,
  p.deal_only,
  p.restaurant_name, p.restaurant_address, p.slug,
  p.restaurant_lat, p.restaurant_lng,
  p.images
`

/**
 * 정렬 화이트리스트. **사용자 입력을 ORDER BY 에 그대로 넣지 않는다** — 값은 여기서만 온다.
 *
 * 🗓️ 2026-09-04 (대표 "마감 개념은 없어"): '마감 임박순' 소스를 뺐다. 그 규칙은 마감이 있는
 * 상품에만 WHERE 를 걸었는데, 마감이 사라지자 후보가 영구히 0 이라 빈 줄만 만들었다.
 */
/**
 * 🏆 **인기 점수** — 결제·리뷰·클릭 종합 (2026-09-03 대표 "리뷰 수, 클릭수, 결제 수로 총합 판정").
 *
 * ## 왜 그냥 더하면 안 되나
 * 세 신호의 자릿수가 다르다(라이브 실측: 결제 최대 259 · 리뷰 최대 34 · 클릭 최대 0).
 * 생값을 더하면 **결제 하나가 사실상 혼자 결정**해서 종전(sold_count DESC)과 같아진다.
 * 그래서 각 신호를 **같은 후보군의 최대값 대비 0~1 로 정규화**한 뒤 가중합한다.
 *
 * ## 정규화 분모는 후보군과 **같은 WHERE** 로 구한다
 * 다른 조건으로 최대값을 구하면 화면에 없는 상품이 분모를 정해 점수가 왜곡된다.
 * 그래서 아래 쿼리는 조건 문자열을 **한 번 만들어 두 곳(본문·분모 서브쿼리)에 그대로** 쓴다 —
 * 베끼면 반드시 갈린다(오늘 유어샵 핀에서 정확히 그 사고가 났다).
 *
 * ## 조작된 값도 그대로 쓴다 (대표 확정)
 * 리뷰는 자동 시딩이 돌고 판매량도 시드값이 있다. 대표가 *"조작을 한 리뷰숫자라도 마찬가지"* 로
 * 확정했으므로 저장된 값을 그대로 신뢰한다 — 진짜/시드를 가르지 않는다.
 *
 * ## 가중치는 어드민 조정 대상
 * `platform_settings` 의 세 키. 구조는 코드가, 값은 어드민이 갖는다(이 레포 방침).
 * 클릭은 집계가 방금 생겨 한동안 0 이다 — 그동안은 결제·리뷰 둘로만 계산된다(정상).
 */
export const POPULAR_WEIGHT_KEYS = {
  sold: 'popular_weight_sold',
  review: 'popular_weight_review',
  view: 'popular_weight_view',
} as const
export const POPULAR_WEIGHT_DEFAULTS = { sold: 3, review: 2, view: 1 } as const

/** 가중치 읽기 — 한 왕복. 실패·부재는 기본값(섹션 하나 때문에 홈이 죽으면 안 된다). */
export async function resolvePopularWeights(DB: D1Database): Promise<{ sold: number; review: number; view: number }> {
  const out = { ...POPULAR_WEIGHT_DEFAULTS } as { sold: number; review: number; view: number }
  try {
    const keys = Object.values(POPULAR_WEIGHT_KEYS)
    const rows = await DB.prepare(
      `SELECT key, value FROM platform_settings WHERE key IN (${keys.map(() => '?').join(',')})`,
    ).bind(...keys).all<{ key: string; value: string }>()
    for (const r of rows.results ?? []) {
      const n = Number(r.value)
      if (!Number.isFinite(n) || n < 0) continue
      if (r.key === POPULAR_WEIGHT_KEYS.sold) out.sold = n
      else if (r.key === POPULAR_WEIGHT_KEYS.review) out.review = n
      else if (r.key === POPULAR_WEIGHT_KEYS.view) out.view = n
    }
  } catch { /* 컬럼·테이블 부재 → 기본값 */ }
  return out
}

/** 정규화 가중합. 분모 0 은 `MAX(분모,1)` 로 막는다(신호가 전부 0 이어도 나눗셈이 산다). */
export function popularScoreSql(w: { sold: number; review: number; view: number }): string {
  return `(
        ${w.sold} * (COALESCE(p.sold_count,0)   * 1.0 / MAX(mx.ms, 1))
      + ${w.review} * (COALESCE(p.review_count,0) * 1.0 / MAX(mx.mr, 1))
      + ${w.view} * (COALESCE(p.view_count,0)   * 1.0 / MAX(mx.mv, 1))
      )`
}

const RULES: Record<Exclude<SectionSource, 'manual'>, { order: string; where?: string }> = {
  popular: { order: 'COALESCE(p.sold_count,0) DESC, p.created_at DESC' },
  newest: { order: 'p.created_at DESC' },
  category: { order: 'COALESCE(p.sold_count,0) DESC, p.created_at DESC' },
}

export interface SectionRuleQuery {
  source: SectionSource
  /** source='category' 일 때의 카테고리 키 */
  sourceValue?: string | null
  limit?: number | null
  /**
   * 🖼️ 2026-09-06 (대표 *"메인에서 보면 이용권의 똑같은 사진이 두번 나오는 경우가 있는데"*):
   *   **이미 위 섹션에 나온 상품 id.** 그 줄에서는 빼고 다음 후보로 채운다.
   *
   * 왜 필요했나 — 섹션은 각자 독립으로 채워졌고 **서로 겹치는지 아무도 안 봤다.**
   * 라이브 실측: '지금 인기 이용권' 4개 중 **3개**가 바로 아래 '주말에 떠나는 숙소'에 그대로
   * 다시 나왔다(2712·2765·2725). 인기 상위가 대부분 숙소라 두 규칙이 거의 같은 목록을 낸 것이다.
   * 사용자에겐 그냥 **같은 사진이 위아래로 두 번**이다.
   *
   * ⚠️ 인기 점수의 **정규화 분모(mx)에서는 빼지 않는다** — 분모는 카탈로그 전체의 최대값이고,
   *   어느 섹션이 먼저 그려지느냐에 따라 점수가 흔들리면 순위가 화면 순서에 의존하게 된다.
   */
  excludeIds?: readonly number[]
  /**
   * 📍 2026-10-13 (대표 — 위치를 정하면 맨 위가 그 지역에서 가까운 이용권, 시안 확정 "1,2 섞어서"):
   *   격자에 맞춘 좌표(`parseNearKey`). 있으면 정렬의 **앞**을 거리가 차지한다 — `nearOrderSql`.
   *   ⚠️ 수동 섹션에는 안 닿는다(이 함수는 규칙 섹션만 푼다) — 어드민이 직접 고른 것이 이긴다.
   */
  near?: NearPoint | null
  /**
   * ⚡ 2026-10-15 (대표 *"첫 접속 시 2~3배 느려 · 이런 이용권은 어떠세요? 도 너무 늦게 떠"*):
   *   **위 섹션들 몫만큼 더 받는다.** 라우트가 규칙 섹션을 **동시에** 묻기 위해서다 — 종전엔 섹션마다
   *   "위에서 쓴 상품"이 정해진 뒤에야 다음 질의를 보냈다(직렬). D1 이 미국 동부(ENAM)라 한국 콜로에서
   *   질의 하나가 왕복 ~170ms 이고, 그 직렬 사슬이 홈 HTML 의 첫 바이트를 그만큼 붙잡았다.
   *   여기서 `limit + overfetch` 를 받아 두면 라우트가 위 섹션이 가져간 것을 빼고 앞에서 `limit` 개를
   *   자른다 — 위 섹션들이 가져갈 수 있는 수가 최대 `overfetch` 라서 **직렬과 같은 결과**다
   *   (정렬이 결정적이어야 성립하므로 맨 끝에 `p.id DESC` 동률 깨기를 둔다).
   */
  overfetch?: number
  /** 인기 가중치 — 라우트가 한 번 읽어 여러 섹션에 나눠 준다(섹션마다 같은 행을 묻지 않게). */
  weights?: Promise<{ sold: number; review: number; view: number }>
}

/** 동시 질의 결과에서 이미 쓴 상품을 빼고 앞에서 `limit` 개 — 직렬로 물었을 때와 같은 목록. */
export function takeUnclaimed<T extends { id?: unknown }>(rows: readonly T[], claimed: ReadonlySet<number>, limit: number): T[] {
  const out: T[] = []
  for (const r of rows) {
    if (out.length >= limit) break
    const id = r.id
    if (typeof id === 'number' && claimed.has(id)) continue
    out.push(r)
  }
  return out
}

/**
 * 📍 위치 정렬 앞부분. 반환값은 `ORDER BY` 의 **머리**이고, 원래 정렬(인기·최신)은 그 뒤 동률 깨기로 남는다.
 *
 * 세 단:
 *   0 = 반경(`NEAR_RADIUS_KM`) 안 — **그 안에서는 실매장 먼저**, 그다음 가까운 순
 *   1 = 반경 밖 — **순수 거리순**(반경을 넓혀 채운다). 여기서 실매장을 먼저 두면 165km 떨어진
 *       실매장이 동네 데모 위에 선다(라이브 실측: 동탄에서 전주·서울 방배가 첫 두 칸이었다).
 *   2 = 좌표 없음 — 맨 뒤, 데모 후순위 규칙 그대로
 *
 * 거리는 제곱 거리(정렬만 하므로 sqrt 불필요). 경도는 위도에 따라 줄어들므로 cos(위도)로 보정한다
 * — 안 하면 한국(위도 37°)에서 동서 거리를 25% 부풀려 계산한다.
 * 좌표는 `parseNearKey` 를 지난 **숫자만** 들어오므로 인라인해도 인젝션이 불가능하다(피드 near 와 같은 방식).
 */
export function nearOrderSql(near: NearPoint, demoFlagSql: string): string {
  const lat = Number(near.lat), lng = Number(near.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return ''
  const cosL = Math.cos((lat * Math.PI) / 180).toFixed(6)
  const r2 = ((NEAR_RADIUS_KM / 111.32) ** 2).toFixed(8)
  const has = `(p.restaurant_lat IS NOT NULL AND p.restaurant_lng IS NOT NULL AND p.restaurant_lat != 0)`
  const d2 = `((p.restaurant_lat-(${lat}))*(p.restaurant_lat-(${lat})) + ((p.restaurant_lng-(${lng}))*${cosL})*((p.restaurant_lng-(${lng}))*${cosL}))`
  const tier = `(CASE WHEN NOT ${has} THEN 2 WHEN ${d2} <= ${r2} THEN 0 ELSE 1 END)`
  return `${tier}, (CASE WHEN ${tier} = 1 THEN 0 ELSE ${demoFlagSql} END), (CASE WHEN ${has} THEN ${d2} END), `
}

/**
 * 규칙 하나를 실행해 상품 배열을 반환. `manual` 이면 빈 배열(호출부가 section_products 를 쓴다).
 * 실패는 빈 배열로 흡수한다 — 섹션 하나가 홈 전체를 죽이면 안 된다.
 */
export async function resolveSectionProducts(
  env: Env,
  q: SectionRuleQuery,
): Promise<Record<string, unknown>[]> {
  const source = normalizeSectionSource(q.source)
  if (source === 'manual') return []

  const rule = RULES[source]
  if (!rule) return []

  const limit = clampSectionLimit(q.limit)
  // 정수·0~60 으로만 — SQL 에 인라인되는 값이다.
  const overfetch = Number.isFinite(q.overfetch) ? Math.min(60, Math.max(0, Math.floor(q.overfetch as number))) : 0

  // 카테고리 지정은 화이트리스트 안에서만 — 아니면 전체 이용권으로 폴백(빈 줄보다 낫다).
  const wanted = (q.sourceValue || '').trim()
  const picked: readonly string[] =
    source === 'category' && (VOUCHER_CATEGORIES as readonly string[]).includes(wanted)
      ? [wanted]
      : VOUCHER_CATEGORIES
  // 🏠 2026-12-24 (대표 "지금 인기 이용권도 3개만 있네?"): 홈에 안 띄우는 생활 이용권을 **질의에서** 뺀다.
  //   종전엔 화면만 걸러서 네 자리 중 생활이 차지한 만큼 빈칸이 남았다(동탄: 4개가 2개·3개로 보였다).
  const cats = picked.filter((c) => !HOME_HIDDEN_CATEGORIES.has(c))
  if (cats.length === 0) return []

  try {
    // 🧱 후보 조건은 **한 번 만들어** 본문과 정규화 분모에 똑같이 쓴다 — 베끼면 갈린다.
    const catsIn = cats.map(() => '?').join(',')
    const conds = async (a: 'p' | 'p2') => `${a}.category IN (${catsIn})
        AND ${a}.is_active = 1
        AND ${a}.group_buy_status = 'active'
        AND ${consumerVisibleProductSql(a)}
        AND ${approvedSellerProductSql(a)}
        ${(rule.where ?? '').replaceAll('p.', `${a}.`)}${await mainScopeFor(env.DB, 'products', a)}`
    // 🖼️ 위 섹션이 이미 쓴 상품은 이 줄에서 뺀다. 자리는 다음 후보가 자동으로 메운다
    //   (LIMIT 은 그대로라 섹션 길이가 줄지 않는다).
    const excl = [...new Set(q.excludeIds ?? [])].filter((n) => Number.isFinite(n))
    const exclSql = excl.length > 0 ? ` AND p.id NOT IN (${excl.map(() => '?').join(',')})` : ''
    const whereMain = (await conds('p')) + exclSql

    // 🏆 인기순만 정규화 분모가 필요하다(다른 정렬은 단일 컬럼이라 분모가 무의미).
    //   분모는 CROSS JOIN 한 번 — 신호마다 서브쿼리를 두면 같은 스캔을 세 번 한다.
    let joinSql = ''
    let orderSql = rule.order
    const binds: (string | number)[] = [...cats]
    if (source === 'popular') {
      const w = await (q.weights ?? resolvePopularWeights(env.DB))
      joinSql = `CROSS JOIN (
        SELECT MAX(COALESCE(p2.sold_count,0)) ms, MAX(COALESCE(p2.review_count,0)) mr, MAX(COALESCE(p2.view_count,0)) mv
        FROM products p2 WHERE ${await conds('p2')}
      ) mx`
      orderSql = `${popularScoreSql(w)} DESC, p.created_at DESC`
      binds.push(...cats) // 분모 서브쿼리 몫
    }

    // ⚠️ 바인드 위치: SQL 에서 `?` 는 [joinSql(cats)] → [whereMain(cats … excl)] 순으로 나온다.
    //   앞 두 묶음은 같은 `cats` 라 순서가 무의미하지만 **excl 은 반드시 마지막**이어야 맞는다.
    binds.push(...excl)

    // 📍 위치가 있으면 거리 정렬이 앞을 차지하고, 원래 정렬은 동률 깨기로 남는다.
    const demoFlag = `(CASE WHEN ${demoSlugSql('p')} THEN 1 ELSE 0 END)`
    const head = q.near ? nearOrderSql(q.near, demoFlag) : ''
    const rows = await env.DB.prepare(`
      SELECT ${CARD_COLS}
      FROM products p
      ${joinSql}
      WHERE ${whereMain}
      ORDER BY ${head || `${demoFlag}, `}${orderSql}, p.id DESC
      LIMIT ${limit + overfetch}
    `).bind(...binds).all<Record<string, unknown>>()
    return rows.results ?? []
  } catch {
    // 컬럼 부재·테이블 부재 등 — 그 줄만 비고 홈은 계속 그려진다.
    return []
  }
}
