/**
 * 🔑 2026-12-14 공개 API 2단계 — 파트너 API 키 (대표 *"2단계도 이어서 만들자"* · *"보안 문제도 신경 최대한 쓰면서"*)
 *
 * 유저(유어샵 주인)가 자기 계정으로 키를 발급해, 자기 서버·앱에서 "내가 소개비를 받는 이용권" 과
 * "내 소개 성과" 를 읽는다. 키로 할 수 있는 것은 **읽기 셋뿐**이다(partner.routes) — 주문·결제·개인정보·쓰기 0.
 *
 * ## 보안 설계 (바꾸기 전에 읽을 것)
 *   1. **원문을 저장하지 않는다.** 32바이트 난수 → `urk_` + base64url. 서버엔 SHA-256 해시만(`token_hash UNIQUE`).
 *      DB 가 통째로 새도 키를 복원할 수 없다. 원문은 발급 응답에서 **딱 한 번** 보여 준다(`Cache-Control: no-store`).
 *   2. **화면에 보여 줄 꼬리표는 앞 8자(`key_prefix`)뿐.** 목록 응답에 해시도 원문도 안 싣는다.
 *   3. **즉시 회수.** `revoked_at` 이 찍히면 다음 요청부터 401. 계정이 정지·탈퇴 상태여도 401(아래 `verifyPartnerKey`).
 *   4. **활성 키 상한 3개** — 키가 무한히 늘어 관리 못 하는 상태를 막는다.
 *   5. **`last_used_at` 은 5분에 한 번만 쓴다** — 요청마다 D1 쓰기를 하지 않게(비용·쓰기 경합).
 *   6. 키는 **`Authorization: Bearer` 헤더로만** 받는다. 쿼리스트링(`?key=`)은 로그·리퍼러·브라우저 기록에 남으므로 받지 않는다.
 *   7. 형식이 틀린 키는 DB 를 치기 전에 거른다(길이·접두어·문자 집합).
 *
 * 선례: `seller-scan-devices.routes.ts`(매장 스캔 기기 키 — 같은 해시 저장·회수 모델).
 */

export const PARTNER_KEY_PREFIX = 'urk_'
export const PARTNER_KEY_MAX_ACTIVE = 3
export const PARTNER_KEY_NAME_MAX = 40
/** 키 하나당 분당 요청 · IP 하나당 분당 인증 실패 상한(open-api-partner.routes 가 집행). */
export const PARTNER_PER_MIN = 120
export const AUTH_FAIL_PER_MIN = 20
/** 끄개 — `platform_settings.partner_api_disabled='true'` 면 키 인증 API 전부 503. 1단계 끄개(`open_api_disabled`)도 함께 본다. */
export const PARTNER_API_KILL_SWITCH = 'partner_api_disabled'

const KEY_RE = /^urk_[A-Za-z0-9_-]{43}$/
const TOUCH_INTERVAL_SEC = 300

// per-request DDL 금지 룰 — ensure + WeakSet 메모이즈
const ensured = new WeakSet<object>()
export async function ensurePartnerKeysTable(DB: D1Database): Promise<void> {
  if (ensured.has(DB as unknown as object)) return
  await DB.prepare(
    `CREATE TABLE IF NOT EXISTS user_api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT,
      key_prefix TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT DEFAULT (datetime('now')),
      last_used_at TEXT,
      revoked_at TEXT
    )`,
  ).run()
  await DB.prepare('CREATE INDEX IF NOT EXISTS idx_user_api_keys_user ON user_api_keys(user_id)').run().catch(() => {})
  ensured.add(DB as unknown as object)
}

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function hashPartnerKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return b64url(new Uint8Array(digest))
}

/** 새 키 원문 — 32바이트 난수(256비트). base64url 43자 + 접두어 4자 = 47자. */
export function generatePartnerKey(): string {
  return PARTNER_KEY_PREFIX + b64url(crypto.getRandomValues(new Uint8Array(32)))
}

export function isWellFormedPartnerKey(key: unknown): key is string {
  return typeof key === 'string' && KEY_RE.test(key)
}

