/**
 * 🖼️ 2026-07-21 (대표 "남은 이상적인 것까지 하자"): 데모 상품 이미지 자가치유 cron — 2스테이지.
 *
 *   ① 재조정(recondition, 버전 게이트): **모든** 기존 데모(동네딜+숙소)를 "현재 컨디션"으로 한 번씩
 *      맞춘다 — 카카오 대표(메인)사진을 커버로 + 3~5장 갤러리. 블로그 시드 버전(BLOG_SEED_VERSION)과
 *      동일 철학: meta `demo_cond_v` 가 현재 버전(DEMO_COND_V)과 다르면 재처리 → 처리 후 마킹 → 수렴.
 *      배경: 사진 3~5장 + og:image 대표사진 파이프라인 이전에 시드된 데모는 (a) 갤러리가 아예 없거나
 *      (b) 갤러리는 있어도 커버가 옛 네이버 웹검색 결과(대표사진 아님)라, 버전 bump 로 일괄 재적용한다.
 *   ② 이관(rehost): 재조정으로 들어온 외부 CDN URL(카카오/네이버)을 우리 R2(/api/media/…)로 옮겨 영구화
 *      (원본 삭제/핫링크 차단 면역). 옮긴 뒤엔 cfImage(zone 리사이저)가 same-origin 리사이즈.
 *
 * 설계(예산 보호가 1원칙 — hourly 슬롯은 다른 cron 과 서브리퀘스트 예산을 공유):
 *   - 재조정 회당 상품 3개(외부 fetch ≈ 카카오 og 1 + 네이버 1~2 = 상품당 ~3) · 이관 회당 2개.
 *   - 멱등/수렴: 재조정=`demo_cond_v` 마커, 이관=`img_rehost_done` 마커. 시도 카운터 ≥3 이면 포기 마킹
 *     (깨진 원본이 큐를 점유하지 못하게 — 기존 표시 유지라 다운사이드 0).
 *   - 완전 fail-soft: 개별 실패는 다음 시간 재시도, cron 자체는 절대 throw 안 함(safeCron 래핑).
 *   - 규모가 크면 시간당 소량이라 며칠에 걸쳐 수렴(어드민 무개입) — 즉시 전체는 별도 수동 트리거 가능.
 */
import { demoSrcSql, hideDemoStores } from '../utils/demo-store-alias'
import type { Env } from '../types/env'
import { replaceGalleryUrl, repairGalleryCover } from '../utils/gallery-cover-sync'
import { rehostImageToR2, isExternalImageUrl } from '../utils/rehost-image'
import { hotlinkBlockedSql, isHotlinkBlockedUrl } from '../../shared/hotlink-blocked-hosts'
import { getSupplyMeta, setSupplyMeta, ensureSupplyMetaTable } from '../utils/product-supply-meta'
import { fetchDemoPhotos, collectJudgedDemoPhotos, isBlockedPhotoUrl, blockedPhotoSql, isSearchDerivedPhoto, DEMO_MIN_PHOTOS } from '../utils/demo-photo-set'
import { demoPhotoJudgeOn } from '../utils/demo-photo-judge'
import { fetchKakaoUsablePhotoCount } from '../utils/kakao-place-photos'
import { swapDemoStore } from './demo-store-swap'

// 🏷️ 데모 이미지 컨디션 버전 — bump 하면 전 데모가 한 번씩 재적용된다(대표사진 + 3~5장).
//   v2 = 카카오 og 대표사진 커버 + 3~5장(2026-07-21).
//   v3 = + 네이버 지도(플레이스) 대표사진 커버 폴백(카카오 사진 없는 매장, 2026-07-21 대표 지시).
// 🔴 2026-08-08 (대표 "사진 출처를 모두 가장 이상적으로 해주고 모두 수정 및 적용") — '3' → '4'.
//   버전을 올리면 **기존 데모 전량이 재조정 대상**이 된다(meta demo_cond_v ≠ 현재값 → 재처리 후 마킹 → 수렴).
//   그래야 새 사진 규칙(언론사/스톡 하드배제 + 업종·지역 일반검색 폴백 제거, demo-photo-set.ts)이
//   **신규분뿐 아니라 이미 박힌 332장에도** 적용된다. 안 올리면 새 규칙은 앞으로 만들 데모에만 걸린다.
// 🔴 2026-08-17 UX 전수검사 — '4' → '5'. **v4 가 놓친 실사고**: 라이브 /stays 첫 화면에 연합뉴스
//   워터마크 사진(demo-stay-80, id 2791 — 즉시 어드민 비활성화 조치함). v4 규칙이 못 잡은 이유 3가지,
//   전부 이 파일에서 수리:
//   ① 그 사진은 08-08 이전에 이미 R2(/api/media/…)로 **이관(세탁)**돼 언론사 호스트 차단이 URL 로
//      못 잡는다 → demo-stay 는 keepOld(옛 커버 유지) 경로를 **없앤다**(아래 주석).
//   ② keepOld 가 isBlockedPhotoUrl 을 검사 안 해 외부 언론사 커버도 "로드만 되면" 살아남았다.
//   ③ 이관 경로가 차단 URL 을 검사 안 해 언론사 사진을 R2 로 계속 세탁할 수 있었다.
// 🔴 2026-10-25 (대표 "블로그에서 사진 발췌해서 의미없는 것도" · "최소 3장 이상이 영구적으로 안 지켜져") — '5' → '6'.
//   사진 출처를 **지도에 등록된 업체 사진뿐**으로 바꿨다(이미지검색·블로그 제거, demo-photo-set.ts).
//   버전을 올려야 이미 박힌 블로그 사진까지 걷어낸다. 그리고 3장 미만이면 **숨기지 않고**(대표 확정)
//   `demo_photo_retry_after` 로 주기적으로 다시 시도한다 — 종전엔 1장만 구해져도 버전 마킹으로 끝나서
//   "최소 3장" 이 한 번도 강제된 적이 없었다.
// 🏪 2026-10-26 (대표 "업체가 올린 사진이 가장 좋잖아" · "기존 데모 전체에 다 적용") — '6' → '7'.
//   출처를 **업체가 올린 사진**(네이버 업체사진 탭 → 카카오 매장주·제휴사 사진)으로 좁혔다. 종전 1순위였던
//   카카오 og:image 는 Cloudflare 에서 403 이라 라이브 수집이 0장이었다(재시도해도 3장이 안 찼던 원인).
//   같은 커밋에서 사진이 없어 내려간 데모(`demo_hidden_no_photo=1`)도 재시도 대상에 넣었다 — 종전 쿼리는
//   노출 중인 행만 골라 "자동 복귀" 분기가 한 번도 돌 수 없었다. 표식 없는 비노출 행(사람이 내린 것)은 그대로.
export const DEMO_COND_V = '8'
// 🤖 2026-10-27 (대표 "매장주 제공 사진이 있는 매장만 · 연관되게" → "AI로 사진 판정" · "숨기고 자동 교체"):
//   AI 판정 모드(ANTHROPIC_API_KEY 있을 때)의 버전. 키를 넣는 순간 모든 데모가 '9' 기준으로 다시 검사된다
//   — 매장주 사진만 받고 AI 가 통과시킨 것만 쓰며, 3장이 안 되면 다른 실제 매장으로 옮기거나 숨긴다.
//   키가 없으면 '8' 그대로라 아무것도 바뀌지 않는다(키 없이 켜면 판정 전부 실패 → 데모 전멸).
export const DEMO_COND_V_JUDGED = '9'
export function demoCondV(env: Env): string {
  return demoPhotoJudgeOn(env) ? DEMO_COND_V_JUDGED : DEMO_COND_V
}
/** 3장 미만·사진 확보 실패 데모를 다시 시도하기까지의 간격(일). */
const PHOTO_RETRY_DAYS = 3

