/**
 * 🔑 손님 비밀번호 찾기 (2026-12-22 대표 "서비스 흐름도 개선")
 *   POST /api/auth/forgot-password: 이메일로 재설정 링크(1시간, 한 번만)
 *   POST /api/auth/reset-password : 링크의 토큰으로 새 비밀번호 저장
 *
 * 왜: 이메일로 가입한 손님이 비밀번호를 잊으면 산 이용권을 다시 볼 방법이 없었다(결재 `2026-11-25-email-signup-keep-or-close` 기본안의 첫 단계).
 *
 * 🔒 지키는 것
 *   · 계정이 있는지 알려 주지 않는다. 없는 이메일도 같은 답, 메일은 응답 뒤에 보낸다(시간 차이로도 안 샌다).
 *   · 비밀번호가 있는 계정에만 보낸다. 카카오·구글 전용 계정에 비밀번호를 새로 달아 주는 길이 되면 안 된다.
 *   · 토큰은 해시로 저장하고, 쓰는 순간 지워서(DELETE … RETURNING) 동시에 두 번 못 쓴다.
 *   · 토큰은 주소의 `#` 뒤에 싣는다. 서버 기록과 방문 분석에 남지 않는다.
 * ⚠️ 못 하는 것: 이미 로그인돼 있던 다른 기기의 세션 쿠키는 만료까지 살아 있다(비밀번호 변경 화면과 같은 한계).
 */
import { Hono } from 'hono'
import { rateLimit } from '../middleware/rate-limit'
import type { Env } from '../types/env'
import { hashPassword, hashToken, validatePasswordComplexity } from '../../lib/password'
import { transactionalMailReady } from '../../lib/ncp-sens-mail'
import { sendEmail } from '../../services/email'
import { clearFailures } from '../utils/account-lockout'
import { safeError } from '../utils/safe-error'
import { swallow } from '../utils/swallow'

export const passwordResetRouter = new Hono<{ Bindings: Env }>()

const TOKEN_TTL_MS = 60 * 60 * 1000
/** 한 사람에게 살아 있는 링크 수 상한: 남의 메일함을 재설정 메일로 채우지 못하게. */
const MAX_LIVE_TOKENS = 3
const SENT_MESSAGE = '가입된 이메일이면 재설정 링크를 보냈어요. 메일이 안 보이면 스팸함도 확인해 주세요.'