/** `Authorization: Bearer urk_…` 에서 키만. 다른 형식이면 null(쿼리스트링은 보지 않는다). */
export function partnerKeyFromHeader(authorization: string | undefined | null): string | null {
  if (!authorization) return null
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim())
  return m && isWellFormedPartnerKey(m[1]) ? m[1] : null
}

/** 이름은 화면 표시용 — 제어문자·꺾쇠를 빼고 길이를 자른다(저장형 XSS 여지 제거). */
export function cleanKeyName(v: unknown): string {
  const s = typeof v === 'string' ? v : ''
  return s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, PARTNER_KEY_NAME_MAX) || '내 API 키'
}

export interface PartnerKeyRow {
  id: number
  name: string | null
  key_prefix: string
  created_at: string | null
  last_used_at: string | null
}

export async function listPartnerKeys(DB: D1Database, userId: number): Promise<PartnerKeyRow[]> {
  await ensurePartnerKeysTable(DB)
  const { results } = await DB.prepare(
    `SELECT id, name, key_prefix, created_at, last_used_at FROM user_api_keys
      WHERE user_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT ${PARTNER_KEY_MAX_ACTIVE * 2}`,
  ).bind(userId).all<PartnerKeyRow>()
  return results ?? []
}

export type CreateKeyResult =
  | { ok: true; key: string; row: PartnerKeyRow }
  | { ok: false; reason: 'limit' }

export async function createPartnerKey(DB: D1Database, userId: number, name: string): Promise<CreateKeyResult> {
  await ensurePartnerKeysTable(DB)
  const active = await DB.prepare('SELECT COUNT(*) AS n FROM user_api_keys WHERE user_id = ? AND revoked_at IS NULL')
    .bind(userId).first<{ n: number }>()
  if (Number(active?.n ?? 0) >= PARTNER_KEY_MAX_ACTIVE) return { ok: false, reason: 'limit' }
  const key = generatePartnerKey()
  const prefix = key.slice(0, 8)
  const hash = await hashPartnerKey(key)
  const res = await DB.prepare(
    'INSERT INTO user_api_keys (user_id, name, key_prefix, token_hash) VALUES (?, ?, ?, ?)',
  ).bind(userId, name, prefix, hash).run()
  const id = Number(res.meta?.last_row_id ?? 0)
  return { ok: true, key, row: { id, name, key_prefix: prefix, created_at: null, last_used_at: null } }
}

/** 회수 — **본인 키만**(user_id 조건이 IDOR 를 막는다). 이미 회수됐거나 남의 키면 false. */
export async function revokePartnerKey(DB: D1Database, userId: number, keyId: number): Promise<boolean> {
  if (!Number.isInteger(keyId) || keyId <= 0) return false
  await ensurePartnerKeysTable(DB)
  const res = await DB.prepare(
    "UPDATE user_api_keys SET revoked_at = datetime('now') WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
  ).bind(keyId, userId).run()
  return Number(res.meta?.changes ?? 0) > 0
}

export interface PartnerIdentity {
  keyId: number
  userId: number
  handle: string | null
}

/**
 * 키 검증 — 회수 안 된 키 + 계정이 살아 있으면(정지·탈퇴·거절 아님) 신원을 돌려준다.
 * 실패 이유는 구분해서 돌려주지 않는다(키가 있는지 없는지 떠보기 방지).
 */
export async function verifyPartnerKey(DB: D1Database, key: string): Promise<PartnerIdentity | null> {
  if (!isWellFormedPartnerKey(key)) return null
  try {
    await ensurePartnerKeysTable(DB)
    const hash = await hashPartnerKey(key)
    const row = await DB.prepare(
      `SELECT k.id, k.user_id, k.last_used_at, u.handle
         FROM user_api_keys k JOIN users u ON u.id = k.user_id
        WHERE k.token_hash = ? AND k.revoked_at IS NULL
          AND COALESCE(u.status, 'active') NOT IN ('suspended', 'banned', 'deleted', 'withdrawn', 'rejected')
        LIMIT 1`,
    ).bind(hash).first<{ id: number; user_id: number; last_used_at: string | null; handle: string | null }>()
    if (!row) return null
    if (needsTouch(row.last_used_at)) {
      DB.prepare("UPDATE user_api_keys SET last_used_at = datetime('now') WHERE id = ?").bind(row.id).run().catch(() => {})
    }
    return { keyId: Number(row.id), userId: Number(row.user_id), handle: row.handle ?? null }
  } catch {
    return null
  }
}