const RECONDITION_PER_RUN = 3
/** 매장 교체(다른 실제 매장으로 옮기기)는 외부 요청이 많아 회차당 1건만. */
const SWAP_PER_RUN = 1
const COALESCE_ACTIVE = (v: number | null) => (v ?? 1) === 1
const REHOST_PER_RUN = 2
const MAX_IMAGES_PER_PRODUCT = 5
const MAX_TRIES = 3

interface CandidateRow { id: number; slug: string; image_url: string | null; images: string | null; restaurant_name: string | null; restaurant_address: string | null }

function parseJsonArr(raw: string | null): string[] {
  if (!raw) return []
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((u): u is string => typeof u === 'string' && !!u) : [] } catch { return [] }
}
/**
 * ☁️ 2026-07-21 (대표 스샷 — "커버 294개 중 R2 1 · 외부 293"): 외부 커버를 **즉시 대량** R2 이관.
 *   cron 은 시간당 2개라 293개면 수일 → 어드민 온디맨드로 청크 이관(각 요청 = 새 서브리퀘스트 예산).
 *   커버 + 갤러리 외부 URL 을 R2(/api/media)로 옮기고 products.image_url/images 갱신. remaining 반환.
 *   fail-soft. MEDIA_BUCKET 없으면 0(호출측이 배너로 안내).
 */
