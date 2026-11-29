/**
 * 🖼️ 에이전시 프로필 사진 (2026-11-29 — 에이전시 문의 *"에이전시 프로필 사진은 어디서 바꿀 수 있을까요?"* → 대표 *"응 만들어줘"*).
 *   마운트: agencyStaffRoutes 안(`/api/agency-console/avatar`) — `worker/index.ts` 마운트를 늘리지 않는다.
 *
 *   POST   /avatar  — 본문 = 이미지 바이트(jpeg·png·webp, ≤ 3MB). 관리자만. 화면이 먼저 줄여서 보낸다.
 *   DELETE /avatar  — 사진을 내리고 첫 글자 동그라미로 돌아간다. 관리자만.
 *
 * 저장: 사진은 R2(`storeImageBytesToR2` — 내용 해시 키, `/api/media/…`), 주소는 `agency_profile_media`(에이전시당 한 줄).
 * `agency_accounts` 에 컬럼을 더하지 않는다 — 표 하나를 따로 둔다(가입·정지 흐름이 그 표를 여러 곳에서 고친다).
 * 읽기: `/me` 응답 `agency.avatarUrl` · 초대 링크 화면(`store-agency-invite` GET) 의 `agency_avatar`.
 */
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { rateLimit } from '@/worker/middleware/rate-limit'
import { safeError } from '@/worker/utils/safe-error'
import { storeImageBytesToR2 } from '@/worker/utils/rehost-image'
import { sniffImageType } from '@/worker/routes/voucher-image-upload.routes'
import { requireAgencyStaff, type AgencyStaffContext } from './agency-session'

export const AGENCY_AVATAR_MAX_BYTES = 3 * 1024 * 1024

type Bindings = { DB: D1Database; JWT_SECRET: string; MEDIA_BUCKET?: R2Bucket }
type Vars = { agencyStaff: AgencyStaffContext }

const ensured = new WeakSet<D1Database>()
export async function ensureAgencyAvatarTable(DB: D1Database): Promise<void> {
  if (ensured.has(DB)) return
  await DB.prepare(`CREATE TABLE IF NOT EXISTS agency_profile_media (
    agency_id INTEGER PRIMARY KEY,
    avatar_url TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')))`).run()
  ensured.add(DB)
}

/** 에이전시 사진 주소 — 없거나 조회 실패면 null(화면은 첫 글자로 그린다). */
export async function readAgencyAvatar(DB: D1Database, agencyId: number): Promise<string | null> {
  try {
    const r = await DB.prepare('SELECT avatar_url FROM agency_profile_media WHERE agency_id = ? LIMIT 1')
      .bind(agencyId).first<{ avatar_url: string | null }>()
    const u = r?.avatar_url || ''
    return u.startsWith('/api/media/') ? u : null
  } catch { return null } // 표가 아직 없다 = 사진 없음
}

export const agencyAvatarRoutes = new Hono<{ Bindings: Bindings; Variables: Vars }>()

agencyAvatarRoutes.post('/avatar', cors(), requireAgencyStaff({ adminOnly: true }),
  rateLimit({ action: 'agency_avatar_upload', max: 30, windowSec: 3600 }), async (c) => {
    try {
      if (!c.env.MEDIA_BUCKET) return c.json({ success: false, error: '사진 저장소가 준비되지 않았어요. 잠시 후 다시 시도해 주세요.' }, 503)
      const len = Number(c.req.header('Content-Length') || 0)
      if (len > AGENCY_AVATAR_MAX_BYTES) return c.json({ success: false, error: '사진은 3MB 이하로 올려 주세요.' }, 413)
      const buf = await c.req.arrayBuffer()
      if (buf.byteLength === 0) return c.json({ success: false, error: '사진을 골라 주세요.' }, 400)
      if (buf.byteLength > AGENCY_AVATAR_MAX_BYTES) return c.json({ success: false, error: '사진은 3MB 이하로 올려 주세요.' }, 413)
      // 🔐 확장자·Content-Type 을 믿지 않고 첫 바이트로 판정한다.
      const ct = sniffImageType(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)))
      if (!ct) return c.json({ success: false, error: 'JPG·PNG·WEBP 사진만 올릴 수 있어요.' }, 415)
      const me = c.get('agencyStaff')
      const url = await storeImageBytesToR2({ MEDIA_BUCKET: c.env.MEDIA_BUCKET }, buf, ct, `agency:${me.agencyId}`, 'uploads/agency-avatar')
      if (!url) return c.json({ success: false, error: '사진을 저장하지 못했어요. 다른 사진으로 해 주세요.' }, 400)
      await ensureAgencyAvatarTable(c.env.DB)
      await c.env.DB.prepare(`INSERT INTO agency_profile_media (agency_id, avatar_url, updated_at) VALUES (?, ?, datetime('now'))
        ON CONFLICT(agency_id) DO UPDATE SET avatar_url = excluded.avatar_url, updated_at = datetime('now')`)
        .bind(me.agencyId, url).run()
      return c.json({ success: true, avatarUrl: url, message: '프로필 사진을 바꿨어요.' })
    } catch (err) {
      return safeError(c, err, '사진을 올리지 못했어요', '[agency-console:avatar]')
    }
  })

agencyAvatarRoutes.delete('/avatar', cors(), requireAgencyStaff({ adminOnly: true }), async (c) => {
  try {
    const me = c.get('agencyStaff')
    await ensureAgencyAvatarTable(c.env.DB)
    await c.env.DB.prepare("UPDATE agency_profile_media SET avatar_url = NULL, updated_at = datetime('now') WHERE agency_id = ?")
      .bind(me.agencyId).run()
    return c.json({ success: true, avatarUrl: null, message: '프로필 사진을 내렸어요.' })
  } catch (err) {
    return safeError(c, err, '사진을 내리지 못했어요', '[agency-console:avatar]')
  }
})
