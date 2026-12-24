/**
 * 🖼️ 상품 사진 정비 cron (매시 25분).
 *
 *   ① 시범 상품: 실제 상호로 되돌리고 전화만 숨긴다(`demo-store-alias.ts`), 그리고 우리 사진으로 바꾼다(`demo-own-photos.ts`).
 *      2026-12-22 부터 카카오·네이버에서 가게 사진을 받아 오지 않는다. 그 전의 수집·AI 판정·매장 교체는 걷어냈다.
 *   ② 이관: 화면에서 줄일 수 없는 외부 사진(핫링크 차단 호스트)을 우리 R2(/api/media/…)로 옮긴다. 실상품 포함.
 *
 * 멱등(이관=`img_rehost_done` 표시)이고, 개별 실패는 다음 시간에 다시 한다. cron 자체는 throw 하지 않는다.
 */
import { demoSrcSql, restoreDemoStores } from '../utils/demo-store-alias'
import type { Env } from '../types/env'
import { replaceGalleryUrl, repairGalleryCover } from '../utils/gallery-cover-sync'
import { rehostImageToR2, isExternalImageUrl } from '../utils/rehost-image'
import { hotlinkBlockedSql, isHotlinkBlockedUrl } from '../../shared/hotlink-blocked-hosts'
import { getSupplyMeta, setSupplyMeta, ensureSupplyMetaTable } from '../utils/product-supply-meta'
import { isBlockedPhotoUrl } from '../utils/blocked-photo-hosts'
import { applyDemoOwnPhotos, restoreDemoStorePhotos } from '../utils/demo-own-photos'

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

export async function handleDemoImageRehost(env: Env): Promise<{ migrated: number; images: number; done: number; galleryFixed?: number; galleryDeduped?: number; storesRestored?: number; ownPhotos?: number; noPhotoHidden?: number; ownPhotosFailed?: true; descWritten?: number; skipped?: string }> {
  const DB = env.DB
  const bucketEnv = env as unknown as { MEDIA_BUCKET?: R2Bucket }
  // 🏪 시범 상품을 실제 상호로 되돌리고 전화만 숨긴다(2026-12-22 대표 "2"). 끝나면 할 일이 없다.
  const storesRestored = await restoreDemoStores(DB).catch(() => 0)
  // 📷 우리 사진으로 바꾼다. R2 와 무관한 DB 작업이라 아래 조기반환보다 앞에 둔다.
  await restoreDemoStorePhotos(DB).catch(() => 0) // 🗺️ 2026-12-24 보관해 둔 가게 사진 먼저. 없는 것만 아래에서 업종 그림
  const own = await applyDemoOwnPhotos(DB).catch(() => null)
  const result: Awaited<ReturnType<typeof handleDemoImageRehost>> = { migrated: 0, images: 0, done: 0 }
  if (storesRestored) result.storesRestored = storesRestored
  if (own?.applied) result.ownPhotos = own.applied
  if (own?.hidden) result.noPhotoHidden = own.hidden
  // ✍️ AI 상품 구성(`demo-description.ts` — 이용권 이름과 설명만 근거).
  const ds = await (await import('./demo-description')).writeDemoDescriptions(env).catch(() => ({ written: 0, rejected: 0 }))
  if (ds.written) result.descWritten = ds.written
  if (!own) result.ownPhotosFailed = true // 못 한 것과 할 일이 없던 것을 구분한다
  // 🩹 갤러리 첫 칸 정합 — R2 무관(DB 작업)이라 조기반환보다 앞에(아래 두면 바인딩 없는 배포에서 영영 안 돈다).
  const gal = await repairGalleryCoverDrift(env).catch(() => ({ scanned: 0, fixed: 0, remaining: -1 }))
  if (gal.fixed) result.galleryFixed = gal.fixed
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

    // 종결/재시도 판정: 잔여 외부(미이관·미제거) 없으면 종결.
    const remainingExternal = rebuilt.some((u) => isDemo ? isExternalImageUrl(u) : isHotlinkBlockedUrl(u))
    if (!remainingExternal) {
      await setSupplyMeta(DB, row.id, { img_rehost_done: '1' }).catch(() => {})
      result.done++
    } else if (lastTry || giveUp) {
      // 마지막 시도인데 여전히 외부 남음(=깨진 건 이미 제거, 남은 건 이관 실패한 성한 URL) → 종결(다음 순환에서 재시도되게 tries 리셋).
      await setSupplyMeta(DB, row.id, { img_rehost_done: '1' }).catch(() => {})
      result.done++
    } else {
      await setSupplyMeta(DB, row.id, { img_rehost_tries: String(tries + 1) }).catch(() => {})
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