export async function rehostDemoImagesBulk(env: Env, perRun = 8): Promise<{ rehosted: number; images: number; failed: number; remaining: number; bucketBound: boolean }> {
  const DB = env.DB
  const bucketEnv = env as unknown as { MEDIA_BUCKET?: R2Bucket }
  const bucketBound = !!bucketEnv.MEDIA_BUCKET
  await ensureSupplyMetaTable(DB)
  // 이관 대상 = 외부 커버 데모 중 아직 '이관 불가(rehost_skip)' 로 마킹 안 된 것. skip 마킹으로 수렴.
  const WHERE = `slug LIKE 'demo-%' AND COALESCE(is_active,1)=1
        AND image_url LIKE 'http%' AND image_url NOT LIKE '%media.ur-team.com%' AND image_url NOT LIKE '%picsum.photos%'
        AND id NOT IN (SELECT product_id FROM product_supply_meta WHERE key='rehost_skip' AND value='1')`
  const countExternal = async () => {
    const r = await DB.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${WHERE}`)
      .first<{ n: number }>().catch(() => ({ n: 0 }))
    return Number(r?.n ?? 0)
  }
  if (!bucketBound) return { rehosted: 0, images: 0, failed: 0, remaining: await countExternal(), bucketBound }
  const { results } = await DB.prepare(
    `SELECT id, slug, image_url, images FROM products WHERE ${WHERE} ORDER BY id LIMIT ?`
  ).bind(Math.max(1, Math.min(8, perRun))).all<{ id: number; slug: string; image_url: string | null; images: string | null }>()
    .catch(() => ({ results: [] as { id: number; slug: string; image_url: string | null; images: string | null }[] }))
  let rehosted = 0, failed = 0
  // ⚡ 속도: 커버 fetch 를 **병렬**로(요청당 최대 16개 동시) — 순차면 상품수×느린CDN(최대 10s)라 오래
  //   걸리던 것을 max(개별시간)≈10s 로 단축. 커버 1장만 이관(갤러리는 시간당 cron 점진). fetch 병렬 →
  //   DB 반영 순차(D1 트랜잭션 안전). 라운드당 소요 ≈ 가장 느린 커버 1개 시간이라 라운드 수↓·체감 속도↑.
  const fetched = await Promise.all((results || []).map(async (row) => {
    if (!isExternalImageUrl(row.image_url)) return { row, hosted: null as string | null }
    // 🚫 2026-08-17: 차단 출처(언론사/스톡)는 **이관하지 않는다** — R2 로 옮기는 순간 URL 이 세탁돼
    //   차단 목록이 영영 못 잡는다(연합뉴스 사진이 정확히 이 경로로 라이브에 박제됐다).
    //   교체/비활성은 recondition(v5)이 담당 — 여기선 세탁만 막는다.
    if (isBlockedPhotoUrl(row.image_url || '')) return { row, hosted: null as string | null }
    const hosted = await rehostImageToR2(bucketEnv, row.image_url, 'demo-bulk-rehost').catch(() => null)
    return { row, hosted }
  }))
  for (const { row, hosted } of fetched) {
    if (hosted) {
      // 🖼️ 2026-09-03 (대표 신고 — "사진 1장인데 여러 장인 것처럼"): 커버만 새 주소로 바꾸면
      //   `images[0]`(= 저장 시점의 커버)이 옛 외부 주소로 남아 **같은 사진이 두 칸**이 된다.
      //   R2 키가 랜덤 UUID 라 표시 쪽에선 사본임을 알 길이 없으므로 **여기서 같이 쓴다**.
      const nextImages = replaceGalleryUrl(row.images, row.image_url, hosted)
      if (nextImages) {
        await DB.prepare(`UPDATE products SET image_url = ?, images = ?, updated_at = datetime('now') WHERE id = ?`)
          .bind(hosted, nextImages, row.id).run().catch(() => {})
      } else {
        await DB.prepare(`UPDATE products SET image_url = ?, updated_at = datetime('now') WHERE id = ?`)
          .bind(hosted, row.id).run().catch(() => {})
      }
      rehosted++
    } else {
      // 커버 이관 실패(도달불가/삭제/차단) — 원본 URL 은 **유지**(비파괴: 전송 실패일 수도 있는 매장
      //   대표사진을 picsum 랜덤으로 덮지 않는다). 'rehost_skip' 마킹으로 이 라운드 큐에서 제외 →
      //   remaining 감소로 수렴. 실제 깨진 커버는 heal(재획득)/recondition 파이프라인이 별도로 되살림.
      await setSupplyMeta(DB, row.id, { rehost_skip: '1' })
      failed++
    }
  }
  return { rehosted, images: rehosted, failed, remaining: await countExternal(), bucketBound }
}

/**
 * 🩹 이미 어긋난 행 정리 — 커버는 R2 인데 갤러리 첫 칸이 옛 외부 주소인 상품.
 *
 * 위 이관이 오래 **커버만** 바꿔 온 탓에 라이브 활성 이용권 100개 중 99개가 이 상태였다
 * (2026-09-03 실측). 그 행들은 이관 큐에서 이미 빠져 있어(`image_url LIKE 'http%'` 조건)
 * 위 함수가 다시 훑지 않으므로, 되돌리는 일은 이 패스가 맡는다.
 *
 * 네트워크를 쓰지 않는다 — 주소만 맞추므로 라운드당 넉넉히 처리해도 싸다.
 */
export async function repairGalleryCoverDrift(env: Env, perRun = 40): Promise<{ scanned: number; fixed: number; remaining: number }> {
  const DB = env.DB
  // 커버가 우리 저장소(`/api/media` 또는 media.ur-team.com)인데 **갤러리 첫 칸이 외부 주소**인 행.
  //
  // 🩸 2026-09-03 라이브 실측 — 첫 판은 조건이 `images LIKE '%http%'` 였고 **수렴하지 않는다**:
  //   갤러리는 3~5장이라 첫 칸을 고쳐도 뒤쪽 사진이 외부 주소로 남아 그 행이 **후보 집합에 계속
  //   머문다**. `ORDER BY id LIMIT 40` 창의 앞자리를 그렇게 고쳐진 행들이 하나씩 채워 가고,
  //   40개를 넘기는 순간 **창이 통째로 no-op 이 되어 뒤쪽 행은 영영 안 보인다**
  //   (실측: 후보 219 중 진짜 드리프트 205, 이미 붙박이 14 — 그중 3개가 이미 창 안에 있었다).
  //   에러도 경고도 없이 `galleryFixed=0` 만 찍히므로 "할 일이 없다"와 구분되지 않는다.
  //   ⇒ **고칠 행만** 고른다. 그러면 남은 수가 곧 진짜 남은 드리프트이고 0 으로 수렴한다.
  const WHERE = `COALESCE(is_active,1)=1
        AND (image_url LIKE '/api/media/%' OR image_url LIKE '%media.ur-team.com/%')
        AND json_valid(images)
        AND json_extract(images, '$[0]') LIKE 'http%'`
  const { results } = await DB.prepare(
    `SELECT id, image_url, images FROM products WHERE ${WHERE} ORDER BY id LIMIT ?`
  ).bind(Math.max(1, Math.min(200, perRun))).all<{ id: number; image_url: string | null; images: string | null }>()
    .catch(() => ({ results: [] as { id: number; image_url: string | null; images: string | null }[] }))
  let fixed = 0
  for (const row of results || []) {
    const next = repairGalleryCover(row.images, row.image_url)
    if (!next) continue
    // 🔎 시도가 아니라 **실제로 쓴 것**만 센다 — 첫 판은 시도를 세는 바람에 하트비트가
    //   `galleryFixed=40` 이라고 말해도 그게 40건 성공을 뜻하는지 알 수 없었다.
    const res = await DB.prepare(`UPDATE products SET images = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(next, row.id).run().catch(() => null)
    if ((res?.meta?.changes || 0) > 0) fixed++
  }
  const rem = await DB.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${WHERE}`)
    .first<{ n: number }>().catch(() => ({ n: 0 }))
  return { scanned: (results || []).length, fixed, remaining: Number(rem?.n ?? 0) }
}

/** 다음 재시도 시각 — D1 `datetime('now')` 와 같은 모양(UTC, 'YYYY-MM-DD HH:MM:SS')이라 문자열 비교가 된다. */
export function retryAt(now = Date.now(), days = PHOTO_RETRY_DAYS): string {
  return new Date(now + days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ')
}

function isPlaceholderUrl(u: string | null | undefined): boolean {
  return !u || /picsum\.photos/.test(u)
}

/**
 * ① 재조정 — 버전 마커(demo_cond_v)가 현재와 다른 데모를 현재 컨디션으로 맞춘다.
 *   커버 = 카카오 대표(og)사진(placeUrl 있을 때, imgs[0]) · 갤러리 = 3~5장. 성공 시 rehost 재큐잉.
 */
export async function reconditionDemos(env: Env, perRun = RECONDITION_PER_RUN): Promise<{ reconditioned: number; skipped: number; swapped?: number }> {
  const DB = env.DB
  const out = { reconditioned: 0, skipped: 0, hiddenNoPhoto: 0, revived: 0, swapped: 0 }
  const judgeOn = demoPhotoJudgeOn(env)
  const COND_V = demoCondV(env)
  const { results } = await DB.prepare(
    `SELECT p.id, p.slug, p.name, p.price, p.is_active, p.category, p.image_url, p.images, ${demoSrcSql('restaurant_name')} AS restaurant_name, ${demoSrcSql('restaurant_address')} AS restaurant_address, p.restaurant_phone, p.restaurant_lat, p.restaurant_lng
       FROM products p
      WHERE p.slug LIKE 'demo-%'
        AND (COALESCE(p.is_active, 1) = 1 OR EXISTS (
          SELECT 1 FROM product_supply_meta h
           WHERE h.product_id = p.id AND h.key = 'demo_hidden_no_photo' AND h.value = '1'
        ))
        AND p.restaurant_name IS NOT NULL
        AND (NOT EXISTS (
          SELECT 1 FROM product_supply_meta m
           WHERE m.product_id = p.id AND m.key = 'demo_cond_v' AND m.value = ?
        ) OR EXISTS (
          SELECT 1 FROM product_supply_meta r
           WHERE r.product_id = p.id AND r.key = 'demo_photo_retry_after'
             AND r.value <> '' AND r.value <= datetime('now')
        ))
      ORDER BY CASE WHEN ${blockedPhotoSql('p.image_url')} THEN 0 ELSE 1 END, p.id
      LIMIT ?`
  ).bind(COND_V, Math.max(1, perRun)).all<{ id: number; slug: string; name: string; price: number | null; is_active: number | null; category: string | null; image_url: string | null; images: string | null; restaurant_name: string; restaurant_address: string | null; restaurant_phone: string | null; restaurant_lat: number | null; restaurant_lng: number | null }>()
    .catch(() => ({ results: [] as { id: number; slug: string; name: string; price: number | null; is_active: number | null; category: string | null; image_url: string | null; images: string | null; restaurant_name: string; restaurant_address: string | null; restaurant_phone: string | null; restaurant_lat: number | null; restaurant_lng: number | null }[] }))
  const rows = results || []
  if (rows.length === 0) return out
  const metaMap = await getSupplyMeta(DB, rows.map((r) => r.id)).catch(() => new Map<number, Record<string, string>>())
  // 📞 2026-07-21 (대표 "다 넣어줘 — 모두 다"): 기존 데모 전화·실업종 백필용 — 카카오 키워드 조회.
  //   admin-stays 시드와 동일한 dynamic-import 패턴(순환은 둘 다 lazy 라 무해).
  const { kakaoPlaceLookup } = await import('../../features/admin/api/admin-products.routes').catch(() => ({ kakaoPlaceLookup: null as unknown as null }))

  for (const row of rows) {
    const meta = metaMap.get(row.id) || {}
    // 🔢 2026-08-17: 시도 카운터는 **버전별**로 센다(demo_cond_try_v ≠ 현재버전이면 0 부터).
    //   안 그러면 v4 에서 3회 소진된 행이 v5 에 들어오자마자 처리 없이 버전-마킹돼, 버전을 올린
    //   의미(전량 재점검)가 정확히 문제 행들에서 무효가 된다.
    // ♻️ 2026-10-25: 재시도 회차(버전은 이미 맞고 retry_after 가 도래)면 0 부터 — 안 그러면 한 번 소진된 행이 영영 다시 안 돈다.
    const retryPass = meta.demo_cond_v === COND_V
    const tries = !retryPass && meta.demo_cond_try_v === COND_V ? Number(meta.demo_cond_tries || 0) : 0
    if (tries >= MAX_TRIES) {
      // 반복 실패(매칭/사진 확보 불가) — 현재 상태 유지하고 버전만 마킹(큐에서 제외, 수렴).
      // 🚫 2026-08-17: 단, 커버가 차단 출처(언론사/스톡)로 판정되면 유지가 아니라 **내린다**(가역
      //   is_active=0). "없는 것보다 틀린 게 나쁘다" — 저작권 사진을 3회 실패했다고 남겨둘 수는 없다.
      if (isBlockedPhotoUrl(row.image_url || '')) {
        await DB.prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`)
          .bind(row.id).run().catch(() => {})
        await setSupplyMeta(DB, row.id, { demo_hidden_no_photo: '1' }).catch(() => {})
        out.hiddenNoPhoto++
      }
      // ♻️ 포기가 아니라 **나중에 다시** — 3장을 영구적으로 지키려면 끝내 멈추면 안 된다.
      await setSupplyMeta(DB, row.id, { demo_cond_v: COND_V, demo_cond_tries: '0', demo_photo_retry_after: retryAt() }).catch(() => {})
      out.skipped++
      continue
    }
    const placeUrl = meta.kakao_place_url || null
    const photoOpts = {
      placeId: placeUrl,                  // 있으면 imgs[0] = 카카오 대표(og)사진 — 커버 교체 grounding
      nameQuery: row.restaurant_name,     // 실매장명 — 네이버 지도 대표사진 + 스코어링 grounding
      address: row.restaurant_address,    // 네이버 지도 대표사진 검색 정확도(동명 매장 구분)
      count: 3 + Math.floor(Math.random() * 3), naverBizPhotos: parseJsonArr(meta.naver_biz_photos || null),  // 브라우저 수집분 1순위
      category: row.category,             // 분류 사진 태그(식사=음식 먼저)
    }
    // 🤖 2026-10-27 AI 판정 모드 — 매장주 사진 중 AI 가 통과시킨 것만. 판정을 못 했으면(모른다) 아무것도
    //   바꾸지 않고 다음에 다시. 확정적으로 3장 미만이면 다른 실제 매장으로 옮기고, 못 찾으면 숨긴다(가역).
    let imgs: string[] | null = null
    if (judgeOn && !row.slug.startsWith('demo-linkshop-')) {
      const judged = await collectJudgedDemoPhotos(env, photoOpts).catch(() => ({ photos: [] as string[], known: false }))
      if (!judged.known) {
        await setSupplyMeta(DB, row.id, retryPass
          ? { demo_photo_retry_after: retryAt() }
          : { demo_cond_tries: String(tries + 1), demo_cond_try_v: COND_V }).catch(() => {})
        out.skipped++
        continue
      }
      if (judged.photos.length < DEMO_MIN_PHOTOS) {
        const swapped = row.slug.startsWith('demo-deal-') && out.swapped < SWAP_PER_RUN
          && await swapDemoStore(env, row, meta, COND_V).catch(() => false)
        if (swapped) { out.swapped++; continue }
        if (COALESCE_ACTIVE(row.is_active)) {
          await DB.prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`).bind(row.id).run().catch(() => {})
          out.hiddenNoPhoto++
        }
        await setSupplyMeta(DB, row.id, { demo_hidden_no_photo: '1', demo_cond_v: COND_V, demo_photo_retry_after: retryAt() }).catch(() => {})
        continue
      }
      imgs = judged.photos
    }
    imgs ??= await fetchDemoPhotos(env, photoOpts).catch(() => [] as string[])
    // 🔁 2026-10-27 (대표 "그 방식으로 진행") — 동네딜 데모가 3장을 못 채웠고, 카카오가 **그 매장에 쓸 수 있는 사진이
    //   3장 미만이라고 확인해 줄 때만**(응답을 못 받으면 아래 종전 경로) 다른 실제 매장으로 옮긴다. 회차당 1건.
    //   옮길 곳을 못 찾으면 숨기고(가역) 나중에 다시 — 3장 미만 데모를 매대에 두지 않는다.
    if (!judgeOn && row.slug.startsWith('demo-deal-') && imgs.length < DEMO_MIN_PHOTOS) {
      const usable = await fetchKakaoUsablePhotoCount(placeUrl, row.category).catch(() => null)
      if (usable != null && usable < DEMO_MIN_PHOTOS) {
        const swapped = out.swapped < SWAP_PER_RUN
          && await swapDemoStore(env, row, meta, COND_V).catch(() => false)
        if (swapped) { out.swapped++; continue }
        if (COALESCE_ACTIVE(row.is_active)) {
          await DB.prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`).bind(row.id).run().catch(() => {})
          out.hiddenNoPhoto++
        }
        await setSupplyMeta(DB, row.id, { demo_hidden_no_photo: '1', demo_cond_v: COND_V, demo_photo_retry_after: retryAt() }).catch(() => {})
        continue
      }
    }
    if (imgs.length === 0) {
      // 🚫 2026-08-08 (대표 "사진이 아예 없으면 그 데모 이용권은 안올려져야지. 자체가"):
      //   근거 있는 사진(카카오/네이버 지도 대표사진·매장명 매칭)을 못 구했으면 **매대에서 내린다.**
      //   사진 없는 상품을 목록에 두는 건 나쁜 사진을 두는 것과 같은 종류의 거짓말이다.
      //   ⚠️ 삭제가 아니라 `is_active=0` — 다음 회차에 사진이 잡히면 아래에서 자동 복귀한다(가역).
      //   현재 커버가 실사진이면(=예전에 확보됨) 내리지 않는다 — 멀쩡한 걸 끌어내리지 않기 위해.
      // 🏨 2026-08-17: demo-stay 는 "실사진처럼 보이는 커버" 예외를 **적용하지 않는다** — 라이브에서
      //   연합뉴스 워터마크 사진이 R2 로 세탁된 채(demo-stay-80) 이 예외로 살아남았다. 세탁된 URL 은
      //   출처 판정이 불가능하므로, 숙소는 **근거(카카오/네이버 지도) 있는 사진을 새로 못 구하면 내린다**
      //   (08-11 demo-linkshop 결정과 동일 논리 — 근거 없는 사진은 없는 것과 같다. 가역 is_active=0).
      const hasUsableCover = !row.slug.startsWith('demo-stay-')
        && !isPlaceholderUrl(row.image_url) && !isBlockedPhotoUrl(row.image_url || '')
      if (!hasUsableCover) {
        await DB.prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`)
          .bind(row.id).run().catch(() => {})
        await setSupplyMeta(DB, row.id, { demo_hidden_no_photo: '1' }).catch(() => {})
        out.hiddenNoPhoto++
      } else {
        // 커버는 남기되 이미지검색·블로그에서 온 갤러리 칸은 걷어낸다(출처를 뺀 사진을 남겨 두지 않는다).
        const kept = parseJsonArr(row.images).filter((u) => !isSearchDerivedPhoto(u))
        if (kept.length !== parseJsonArr(row.images).length) {
          await DB.prepare(`UPDATE products SET images = ?, updated_at = datetime('now') WHERE id = ?`)
            .bind(JSON.stringify(kept.length ? kept : [row.image_url]), row.id).run().catch(() => {})
        }
      }
      // 재시도 회차에서 또 못 구했으면 다음 재시도를 예약(버전은 이미 마킹돼 있다).
      await setSupplyMeta(DB, row.id, retryPass
        ? { demo_photo_retry_after: retryAt() }
        : { demo_cond_tries: String(tries + 1), demo_cond_try_v: COND_V }).catch(() => {})
      continue
    }
    // 📦 2026-08-11 (대표 "모두 진행해" — AB 스윕 §4-c): **쇼핑 데모는 지도 사진으로 못 채운다.**
    //   이 파이프라인의 사진 소스는 카카오/네이버 **지도 대표사진** 하나뿐이라 "그 매장이 맞는가"는
    //   보장하지만 "그 상품이 맞는가"는 보장하지 못한다. 매장 이용권(demo-deal)·숙소(demo-stay)는
    //   매장 사진이 곧 상품이라 맞지만, `demo-linkshop-*` 는 **포장 식품**(참기름 선물세트·쌀조청·
    //   어묵탕 밀키트·갈치)이라 사진이 그 가게 **홀/외관**으로 붙는다 — v4 규칙은 "근거 있는 사진"만
    //   보므로 이걸 **통과시킨다**(규칙이 원리적으로 못 잡는 축).
    //   ⇒ 상품과 무관한 사진은 없는 것과 같다. 위 "사진 0장이면 내린다"와 같은 판단을 적용한다.
    //   ⚠️ `hasUsableCover` 예외를 두지 않는다 — 지금 붙어 있는 커버가 바로 그 매장 사진이라,
    //     "멀쩡한 커버가 있으면 유지"를 적용하면 고쳐지지 않는다.
    //   ⚠️ 삭제가 아니라 `is_active=0` + 같은 마커라 **가역**이다. 상품 사진 소스가 생기거나
    //     이 분기를 지우면 다음 회차에 위 자동 복귀 로직이 되살린다.
    if (row.slug.startsWith('demo-linkshop-')) {
      await DB.prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`)
        .bind(row.id).run().catch(() => {})
      await setSupplyMeta(DB, row.id, { demo_hidden_no_photo: '1', demo_cond_v: COND_V }).catch(() => {})
      out.hiddenNoPhoto++
      continue
    }
    // 커버 결정:
    //   - placeUrl 있음 → imgs[0](카카오 대표사진)로 교체 = "가장 메인이 되는 사진" 확정.
    //   - placeUrl 없음 → 기존 커버가 실사진이고 **실제 로드되면** 유지, placeholder/깨짐이면 imgs[0].
    //   🩹 2026-07-21 전수조사 #4: 기존 커버를 무조건 유지하던 것 → validateImageLoads 로 검증해
    //     깨진/핫링크 커버가 살아남지 않게(감사 지적 — 깨진 커버가 recondition 을 통과하던 구멍).
    // 🚫 2026-08-17: keepOld 는 ① 차단 출처(언론사/스톡) 커버 금지 ② demo-stay 금지 — 숙소의 옛 커버는
    //   7월 이관분(출처 불명·세탁된 언론사 사진 포함)이라 "로드된다"가 근거가 못 된다. 숙소 커버는
    //   항상 이번에 확보한 근거 있는 사진(imgs[0])으로 교체한다.
    // 🔴 2026-10-25: 옛 커버 유지(keepOld) 경로를 없앴다. 옛 커버는 R2 로 이관돼 출처를 알 수 없고,
    //   실제로 블로그 사진이 그 경로로 살아남았다. 이번에 확보한 **업체 등록 사진**으로 항상 교체한다.
    const cover = imgs[0]
    const gallery = Array.from(new Set(imgs)).slice(0, MAX_IMAGES_PER_PRODUCT)
    await DB.prepare(`UPDATE products SET image_url = ?, images = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(cover, JSON.stringify(gallery), row.id).run().catch(() => {})
    // 🏨 숙소: 객실 썸네일도 새 갤러리로 정합(hero=새사진 / 객실=옛사진 불일치 방지). 객실별 로테이션 분배.
    if (row.slug.startsWith('demo-stay-')) {
      const roomRows = await DB.prepare(`SELECT id FROM product_stay_rooms WHERE product_id = ? AND is_active = 1 ORDER BY display_order ASC`)
        .bind(row.id).all<{ id: number }>().catch(() => ({ results: [] as { id: number }[] }))
      let order = 0
      for (const rr of (roomRows.results || [])) {
        const pics = gallery.length ? [gallery[order % gallery.length], ...(gallery.length > 2 ? [gallery[(order + 1) % gallery.length]] : [])] : [cover]
        await DB.prepare(`UPDATE product_stay_rooms SET image_urls = ? WHERE id = ?`)
          .bind(JSON.stringify(pics), rr.id).run().catch(() => {})
        order++
      }
    }
    // 🏷️ 실업종 백필. 업종이 비었고 placeUrl 이 있을 때만, 카카오 키워드로 재조회(전화는 안 가져온다, 2026-12-22 demo-store-alias.ts).
    //   같은 매장 보장: 반환 placeId 가 저장된 place URL 의 id 와 일치할 때만 신뢰(오매칭 방지).
    if (kakaoPlaceLookup && placeUrl && !meta.kakao_category) {
      const storedId = (placeUrl.match(/(\d{6,})/) || [])[1] || null
      const center = row.restaurant_lat != null && row.restaurant_lng != null
        ? { x: String(row.restaurant_lng), y: String(row.restaurant_lat) } : null
      const look = await kakaoPlaceLookup(env as unknown as { KAKAO_REST_API_KEY?: string }, row.restaurant_name, 0, center).catch(() => null)
      if (look && (!storedId || look.placeId === storedId)) {
        if (look.categoryName) {
          await setSupplyMeta(DB, row.id, { kakao_category: look.categoryName }).catch(() => {})
        }
      }
    }
    // ♻️ 2026-08-08: 사진이 없어서 내려갔던 데모가 이번에 사진을 확보했으면 **자동 복귀**.
    //   (사람이 다시 켜 주길 기다리지 않는다 — 그러면 아무도 안 켠다.)
    if (meta.demo_hidden_no_photo === '1') {
      await DB.prepare(`UPDATE products SET is_active = 1, updated_at = datetime('now') WHERE id = ?`)
        .bind(row.id).run().catch(() => {})
      await setSupplyMeta(DB, row.id, { demo_hidden_no_photo: '0' }).catch(() => {})
      out.revived++
    }
    // 버전 마킹(수렴) + rehost 재큐잉(새 외부 URL 을 R2 로 이관하도록 종결 마크 해제).
    //   3장 미만이면 숨기지 않고(대표 확정 2026-10-25) 다시 시도를 예약한다. 채워지면 예약을 지운다.
    await setSupplyMeta(DB, row.id, {
      demo_cond_v: COND_V, img_rehost_done: '0',
      demo_photo_retry_after: gallery.length < DEMO_MIN_PHOTOS ? retryAt() : '',
    }).catch(() => {})
    out.reconditioned++
  }
  return out
}

/** 노출 중인 데모(쇼핑 데모 제외) 중 사진이 DEMO_MIN_PHOTOS 장 미만인 수. 실패는 호출부가 -1 로 남긴다. */
export async function countDemoPhotoShort(env: Env): Promise<number> {
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM products
      WHERE slug LIKE 'demo-%' AND slug NOT LIKE 'demo-linkshop-%'
        AND COALESCE(is_active, 1) = 1
        AND (images IS NULL OR NOT json_valid(images) OR json_array_length(images) < ?)`
  ).bind(DEMO_MIN_PHOTOS).first<{ n: number }>()
  return Number(r?.n ?? 0)
}