/** D1 시각은 `Z` 없는 UTC 문자열이다 — 그대로 Date 에 넣으면 로컬로 읽힌다. */
export function needsTouch(lastUsedAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastUsedAt) return true
  const t = Date.parse(lastUsedAt.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(lastUsedAt) ? '' : 'Z'))
  return !Number.isFinite(t) || now - t >= TOUCH_INTERVAL_SEC * 1000
}

// ── 어드민: 키 목록 · 개별 회수 (2026-12-14 대표 *"키 회수 기능"*) ─────────────
// 종전엔 오남용이 보여도 끌 수 있는 것이 **전체 끄개**(partner_api_disabled)뿐이었다 — 한 사람 때문에 모두가 멈췄다.
// 해시는 절대 돌려주지 않는다(앞 8자 접두만). 어드민도 원래 키는 볼 수 없다 — 키는 만든 순간 한 번만 보인다.

export interface AdminPartnerKeyRow {
  id: number
  user_id: number
  user_name: string | null
  handle: string | null
  name: string | null
  key_prefix: string
  created_at: string | null
  last_used_at: string | null
  revoked_at: string | null
}

export const ADMIN_KEY_LIST_LIMIT = 200

/** 검색: 숫자면 유저 id, `urk_` 로 시작하면 키 접두, 그 외는 이름·핸들·키 이름 부분일치. */
export async function adminListPartnerKeys(
  DB: D1Database, opts: { q?: string; includeRevoked?: boolean } = {},
): Promise<AdminPartnerKeyRow[]> {
  await ensurePartnerKeysTable(DB)
  const q = String(opts.q ?? '').trim().slice(0, 60)
  const where: string[] = []
  const binds: unknown[] = []
  if (!opts.includeRevoked) where.push('k.revoked_at IS NULL')
  if (/^\d{1,12}$/.test(q)) { where.push('k.user_id = ?'); binds.push(Number(q)) }
  else if (q.startsWith(PARTNER_KEY_PREFIX)) { where.push('k.key_prefix = ?'); binds.push(q.slice(0, 8)) }
  else if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`
    where.push("(u.name LIKE ? ESCAPE '\\' OR u.handle LIKE ? ESCAPE '\\' OR k.name LIKE ? ESCAPE '\\')")
    binds.push(like, like, like)
  }
  const { results } = await DB.prepare(
    `SELECT k.id, k.user_id, u.name AS user_name, u.handle, k.name, k.key_prefix, k.created_at, k.last_used_at, k.revoked_at
       FROM user_api_keys k LEFT JOIN users u ON u.id = k.user_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY (k.revoked_at IS NULL) DESC, COALESCE(k.last_used_at, k.created_at) DESC, k.id DESC
      LIMIT ${ADMIN_KEY_LIST_LIMIT}`,
  ).bind(...binds).all<AdminPartnerKeyRow>()
  return results ?? []
}

/** 어드민 회수 — 주인 조건 없이 id 로. 회수 전 행을 돌려줘 감사 기록에 남긴다(이미 회수됐으면 null). */
export async function adminRevokePartnerKey(DB: D1Database, keyId: number): Promise<AdminPartnerKeyRow | null> {
  if (!Number.isInteger(keyId) || keyId <= 0) return null
  await ensurePartnerKeysTable(DB)
  const before = await DB.prepare(
    `SELECT k.id, k.user_id, u.name AS user_name, u.handle, k.name, k.key_prefix, k.created_at, k.last_used_at, k.revoked_at
       FROM user_api_keys k LEFT JOIN users u ON u.id = k.user_id WHERE k.id = ?`,
  ).bind(keyId).first<AdminPartnerKeyRow>()
  if (!before || before.revoked_at) return null
  const res = await DB.prepare(
    "UPDATE user_api_keys SET revoked_at = datetime('now') WHERE id = ? AND revoked_at IS NULL",
  ).bind(keyId).run()
  return Number(res.meta?.changes ?? 0) > 0 ? before : null
}
