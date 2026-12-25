/**
 * 🖼️ 에이전시 프로필 사진 — 실제 라우트 + 라이브 구조 DB + 가짜 사진 저장소(R2)로 끝까지 (2026-11-29 대표 *"응 만들어줘"*).
 *   올리기(관리자) → /me 에 보임 → 초대 링크 화면에 보임 → 직원은 못 올림 → 사진 아닌 파일 거절 → 내리기.
 * 못 보는 것: 실제 R2 · 화면의 압축·미리보기.
 */
import { describe, it, expect } from 'vitest'
import { Hono } from 'hono'
import { readFileSync } from 'node:fs'
import { d1, openLiveSchema, insert, makeCtx, SECRET } from '../helpers/live-d1'
import { agencyConsoleRoutes } from '@/features/agency-console/api/agency-auth.routes'
import { agencyStaffRoutes } from '@/features/agency-console/api/agency-staff.routes'
import { agencyStoresRoutes } from '@/features/agency-console/api/agency-stores.routes'
import { storeAgencyInviteRoutes } from '@/features/seller/api/store-agency-invite.routes'
import { issueAgencyStaffToken } from '@/features/agency-console/api/agency-session'

// 진짜 PNG 머리(8바이트) + 채움 — 저장 함수의 최소 크기(500바이트)를 넘긴다.
const PNG = new Uint8Array(2000); PNG.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function fakeBucket() {
  const store = new Map<string, ArrayBuffer>()
  return {
    store,
    head: async (k: string) => (store.has(k) ? {} : null),
    put: async (k: string, v: ArrayBuffer) => { store.set(k, v); return {} },
  }
}

describe('에이전시 프로필 사진', () => {
  it('올리기 → 보이기 → 권한 → 거절 → 내리기', async () => {
    const raw = openLiveSchema()
    const DB = d1(raw)
    const bucket = fakeBucket()
    const env = { DB, JWT_SECRET: SECRET, MEDIA_BUCKET: bucket, ENVIRONMENT: 'development', FRONTEND_URL: 'https://urdeal.kr' } as Record<string, unknown>
    const app = new Hono()
    app.route('/api/agency-console', agencyConsoleRoutes)
    app.route('/api/agency-console', agencyStaffRoutes)
    app.route('/api/agency-console', agencyStoresRoutes)
    app.route('/api/store-agency-invite', storeAgencyInviteRoutes)

    const AGENCY = insert(raw, 'agency_accounts', { id: 7, name: '시험에이전시', kind: 'business', status: 'active' })
    const ADMIN = insert(raw, 'agency_staff', { agency_id: AGENCY, email: 'boss@example.test', name: '관리자', role: 'admin', is_owner: 1, status: 'active', tokens_valid_after: 0 })
    const STAFF = insert(raw, 'agency_staff', { agency_id: AGENCY, email: 'staff@example.test', name: '직원', role: 'staff', is_owner: 0, status: 'active', tokens_valid_after: 0 })
    const aTok = (await issueAgencyStaffToken(SECRET, { id: ADMIN, agency_id: AGENCY })).token
    const sTok = (await issueAgencyStaffToken(SECRET, { id: STAFF, agency_id: AGENCY })).token

    const call = async (method: string, path: string, token: string | null, body?: BodyInit, ct?: string) => {
      const { ctx, drain } = makeCtx()
      try { raw.exec('DELETE FROM rate_limit_attempts') } catch { /* 표 없음 */ }
      const headers: Record<string, string> = { 'CF-Connecting-IP': '203.0.113.7', 'User-Agent': 'Mozilla/5.0 avatartest' }
      if (token) headers.Authorization = `Bearer ${token}`
      if (ct) headers['Content-Type'] = ct
      const res = await app.request(path, { method, headers, body }, env, ctx)
      await drain()
      const json = await res.json().catch(() => ({})) as Record<string, unknown>
      return { status: res.status, json }
    }

    // 처음엔 사진 없음
    let me = await call('GET', '/api/agency-console/me', aTok)
    expect(me.status).toBe(200)
    expect((me.json.agency as { avatarUrl: unknown }).avatarUrl).toBeNull()

    // 직원은 못 올린다
    expect((await call('POST', '/api/agency-console/avatar', sTok, PNG, 'image/png')).status).toBe(403)
    // 사진이 아닌 파일은 거절(Content-Type 을 속여도)
    expect((await call('POST', '/api/agency-console/avatar', aTok, new TextEncoder().encode('x'.repeat(900)), 'image/png')).status).toBe(415)

    // 관리자가 올린다
    const up = await call('POST', '/api/agency-console/avatar', aTok, PNG, 'image/png')
    expect(up.status, JSON.stringify(up.json)).toBe(200)
    const url = String(up.json.avatarUrl)
    expect(url).toMatch(/^\/api\/media\/uploads\/agency-avatar\//)
    expect(bucket.store.size).toBe(1)

    me = await call('GET', '/api/agency-console/me', sTok) // 직원 화면에도 같은 사진
    expect((me.json.agency as { avatarUrl: unknown }).avatarUrl).toBe(url)

    // 초대 링크 화면 · 제휴 링크 화면에도 보인다
    const mk = await call('POST', '/api/agency-console/store-invite', aTok)
    const token = String((mk.json.invite as { url?: string } | undefined)?.url || '').split('/').pop() || ''
    expect(token, JSON.stringify(mk.json)).toMatch(/^[0-9a-f]{64}$/)
    expect((await call('GET', `/api/store-agency-invite/${token}`, null)).json.agencyAvatar).toBe(url)
    expect((await call('GET', `/api/store-agency-invite/partner/${AGENCY}`, null)).json.agencyAvatar).toBe(url)

    // 내리기 → 다시 첫 글자
    expect((await call('DELETE', '/api/agency-console/avatar', aTok)).status).toBe(200)
    me = await call('GET', '/api/agency-console/me', aTok)
    expect((me.json.agency as { avatarUrl: unknown }).avatarUrl).toBeNull()
  })

  it('화면 — 마이 머리 · 에이전시 정보 · 초대 링크가 같은 부품을 쓴다', () => {
    const r = (p: string) => readFileSync(p, 'utf8')
    expect(r('src/pages/agency-console/AgencyMyPage.tsx')).toMatch(/<AgencyAvatar name=\{name\} url=\{profile\?\.agency\.avatarUrl\}/)
    expect(r('src/pages/agency-console/AgencyInfoPanel.tsx')).toMatch(/<AgencyAvatarField agency=\{agency\}/)
    expect(r('src/pages/StoreAgencyInvitePage.tsx')).toMatch(/<AgencyAvatar name=\{agencyName \|\| '에이전시'\} url=\{agencyAvatar\}/)
  })
})