export async function handleDemoImageRehost(env: Env): Promise<{ reconditioned: number; migrated: number; images: number; done: number; swapped?: number; galleryFixed?: number; galleryDeduped?: number; photoShort?: number; descWritten?: number; storesHidden?: number; skipped?: string }> {
  const DB = env.DB
  const bucketEnv = env as unknown as { MEDIA_BUCKET?: R2Bucket }
  // 🙈 시범 상품의 실제 상호·번지·전화 가리기(2026-12-22). 다 가리면 SELECT 1회 no-op.
  const storesHidden = await hideDemoStores(DB).catch(() => 0)
  // ① 재조정 — R2 버킷 유무와 무관(외부 URL 저장도 표시엔 유효, ②가 이후 영구화). fail-soft.
  const rc = await reconditionDemos(env).catch(() => ({ reconditioned: 0, skipped: 0, hiddenNoPhoto: 0, revived: 0, swapped: 0 }))
  const result: { reconditioned: number; migrated: number; images: number; done: number; swapped?: number; galleryFixed?: number; galleryDeduped?: number; photoShort?: number; descWritten?: number; storesHidden?: number; skipped?: string } =
    { reconditioned: rc.reconditioned, migrated: 0, images: 0, done: 0 }
  if (storesHidden) result.storesHidden = storesHidden
  if (rc.swapped) result.swapped = rc.swapped  // 🔁 다른 매장으로 옮긴 데모 수(2026-10-27)
  // 🩹 갤러리 첫 칸 정합 — R2 무관(DB 작업)이라 조기반환보다 앞에(아래 두면 바인딩 없는 배포에서 영영 안 돈다).
  const gal = await repairGalleryCoverDrift(env).catch(() => ({ scanned: 0, fixed: 0, remaining: -1 }))
  if (gal.fixed) result.galleryFixed = gal.fixed
  // 📏 2026-10-25: 사진 3장 미만 데모 수를 매 회차 하트비트에 — 아무도 안 세서 "최소 3장" 이 안 지켜졌다.
  result.photoShort = await countDemoPhotoShort(env).catch(() => -1)
  // ✍️ 2026-10-27: AI 상품 구성·가게 소개(`demo-description.ts` — 판정된 사진·이용권 내용만 근거). R2 무관.
  const ds = await (await import('./demo-description')).writeDemoDescriptions(env).catch(() => ({ written: 0, rejected: 0 })); if (ds.written || ds.rejected) result.descWritten = ds.written
  // 🔴 2026-08-31: 여기서 조용히 반환하던 것이 **넉 달간 이관을 통째로 죽여 놨다.**
  //   cron 은 Pages 가 아니라 wrangler.toml 의 Workers 배포에서 도는데 거기에 MEDIA_BUCKET 이
  //   없었다(주석 처리돼 있었다). 그런데 반환값이 `migrated=0 done=0` 이라 하트비트에는
  //   **"할 일이 없었다"와 똑같이** 찍혔다 — ok:true, 에러 0, 큐만 338건에서 안 줄어듦.
  //   ⇒ 못 한 것과 안 해도 됐던 것을 **구분해서** 남긴다. 이 한 글자가 없어서 못 봤다.
  if (!bucketEnv.MEDIA_BUCKET) return { ...result, skipped: 'NO_MEDIA_BUCKET' } // 바인딩 미등록 — 이관 불가
  // 🖼️ 2026-10-12 같은 사진이 다른 주소로 두 장 — 내용(etag)이 같은 갤러리 칸을 접는다(`gallery-etag-dedupe.ts`).
  const { dedupeGalleryByEtag } = await import('./gallery-etag-dedupe')
  const dd = await dedupeGalleryByEtag({ DB, MEDIA_BUCKET: bucketEnv.MEDIA_BUCKET }).catch(() => ({ scanned: 0, fixed: 0 }))
  if (dd.fixed) result.galleryDeduped = dd.fixed

  // ② 이관 + 깨진 사진 자가치유 — 외부 CDN URL → R2, 3회 시도해도 못 옮기는 URL 은 깨진 것으로 판정해 제거.
  const { results } = await DB.prepare(
    `SELECT p.id, p.slug, p.image_url, p.images, ${demoSrcSql('restaurant_name')} AS restaurant_name, ${demoSrcSql('restaurant_address')} AS restaurant_address
       FROM products p
      WHERE (p.slug LIKE 'demo-%' OR ${hotlinkBlockedSql('p.image_url')} OR ${hotlinkBlockedSql('p.images')})
        AND COALESCE(p.is_active, 1) = 1
        AND NOT EXISTS (
          SELECT 1 FROM product_supply_meta m
           WHERE m.product_id = p.id AND m.key = 'img_rehost_done' AND m.value = '1'
        )
      ORDER BY p.id
      LIMIT 20`
  ).bind().all<CandidateRow>().catch(() => ({ results: [] as CandidateRow[] }))
  const rows = results || []
  if (rows.length === 0) return result

  const metaMap = await getSupplyMeta(DB, rows.map((r) => r.id)).catch(() => new Map<number, Record<string, string>>())

  let processed = 0
  for (const row of rows) {
    const gallery = parseJsonArr(row.images)
    // 🏪 2026-09-02 (대표 "모두 다 진행" — 로딩 후속 ③): **실상품**은 핫링크 차단 호스트(리사이즈 자체가 안 되는 곳)만
    //   이관한다 — giftishow 같은 정상 CDN 은 그대로 둔다(그건 cdn-cgi 가 잘 받는다). 데모는 종전대로 외부 전부.
    //   실상품은 **비파괴**: 못 옮겨도 사진을 지우지 않고(lastTry 삭제·heal 재획득은 데모 전용) MAX_TRIES 뒤 종결 마킹만.
    const isDemo = row.slug.startsWith('demo-')
    const externals = [row.image_url, ...gallery].filter((u): u is string => isExternalImageUrl(u) && (isDemo || isHotlinkBlockedUrl(u)))
    // 외부 URL 없음 = 이미 전부 내부/placeholder → 종결 마킹(재스캔 제외, 백로그 수렴).
    if (externals.length === 0) {
      await setSupplyMeta(DB, row.id, { img_rehost_done: '1' }).catch(() => {})
      result.done++
      continue
    }
    if (processed >= REHOST_PER_RUN) continue // 이번 시간 예산 소진 — 다음 시간에
    processed++

    const meta = metaMap.get(row.id) || {}
    const tries = Number(meta.img_rehost_tries || 0)
    const lastTry = isDemo && tries + 1 >= MAX_TRIES  // 이번이 마지막 시도 → 못 옮긴 외부 URL 은 깨진 것으로 판정·제거(데모만)
    const giveUp = !isDemo && tries + 1 >= MAX_TRIES   // 실상품: 지우지 않고 종결 마킹만

    // 외부 URL → R2 이관 매핑(중복 URL 은 1회만 fetch). rehostImageToR2 는 fetch+검증(image/*·크기)
    //   포함이라 성공=성한 사진, 실패=도달불가/비이미지(=깨진 후보).
    const mapping = new Map<string, string>()
    let fetches = 0
    for (const u of externals) {
      if (fetches >= MAX_IMAGES_PER_PRODUCT) break
      if (mapping.has(u)) continue
      // 🚫 2026-08-17: 차단 출처는 이관(세탁) 금지 — mapping 에 안 들어가므로 마지막 시도에서
      //   "깨진 외부"로 판정돼 갤러리에서 제거된다(의도된 경로).
      if (isBlockedPhotoUrl(u)) continue
      fetches++
      const hosted = await rehostImageToR2(bucketEnv, u, isDemo ? 'demo-image-rehost' : 'real-hotlink-rehost', isDemo ? 'uploads/demo' : 'uploads/rehost')
      if (hosted) mapping.set(u, hosted)
    }
    // URL 해석기: 이관 성공→R2, 내부(/api/media)→그대로, 그 외 외부→(마지막 시도면 깨진 것으로 제거).
    const isStillExternalBroken = (u: string) => isExternalImageUrl(u) && !mapping.has(u)
    const resolve = (u: string) => mapping.get(u) || u
    const keep = (u: string) => !(lastTry && isStillExternalBroken(u))  // 마지막 시도: 못 옮긴 외부 제거

    // 커버+갤러리 재구성(순서 보존·중복 제거). 마지막 시도면 깨진 외부는 빠짐.
    const rebuilt: string[] = []
    const seenU = new Set<string>()
    for (const u of [row.image_url, ...gallery]) {
      if (!u) continue
      if (!keep(u)) continue
      const r = resolve(u)
      if (!seenU.has(r)) { seenU.add(r); rebuilt.push(r) }
    }

    let healRefetched = false
    if (isDemo && rebuilt.length === 0 && lastTry) {
      // 🩹 모든 사진이 깨짐(전부 도달불가) → 대표사진을 다시 받아 복구(회당 1회, heal 라운드 캡).
      const rounds = Number(meta.img_heal_rounds || 0)
      if (rounds < 2 && row.restaurant_name) {
        const fresh = await fetchDemoPhotos(env, {
          placeId: meta.kakao_place_url || null,
          nameQuery: row.restaurant_name,
          address: row.restaurant_address,
          count: 3 + Math.floor(Math.random() * 3), naverBizPhotos: parseJsonArr(meta.naver_biz_photos || null),
        }).catch(() => [] as string[])
        if (fresh.length > 0) {
          for (const u of fresh) if (!seenU.has(u)) { seenU.add(u); rebuilt.push(u) }
          healRefetched = true
          // 대표사진을 새로 받았으니 이관-불가 마킹 해제 → 새 외부 URL 이 bulk/cron 이관 큐에 다시 들어감.
          await setSupplyMeta(DB, row.id, { img_heal_rounds: String(rounds + 1), rehost_skip: '0' }).catch(() => {})
        }
      }
    }

    // 커버 = 재구성 첫 장(대표사진 우선순위 보존). 갤러리 = 재구성 전체. 아무것도 없으면 기존 유지(placeholder 방지).
    const newCover = rebuilt[0] ?? row.image_url
    const newImages = rebuilt.length > 0 ? JSON.stringify(rebuilt) : row.images
    const changed = newCover !== row.image_url || newImages !== row.images
    if (changed) {
      await DB.prepare(`UPDATE products SET image_url = ?, images = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(newCover, newImages, row.id).run().catch(() => {})
    }
    // 🏨 숙소 데모: 객실 썸네일 정합 — 깨진 URL 제거 + 이관 매핑 반영(빈배열이면 새 갤러리로 대체).
    if (row.slug.startsWith('demo-stay-') && (mapping.size > 0 || lastTry)) {
      const roomRows = await DB.prepare(`SELECT id, image_urls FROM product_stay_rooms WHERE product_id = ?`)
        .bind(row.id).all<{ id: number; image_urls: string | null }>().catch(() => ({ results: [] as { id: number; image_urls: string | null }[] }))
      let order = 0
      for (const rr of (roomRows.results || [])) {
        const arr = parseJsonArr(rr.image_urls)
        let next = arr.map(resolve).filter(keep)
        if (next.length === 0 && rebuilt.length > 0) {
          // 객실 사진이 전부 깨짐 → 새 갤러리에서 로테이션 분배(시드 규칙 미러).
          next = rebuilt.length ? [rebuilt[order % rebuilt.length], ...(rebuilt.length > 2 ? [rebuilt[(order + 1) % rebuilt.length]] : [])] : []
        }
        next = Array.from(new Set(next))
        if (JSON.stringify(next) !== JSON.stringify(arr) && next.length > 0) {
          await DB.prepare(`UPDATE product_stay_rooms SET image_urls = ? WHERE id = ?`)
            .bind(JSON.stringify(next), rr.id).run().catch(() => {})
        }
        order++
      }
    }
    if (mapping.size > 0) { result.migrated++; result.images += mapping.size }

    // 종결/재시도 판정: 잔여 외부(미이관·미제거) 없으면 종결. heal 재조회했으면 새 외부 URL 이관 위해 계속.
    const remainingExternal = rebuilt.some((u) => isDemo ? isExternalImageUrl(u) : isHotlinkBlockedUrl(u))
    if (!remainingExternal) {
      await setSupplyMeta(DB, row.id, { img_rehost_done: '1' }).catch(() => {})
      result.done++
    } else if ((lastTry && !healRefetched) || giveUp) {
      // 마지막 시도인데 여전히 외부 남음(=깨진 건 이미 제거, 남은 건 이관 실패한 성한 URL) → 종결(다음 순환에서 재시도되게 tries 리셋).
      await setSupplyMeta(DB, row.id, { img_rehost_done: '1' }).catch(() => {})
      result.done++
    } else {
      // heal 재조회했으면 tries 리셋(새 URL 이관 기회), 아니면 +1.
      await setSupplyMeta(DB, row.id, { img_rehost_tries: healRefetched ? '0' : String(tries + 1) }).catch(() => {})
    }
  }

  // ⚡ 커버 대량 자동 수렴 (2026-07-22 대표 "버튼 반복 클릭 없이 다 되게"): 시간당 일정량을 병렬 이관.
  //   skip 마킹 리셋 후 메모리 안전 배치(6, 대용량 3MB 커버도 안전)로 최대 6라운드(~36개/시간) → 며칠 내
  //   도달 가능한 커버 전량 자동 내부화(reachable=영구 수렴). 403 등 항구적 실패만 잔존(heal 이 대표사진
  //   교체로 별도 수렴). 어드민 버튼은 '즉시' 가속용일 뿐, 안 눌러도 크론이 끝냄.
  try {
    await DB.prepare(`DELETE FROM product_supply_meta WHERE key='rehost_skip'`).run().catch(() => {})
    for (let i = 0; i < 6; i++) {
      const b = await rehostDemoImagesBulk(env, 6)
      result.migrated += b.rehosted
      if (b.remaining <= 0) break
    }
  } catch { /* fail-soft — 크론은 절대 throw 안 함 */ }

  return result
}
