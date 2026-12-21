/**
 * 🧹 2026-12-21 상품 행에 **글자로 박힌 사진**(`data:image/…;base64,…`)을 R2 로 옮기고 주소만 남긴다.
 *
 * 왜: 라이브 `/pass/3123`(휴일도) 은 대표 사진이 82KB base64 로 `image_url`·`images` 에 들어 있어
 *   HTML 이 320KB(같은 틀의 다른 이용권 73KB)였고, 첫 글자가 **1.8~2.7초**(다른 이용권 0.5~1.0초)였다
 *   — 서버 첫 화면은 data: 히어로를 못 그려 로더로 폴백하고(`detail-ssr-body.ts`), 같은 문자열이
 *   시드·목록 응답마다 따라다닌다. 2026-12-12 에 사진 칸(`PhotoGalleryEditor`)의 data URL 폴백은
 *   뺐지만 **이미 들어간 행**과 **다른 저장 경로**(상품을 쓰는 경로가 20곳이 넘는다)는 그대로였다.
 *   ⇒ 저장 경로를 하나씩 막는 대신 **행을 고치는 정비 레인**을 둔다 — 어느 길로 들어와도 다음 회차에 고쳐진다.
 *
 * 규칙:
 *   - 바이트는 `storeImageBytesToR2`(내용 해시 키 · 래스터만 · 크기 범위) 그대로 — 같은 사진은 같은 주소.
 *   - **CAS**: 그 사이 사장님이 사진을 바꿨으면 덮어쓰지 않는다(`AND image_url IS ? AND images IS ?`).
 *   - 못 옮긴 사진(래스터 아님·깨진 base64)은 **그대로 둔다**(비파괴) — 화면엔 지금처럼 보인다.
 *   - 대상이 없으면 SELECT 한 번으로 끝난다(평소 비용 ≈ 0).
 */
import type { Env } from '../types/env'
import { storeImageBytesToR2 } from '../utils/rehost-image'

export const INLINE_REHOST_PER_RUN = 2

/** 옮길 대상 — 대표 사진이나 사진 목록에 data: 이미지가 든 상품. */
export const INLINE_REHOST_CANDIDATE_SQL = `SELECT id, image_url, images FROM products
    WHERE image_url LIKE 'data:image/%' OR images LIKE '%data:image/%'
    ORDER BY id DESC LIMIT ?`

const DATA_URI = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i

/** `data:image/…;base64,…` → 바이트·형식. 아니면 null(순수 함수 — 시험용). */
export function decodeDataImage(s: string): { ct: string; bytes: Uint8Array } | null {
  const m = DATA_URI.exec(String(s || '').trim())
  if (!m) return null
  try {
    const bin = atob(m[2].replace(/\s+/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return { ct: m[1].toLowerCase(), bytes }
  } catch { return null }
}

/**
 * 행 하나의 새 값 — data: 사진만 `put` 으로 바꾼 주소로 갈아 끼운다. 바뀐 것이 없으면 null.
 * `put` 이 null 을 주면 그 사진은 원래 값 그대로 둔다(비파괴).
 */
export async function rewriteRow(
  row: { image_url: string | null; images: string | null },
  put: (ct: string, bytes: Uint8Array) => Promise<string | null>,
): Promise<{ image_url: string | null; images: string | null; moved: number; failed: number } | null> {
  const memo = new Map<string, string | null>()
  let moved = 0
  let failed = 0
  const swap = async (v: unknown): Promise<unknown> => {
    if (typeof v !== 'string' || !v.startsWith('data:image/')) return v
    if (!memo.has(v)) {
      const d = decodeDataImage(v)
      const url = d ? await put(d.ct, d.bytes).catch(() => null) : null
      memo.set(v, url)
      if (url) moved++
      else failed++
    }
    return memo.get(v) || v
  }
  const imageUrl = (await swap(row.image_url)) as string | null
  let images = row.images
  if (row.images && row.images.includes('data:image/')) {
    try {
      const arr = JSON.parse(row.images)
      if (Array.isArray(arr)) {
        const next: unknown[] = []
        for (const x of arr) next.push(await swap(x))
        images = JSON.stringify(next)
      }
    } catch { /* 깨진 JSON 은 건드리지 않는다 */ }
  }
  if (imageUrl === row.image_url && images === row.images) return null
  return { image_url: imageUrl, images, moved, failed }
}

export async function handleInlineImageRehost(env: Env, perRun = INLINE_REHOST_PER_RUN): Promise<string> {
  const DB = env.DB
  const bucketEnv = env as unknown as { MEDIA_BUCKET?: R2Bucket }
  if (!bucketEnv.MEDIA_BUCKET) return 'skipped=NO_MEDIA_BUCKET'
  const bucket = { MEDIA_BUCKET: bucketEnv.MEDIA_BUCKET }

  const { results } = await DB.prepare(INLINE_REHOST_CANDIDATE_SQL).bind(perRun)
    .all<{ id: number; image_url: string | null; images: string | null }>()
  const rows = results || []
  if (rows.length === 0) return 'migrated=0 failed=0 remaining=0'

  let migrated = 0
  let failed = 0
  for (const row of rows) {
    const next = await rewriteRow(row, (ct, bytes) =>
      storeImageBytesToR2(bucket, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, ct, 'inline-image-rehost', 'uploads/inline'))
    if (!next) { failed++; continue }
    await DB.prepare(
      `UPDATE products SET image_url = ?, images = ?, updated_at = datetime('now')
        WHERE id = ? AND image_url IS ? AND images IS ?`,
    ).bind(next.image_url, next.images, row.id, row.image_url, row.images).run()
    migrated += next.moved
    failed += next.failed
  }

  const left = await DB.prepare(
    `SELECT COUNT(*) AS n FROM products WHERE image_url LIKE 'data:image/%' OR images LIKE '%data:image/%'`,
  ).first<{ n: number }>().catch(() => null)
  return `migrated=${migrated} failed=${failed} remaining=${left?.n ?? -1}`
}