const _tableDone = new WeakSet<object>()
async function ensureResetTable(DB: D1Database): Promise<void> {
  if (_tableDone.has(DB)) return
  _tableDone.add(DB)
  await DB.prepare(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_type TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`).run().catch(swallow('auth:reset-table'))
}

function newToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, '0')).join('')
}

function resetMailHtml(url: string): string {
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1d1d1f;">
  <h2 style="font-size:20px;margin:0 0 16px;">유어딜 비밀번호 재설정</h2>
  <p style="font-size:15px;line-height:1.6;margin:0 0 16px;">아래 버튼을 눌러 새 비밀번호를 정해 주세요. 링크는 1시간 동안 한 번만 쓸 수 있어요.</p>
  <p style="margin:24px 0;"><a href="${url}" style="display:inline-block;background:#1C69EF;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;">새 비밀번호 정하기</a></p>
  <p style="font-size:13px;color:#666;line-height:1.6;">요청하지 않으셨다면 이 메일을 무시해 주세요. 비밀번호는 그대로예요.</p>
</div>`
}

async function issueAndSend(env: Env, email: string): Promise<void> {
  const DB = env.DB
  const user = await DB.prepare('SELECT id, email, password_hash FROM users WHERE email = ? LIMIT 1')
    .bind(email).first<{ id: number; email: string; password_hash: string | null }>()
  if (!user?.password_hash) return
  await ensureResetTable(DB)
  const now = new Date().toISOString()
  await DB.prepare("DELETE FROM password_reset_tokens WHERE user_type = 'user' AND user_id = ? AND expires_at <= ?").bind(user.id, now).run()
  const live = await DB.prepare("SELECT COUNT(*) AS n FROM password_reset_tokens WHERE user_type = 'user' AND user_id = ?").bind(user.id).first<{ n: number }>()
  if ((live?.n ?? 0) >= MAX_LIVE_TOKENS) return
  const token = newToken()
  await DB.prepare("INSERT INTO password_reset_tokens (user_type, user_id, token, expires_at) VALUES ('user', ?, ?, ?)")
    .bind(user.id, await hashToken(token), new Date(Date.now() + TOKEN_TTL_MS).toISOString()).run()
  const e = env as unknown as { RESEND_API_KEY?: string; RESEND_FROM?: string }
  const sent = await sendEmail({ to: user.email, subject: '[유어딜] 비밀번호 재설정 안내', html: resetMailHtml(`https://urdeal.kr/reset-password#token=${token}`) }, e.RESEND_API_KEY || '', e.RESEND_FROM)
  if (!sent.success) console.error('[auth/forgot-password] mail failed:', sent.error)
}

passwordResetRouter.post('/forgot-password', rateLimit({ action: 'user_password_reset_request', max: 5, windowSec: 3600 }), async (c) => {
  const body = await c.req.json<{ email?: unknown }>().catch(() => ({} as { email?: unknown }))
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  if (!email || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ success: false, error: '이메일 주소를 확인해 주세요' }, 400)
  }
  // 메일 수단이 없으면 보냈다고 거짓말하지 않는다(계정 유무와 무관한 답이라 새는 정보도 없다).
  if (!transactionalMailReady(c.env)) {
    return c.json({ success: false, error: '지금은 메일을 보낼 수 없어요. 카카오톡 상담으로 알려 주세요' }, 503)
  }
  const job = issueAndSend(c.env, email).catch((err) => console.error('[auth/forgot-password]', (err as Error)?.message))
  let deferred = false
  try { c.executionCtx.waitUntil(job); deferred = true } catch { /* 시험·로컬: 실행 컨텍스트 없음 */ }
  if (!deferred) await job
  return c.json({ success: true, message: SENT_MESSAGE })
})

passwordResetRouter.post('/reset-password', rateLimit({ action: 'user_password_reset', max: 10, windowSec: 600 }), async (c) => {
  try {
    const body = await c.req.json<{ token?: unknown; new_password?: unknown }>().catch(() => ({} as { token?: unknown; new_password?: unknown }))
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    const password = typeof body.new_password === 'string' ? body.new_password : ''
    // 비밀번호 규칙을 먼저 본다: 규칙에 안 맞았다고 링크를 태우면 메일을 다시 받아야 한다.
    const rule = validatePasswordComplexity(password)
    if (!rule.ok) return c.json({ success: false, error: rule.error }, 400)
    const expired = { success: false, error: '링크가 만료됐거나 이미 쓴 링크예요. 비밀번호 찾기를 다시 해 주세요', code: 'INVALID_RESET_TOKEN' }
    if (!/^[0-9a-f]{64}$/.test(token)) return c.json(expired, 400)

    const DB = c.env.DB
    await ensureResetTable(DB)
    const passwordHash = await hashPassword(password)
    const row = await DB.prepare("DELETE FROM password_reset_tokens WHERE token = ? AND user_type = 'user' AND expires_at > ? RETURNING user_id")
      .bind(await hashToken(token), new Date().toISOString()).first<{ user_id: number }>()
    if (!row) return c.json(expired, 400)

    await DB.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(passwordHash, row.user_id).run()
    // 남은 링크·재발급 토큰을 함께 끊고, 잠겨 있던 계정을 푼다(메일 주인임을 확인했다).
    await DB.prepare("DELETE FROM password_reset_tokens WHERE user_type = 'user' AND user_id = ?").bind(row.user_id).run().catch(swallow('auth:reset-cleanup'))
    await DB.prepare('DELETE FROM refresh_tokens WHERE user_id = ?').bind(row.user_id).run().catch(swallow('auth:reset-refresh'))
    await clearFailures(DB, 'user', String(row.user_id)).catch(swallow('auth:reset-lockout'))
    return c.json({ success: true, message: '비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.' })
  } catch (err) {
    return safeError(c, err, '비밀번호를 바꾸지 못했어요. 잠시 뒤 다시 해 주세요', '[auth/reset-password]')
  }
})
