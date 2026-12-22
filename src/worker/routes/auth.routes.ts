// ============================================================
// Auth Routes
// POST /api/auth/register
// POST /api/auth/login
// POST /api/auth/logout
// POST /api/auth/refresh
// GET  /api/auth/me
// ============================================================

import { Hono } from 'hono';
import { z } from 'zod';
import { rateLimit } from '../middleware/rate-limit';
import type { Env } from '../types/env';
import { QueryBuilder } from '../repositories/query-builder';
import { authMiddleware, createJwt, type AuthVariables } from '../middleware/auth.middleware';
// 🛡️ 2026-05-24: 카카오 사용자 (httpOnly 세션 쿠키 인증) 도 /profile PATCH 가능하게 —
//   기존 authMiddleware (Bearer JWT only) 는 403. requireAuth() 는 Bearer + 쿠키 둘 다 지원.
import { requireAuth, requireUser, getCurrentUser } from '../middleware/auth';
import { generateId } from '../../shared/utils';
// 🔗 2026-07-03 이메일 가입도 유어샵 핸들 즉시 발급(카카오 경로와 대칭) — SSOT 재사용
import { generateUniqueHandle } from '../utils/handle-generator';
import { JWT_ACCESS_TOKEN_EXPIRY, JWT_REFRESH_TOKEN_EXPIRY } from '../../shared/constants';
// PBKDF2 password hashing — Cloudflare Workers compatible (100k iterations, SHA-256)
import { hashPassword, verifyPassword, validatePasswordComplexity } from '../../lib/password';
import { parseSessionCookie, clearSessionCookie, createSessionCookie } from '../utils/session';
import { verify as jwtVerify } from 'hono/jwt'; import { refreshSigningKey } from '../utils/refresh-token-key'; import { verifyLogin } from '../utils/login-token-policy';
import { recordKakaoLoginDiag } from '../utils/kakao-login-diag';
import { checkLockout, recordFailure, clearFailures } from '../utils/account-lockout';
import { withCircuitBreaker } from '../utils/circuit-breaker';
import { decryptAtRest } from '../utils/data-crypto';
import { AGENCY_ACCOUNT_HINT, isAgencyStaffEmail } from '../../features/agency-console/api/agency-hint';
import { isPhoneRequired } from '../../shared/phone-required';
import { recordTermsAgreements } from '../utils/terms-agreements'; import { passwordResetRouter } from './auth-password-reset';

const authRouter = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).max(50),
  phone: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

// POST /api/auth/register
authRouter.post('/register', rateLimit({ action: 'register', max: 5, windowSec: 3600 }), async (c) => {
  try {
    const body = await c.req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: parsed.error.issues[0]?.message }, 400);
    }
    const { email, password, name, phone } = parsed.data;

    // ── 비밀번호 복잡도 검증 (신규 가입 전용) ────────────────
    const complexity = validatePasswordComplexity(password);
    if (!complexity.ok) {
      return c.json({ success: false, error: complexity.error }, 400);
    }

    const qb = new QueryBuilder(c.env.DB);

    // Check existing
    const existing = await qb.queryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return c.json({ success: false, error: '이미 사용 중인 이메일입니다' }, 409);
    }

    const passwordHash = await hashPassword(password);

    // 🩸 2026-09-20 (라이브 실측 — 이메일 가입이 **항상 500**): 라이브 `users.id` 는
    //   `INTEGER PRIMARY KEY AUTOINCREMENT` 인데 여기서 `generateId()`(TEXT) 를 id 에 넣고 있었다
    //   → SQLite "datatype mismatch" → 바깥 catch 가 'Registration failed' 로 뭉갰다. 마지막 성공
    //   가입이 2026-03-15 인 것이 그 방증(카카오 전용이라 아무도 신고하지 않았다).
    //   ⇒ id 는 DB 가 준다. 카카오 INSERT(`KakaoAuthService.upsertUser`)와 같은 모양.
    const ins = await qb.execute(
      `INSERT INTO users (email, password_hash, name, phone)
       VALUES (?, ?, ?, ?)`,
      [email, passwordHash, name, phone ?? null]
    );
    const userId = String(ins.meta?.last_row_id ?? '');
    if (!userId) {
      return c.json({ success: false, error: 'Registration failed' }, 500);
    }

    // 🔗 2026-07-03 (대표 승인 "모두 이상적으로" — 웨지 깔때기): 가입 즉시 유어샵 핸들 발급(카카오 경로와 대칭).
    //   신규 유저라 handle 확정 NULL → 조회 왕복 없이 UPDATE 1회. best-effort(실패 시 lazy backfill 커버).
    try {
      const handle = await generateUniqueHandle(c.env.DB, name, undefined, undefined);
      await qb.execute(`UPDATE users SET handle = ? WHERE id = ? AND (handle IS NULL OR handle = '')`, [handle, userId]);
    } catch { /* handle 컬럼 미존재/생성 실패 — 비치명적, lazy backfill 로 재시도됨 */ }

    const secret = c.env.JWT_SECRET;
    const accessToken = await createJwt(
      { sub: userId, email, role: 'BUYER' },
      secret,
      JWT_ACCESS_TOKEN_EXPIRY
    );
    const refreshToken = await createJwt( // 🔐 2026-11-09 재발급 토큰은 다른 키 — 로그인 토큰으로 못 쓴다
      { sub: userId, email, role: 'BUYER' },
      refreshSigningKey(secret),
      JWT_REFRESH_TOKEN_EXPIRY
    );

    // Store refresh token hash (PBKDF2)
    const tokenHash = await hashPassword(refreshToken);
    // 🩸 2026-09-20 (두 번째 자리 — 첫 수정 배포 후에도 500): 라이브 `refresh_tokens.id` 도
    //   `INTEGER PRIMARY KEY AUTOINCREMENT` 다(repair-schema 의 TEXT 선언과 다르다). 같은 클래스.
    await qb.execute(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES (?, ?, datetime('now', '+30 days'))`,
      [userId, tokenHash]
    );

    // 🔐 2026-06-29 (V-2): 가입 직후 자동 로그인도 카카오와 동일하게 ur_session httpOnly 발급(로그인 핸들러와 대칭).
    const sessionCookie = await createSessionCookie(userId, name, email, undefined, secret, 'user');
    c.header('Set-Cookie', sessionCookie, { append: true });

    return c.json({
      success: true,
      data: {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: JWT_ACCESS_TOKEN_EXPIRY,
        user: { id: userId, email, name, role: 'BUYER' },
      },
    }, 201);
  } catch (err) {
    console.error('[AUTH] Register error:', err);
    return c.json({ success: false, error: 'Registration failed' }, 500);
  }
});

// POST /api/auth/login
authRouter.post('/login', rateLimit({ action: 'login', max: 10, windowSec: 300 }), async (c) => {
  try {
    const body = await c.req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Invalid credentials' }, 400);
    }
    const { email, password } = parsed.data;

    const qb = new QueryBuilder(c.env.DB);
    // Production users table doesn't have role/status columns
    const user = await qb.queryOne<{
      id: string; email: string; name: string;
      password_hash: string;
    }>('SELECT id, email, name, password_hash FROM users WHERE email = ?', [email]);

    if (!user) {
      // 🏢 2026-10-11 (안 A): 에이전시 이메일이면 에이전시 로그인으로 안내 — features/agency-console/api/agency-hint.ts
      if (await isAgencyStaffEmail(c.env.DB, email)) return c.json(AGENCY_ACCOUNT_HINT, 401);
      return c.json({ success: false, error: '이메일 또는 비밀번호가 올바르지 않습니다' }, 401);
    }

    // 🛡️ 2026-04-22: 계정 잠금 확인 (brute force 방어)
    const lockStatus = await checkLockout(c.env.DB, 'user', String(user.id));
    if (lockStatus.locked) {
      return c.json({
        success: false,
        error: lockStatus.reason || '계정이 일시 잠금되었습니다.',
        code: 'ACCOUNT_LOCKED',
      }, 423);
    }

    const { valid, isLegacy } = await verifyPassword(password, user.password_hash);
    if (!valid) {
      await recordFailure(c.env.DB, 'user', String(user.id));
      return c.json({ success: false, error: '이메일 또는 비밀번호가 올바르지 않습니다' }, 401);
    }

    // 성공 시 실패 카운터 초기화
    await clearFailures(c.env.DB, 'user', String(user.id));

    // ── 점진적 마이그레이션: SHA-256 → PBKDF2 ────────────────
    // 로그인 성공 시 레거시 해시를 감지하면 PBKDF2로 자동 재해싱합니다.
    // 사용자는 아무 행동도 필요 없습니다.
    if (isLegacy) {
      try {
        const newHash = await hashPassword(password);
        await qb.execute(
          `UPDATE users
           SET password_hash = ?,
               updated_at = datetime('now')
           WHERE id = ?`,
          [newHash, user.id]
        );
        console.info('[AUTH] hash migrated to PBKDF2 for user:', user.id);
      } catch (migrateErr) {
        // 마이그레이션 실패는 로그인 자체를 막지 않음 (다음 로그인에 재시도)
        console.error('[AUTH] hash migration failed (non-fatal):', (migrateErr as Error)?.message || String(migrateErr));
      }
    }

    const secret = c.env.JWT_SECRET;
    // Production users table doesn't have role column — default to 'BUYER'
    const role = 'BUYER';
    const accessToken = await createJwt(
      { sub: user.id, email: user.email, role },
      secret,
      JWT_ACCESS_TOKEN_EXPIRY
    );
    const refreshToken = await createJwt( // 🔐 2026-11-09 재발급 토큰은 다른 키 — 로그인 토큰으로 못 쓴다
      { sub: user.id, email: user.email, role },
      refreshSigningKey(secret),
      JWT_REFRESH_TOKEN_EXPIRY
    );

    // Update last login
    await qb.execute('UPDATE users SET last_login_at = datetime(\'now\') WHERE id = ?', [user.id]);

    // 🔐 2026-06-29 (V-2 로그아웃 lifecycle 전수조사): 이메일 로그인도 카카오와 동일하게 ur_session httpOnly 발급.
    //   그간 Bearer 토큰만 줘서 SSR 개인화/세션 경로가 카카오 로그인과 비대칭이었음(소비자 세션 SSOT 누락).
    //   same-origin 200(JSON) 응답이라 iOS WebKit 에도 영속(잠긴 iOS 쿠키 패턴 — XHR 로그인은 first-party). additive.
    const sessionCookie = await createSessionCookie(user.id, user.name, user.email, undefined, secret, 'user');
    c.header('Set-Cookie', sessionCookie, { append: true });

    return c.json({
      success: true,
      data: {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: JWT_ACCESS_TOKEN_EXPIRY,
        user: { id: user.id, email: user.email, name: user.name, role },
      },
    });
  } catch (err) {
    console.error('[AUTH] Login error:', err);
    return c.json({ success: false, error: 'Login failed' }, 500);
  }
});

// GET /api/auth/me — session cookie (preferred) or Bearer token (fallback)
authRouter.get('/me', async (c) => {
  // 1. Try session cookie first (user login via httpOnly cookie)
  const cookieHeader = c.req.header('Cookie');
  const sessionUser = await parseSessionCookie(cookieHeader, c.env.JWT_SECRET);

  if (sessionUser) {
    // 📞 2026-09-15 (대표 — "이미 가입을 한 고객의 정보로 등록이 되지 않아?"): **전화번호를 같이 내린다.**
    //
    //   왜 없었나: 세션 쿠키는 JWT 라 `userId·name·email·profileImage` 만 담는다(전화번호는 안 담는다 —
    //   담으면 토큰이 커지고, 프로필 수정 뒤 낡은 값이 토큰 만료까지 남는다). 그래서 이 분기는
    //   전화번호를 돌려줄 방법이 없었고, **아래 Bearer 분기만** `users.phone` 을 읽고 있었다.
    //   한국 소비자는 카카오 **세션 쿠키**를 쓰므로 실제로는 아무도 전화번호를 못 받았다.
    //
    //   그 결과 소비자 화면 네 곳이 조용히 빈칸이었다 — 숙소 단일/묶음 예약 · 예약(어포인트먼트) 폼 ·
    //   토스 결제창 `customerMobilePhone`. 서버는 알고 있었다(`users.phone` 은 알림톡 cron 8곳이 읽는다).
    //
    //   ⚠️ 이 한 줄이 D1 point 조회 1회를 더한다. `/me` 는 `useUserProfile` 이 **10분 staleTime +
    //   localStorage 캐시**로 부르므로 호출량이 낮고, PK 단건이라 값이 싸다. 실패하면 null 로 떨어진다
    //   (전화번호가 없다고 프로필 화면이 막히면 안 된다).
    let phone: string | null = null, createdAt: string | null = null; // createdAt: 📞 2026-11-04 번호 필수 판정(shared/phone-required.ts)
    try {
      const row = await c.env.DB.prepare('SELECT phone, created_at FROM users WHERE id = ?')
        .bind(sessionUser.userId)
        .first<{ phone: string | null; created_at: string | null }>();
      phone = row?.phone ?? null; createdAt = row?.created_at ?? null;
    } catch { /* 전화번호 없이 진행 — 폼이 물어보는 쪽으로 떨어진다 */ }

    return c.json({
      success: true,
      data: {
        id: sessionUser.userId,
        name: sessionUser.name,
        email: sessionUser.email,
        phone,
        phone_required: isPhoneRequired(phone, createdAt),
        profileImage: sessionUser.profileImage || null,
        role: sessionUser.role || 'user',
      },
    });
  }

  // 2. Fallback to Bearer token (existing authMiddleware logic)
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ success: false, error: 'Unauthorized' }, 401);
  }

  const fakeNext = async () => {};
  await authMiddleware(c, fakeNext);

  const authedUser = c.get('user') as { id: string; email: string; role: string } | undefined;
  if (!authedUser) {
    return c.json({ success: false, error: 'Unauthorized' }, 401);
  }

  const qb = new QueryBuilder(c.env.DB);
  const user = await qb.queryOne<{
    id: string; email: string; name: string;
    phone: string | null; avatar_url: string | null; created_at: string | null;
  }>('SELECT id, email, name, phone, profile_image AS avatar_url, created_at FROM users WHERE id = ?' /* 🩸 2026-11-18 users 에 avatar_url 칸이 없다(라이브 실측) — 항상 500 이었다 */, [authedUser.id]);

  if (!user) {
    return c.json({ success: false, error: 'User not found' }, 404);
  }

  const { created_at: userCreatedAt, ...userOut } = user; return c.json({ success: true, data: { ...userOut, phone_required: isPhoneRequired(user.phone, userCreatedAt), role: 'BUYER' } });
});

// PATCH /api/auth/profile — 프로필(이름, 전화번호) 수정
// 🛡️ 2026-05-24: requireAuth() 사용 — Bearer JWT + httpOnly 세션 쿠키 둘 다 허용.
//   카카오 로그인 사용자는 쿠키 인증 → 기존 authMiddleware (Bearer only) 로는 403 발생.
authRouter.patch('/profile', requireUser(), async (c) => {
  const user = getCurrentUser(c);
  if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401);
  const id = user.id;
  const db = c.env.DB;
  try {
    const body = await c.req.json<{ name?: string; phone?: string; marketing_agreed?: boolean }>();

    // Defensive validation: bounded string sizes, basic phone shape
    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || body.name.length === 0 || body.name.length > 100) {
        return c.json({ success: false, error: '이름은 1자 이상 100자 이하여야 합니다' }, 400);
      }
    }
    if (body.phone !== undefined && body.phone !== null && body.phone !== '') {
      if (typeof body.phone !== 'string' || body.phone.length > 20) {
        return c.json({ success: false, error: '전화번호 형식이 올바르지 않습니다' }, 400);
      }
      const cleanedPhone = body.phone.replace(/[-\s]/g, '');
      if (!/^[0-9+]+$/.test(cleanedPhone) || cleanedPhone.length < 9 || cleanedPhone.length > 15) {
        return c.json({ success: false, error: '전화번호 형식이 올바르지 않습니다' }, 400);
      }
    }

    const fields: string[] = [];
    const values: (string | number | null)[] = [];
    if (body.name !== undefined) { fields.push('name = ?'); values.push(body.name); }
    if (body.phone !== undefined) { fields.push('phone = ?'); values.push(typeof body.phone === 'string' && body.phone ? body.phone.replace(/[-\s]/g, '') : body.phone); }
    if (typeof body.marketing_agreed === 'boolean') await recordTermsAgreements(db, 'user', id, [{ doc_type: 'marketing', agreed: body.marketing_agreed }]); // 📣 2026-11-04 소식 알림 선택 동의(광고성 — 필수와 안 묶음). 번호는 위에서 숫자만 저장
    if (fields.length === 0) return c.json({ success: false, error: '수정할 항목이 없습니다' }, 400);

    // 🛡️ 2026-05-24: updated_at 컬럼이 옛 DB 에 누락된 경우 graceful — 1차 시도 실패 시 updated_at 빼고 재시도.
    const sqlWithTs = `UPDATE users SET ${fields.join(', ')}, updated_at = datetime('now') WHERE id = ?`;
    const sqlNoTs = `UPDATE users SET ${fields.join(', ')} WHERE id = ?`;
    try {
      await db.prepare(sqlWithTs).bind(...values, id).run();
    } catch (e1) {
      const msg = String((e1 as Error)?.message || '');
      if (/no such column.*updated_at/i.test(msg)) {
        console.warn('[auth/profile] users.updated_at missing — retrying without timestamp. Call /api/_internal/repair-schema to add it.');
        await db.prepare(sqlNoTs).bind(...values, id).run();
      } else {
        throw e1;
      }
    }
    const updated = await db.prepare('SELECT id, email, name, phone, profile_image AS avatar_url FROM users WHERE id = ?' /* 🩸 2026-11-18 저장은 되고 이 줄이 던져 전화번호 입력창이 실패로 보였다 */).bind(id).first();
    return c.json({ success: true, data: updated });
  } catch (err: unknown) {
    // 🛡️ 2026-05-22: production 정보 누출 방지 — 상세 에러는 로그만, 응답은 generic.
    //   2026-05-24: DEV 모드만 _debug 에 actual SQL 에러 노출 (진단 가속).
    console.error('[auth/profile] update failed:', err);
    const isDev = c.env.ENVIRONMENT !== 'production';
    const errMsg = (err as Error)?.message || String(err);
    // 🛡️ 같은 에러 반복 방지 — phone / 컬럼 누락이면 사용자에게 안내 (운영자 액션 필요).
    if (/no such column/i.test(errMsg)) {
      return c.json({
        success: false,
        error: '프로필 컬럼이 누락되어 저장할 수 없어요. 관리자에게 문의해주세요. (CODE: SCHEMA_MISSING)',
        ...(isDev && { _debug: errMsg }),
      }, 500);
    }
    return c.json({
      success: false,
      error: '프로필 업데이트 중 오류가 발생했습니다',
      ...(isDev && { _debug: errMsg }),
    }, 500);
  }
});

// POST /api/auth/change-password — 비밀번호 변경
// 🛡️ 2026-05-24: requireAuth() — Bearer + 세션 쿠키 둘 다 허용 (카카오 사용자 호환).
//   password 없는 사용자는 안에서 별도 처리됨 (current_password 검증 실패).
authRouter.post('/change-password', rateLimit({ action: 'change_password', max: 5, windowSec: 3600 }), requireUser(), async (c) => {
  const user = getCurrentUser(c);
  if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401);
  const id = user.id;
  const db = c.env.DB;
  try {
    const body = await c.req.json<{ current_password: string; new_password: string }>();
    if (!body.current_password || !body.new_password) {
      return c.json({ success: false, error: '현재 비밀번호와 새 비밀번호를 입력해주세요' }, 400);
    }
    // 🛡️ 2026-04-22: 비밀번호 재사용 방어
    if (body.current_password === body.new_password) {
      return c.json({ success: false, error: '새 비밀번호는 현재 비밀번호와 달라야 합니다' }, 400);
    }
    const complexity = validatePasswordComplexity(body.new_password);
    if (!complexity.ok) {
      return c.json({ success: false, error: complexity.error }, 400);
    }
    const user = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(id).first<{ password_hash: string }>();
    if (!user) return c.json({ success: false, error: '사용자를 찾을 수 없습니다' }, 404);
    const { valid } = await verifyPassword(body.current_password, user.password_hash);
    if (!valid) return c.json({ success: false, error: '현재 비밀번호가 올바르지 않습니다' }, 400);
    const newHash = await hashPassword(body.new_password);
    await db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(newHash, id).run();
    // 🛡️ 2026-04-22: 비밀번호 변경 시 기존 refresh token 전량 무효화 — 탈취된 세션 강제 로그아웃
    try {
      await db.prepare("DELETE FROM refresh_tokens WHERE user_id = ?" /* 🩸 2026-12-22 라이브 표에 user_type 칸이 없어 이 줄은 늘 실패했다 */).bind(id).run();
    } catch { /* table may not exist in older environments */ }
    return c.json({ success: true, message: '비밀번호가 변경되었습니다' });
  } catch (err: unknown) {
    // 🛡️ 2026-05-22: production 정보 누출 방지 — UNIQUE constraint 등 DB 메시지 노출 X.
    console.error('[auth/credential-update] failed:', (err as Error)?.message || String(err));
    return c.json({ success: false, error: '비밀번호 변경 중 오류가 발생했습니다' }, 500);
  }
});

// GET /api/auth/validate — 세션 유효성 검증 (useSessionValidation.ts에서 호출)
// Authorization: Bearer <token> 헤더가 유효하면 200, 없거나 만료되면 401 반환
authRouter.get('/validate', requireAuth(), async (c) => {
  const user = c.get('user');
  return c.json({ success: true, data: { valid: true, user } });
});

// POST /api/auth/session/establish — 🛡️ 2026-06-20 (A 방식: iOS 로그인 근본수정)
//   카카오 OAuth 콜백(/auth/kakao/sync/callback)이 cross-site 302 응답에서 set 한 httpOnly
//   ur_session 쿠키는 iOS Safari/WebKit 에서 미영속(진단으로 확정). 그래서 콜백은 단명(120초)·서명
//   세션 티켓을 fragment(#st=)로만 넘기고, 착지 클라가 이 엔드포인트로 **same-origin POST** 교환 →
//   여기서 httpOnly ur_session 을 first-party 200 응답에 발급(iOS 영속). 토큰을 localStorage 에 두지 않음.
//   보안: 티켓은 HS256/JWT_SECRET 서명(위조 불가) + 120초 만료 → 재생/CSRF 안전(별도 저장 불필요).
authRouter.post('/session/establish', rateLimit({ action: 'session_establish', max: 30, windowSec: 60 }), async (c) => {
  // 🩺 2026-06-20: establish 결과를 브라우저별로 진단 기록(fire-and-forget) — iOS 에서 A 방식이 실제
  //   작동하는지 수치 확인. reason='establish_ok' success 가 iOS 에서 보이면 = 쿠키 영속 재발급 성공.
  //   /api/_internal/kakao-login-diag 의 aggregate/recent 에 reason 으로 구분되어 나타남.
  const diagUa = c.req.header('User-Agent');
  const fireDiag = (outcome: 'success' | 'error', reason: string) => {
    try {
      const p = recordKakaoLoginDiag(c.env.DB, { outcome, reason, ua: diagUa, hadStateCookie: false, signedFallback: false });
      if (c.executionCtx) c.executionCtx.waitUntil(p); else void p;
    } catch { /* 진단은 로그인에 영향 없음 */ }
  };

  if (!c.env.JWT_SECRET) return c.json({ success: false, error: 'not_configured' }, 500);
  let ticket: string | undefined;
  try {
    const body = await c.req.json<{ ticket?: string }>().catch(() => ({} as { ticket?: string }));
    ticket = body?.ticket;
  } catch { /* invalid body */ }
  if (!ticket || typeof ticket !== 'string') {
    return c.json({ success: false, error: 'ticket_required' }, 400);
  }
  let payload: Record<string, unknown>;
  try {
    payload = (await jwtVerify(ticket, c.env.JWT_SECRET, 'HS256')) as Record<string, unknown>;
  } catch {
    // 서명 무효 / 만료(120초 초과) → 거부. 클라는 재로그인 유도.
    fireDiag('error', 'establish_bad_ticket');
    return c.json({ success: false, error: 'invalid_or_expired_ticket' }, 401);
  }
  if (payload.p !== 'session_establish' || !payload.uid) {
    fireDiag('error', 'establish_bad_ticket');
    return c.json({ success: false, error: 'invalid_ticket' }, 401);
  }
  try {
    const cookie = await createSessionCookie(
      String(payload.uid),
      String(payload.name || ''),
      String(payload.email || ''),
      (payload.img as string) || undefined,
      c.env.JWT_SECRET,
    );
    c.header('Set-Cookie', cookie); // same-origin 200 → iOS WebKit 영속
    fireDiag('success', 'establish_ok');
    return c.json({ success: true, data: { userId: String(payload.uid) } });
  } catch (e) {
    if (import.meta.env.DEV) console.error('[session/establish] cookie creation failed:', e);
    fireDiag('error', 'establish_cookie_fail');
    return c.json({ success: false, error: 'establish_failed' }, 500);
  }
});

// GET /api/auth/session/health — 세션+카카오 토큰 상태 통합 체크
// 프론트가 마운트 시 호출해서 "로그인 됐는데 API 실패" 상황을 진단
authRouter.get('/session/health', async (c) => {
  const cookieHeader = c.req.header('Cookie');
  let sessionUser = await parseSessionCookie(cookieHeader, c.env.JWT_SECRET);

  // 🛡️ 2026-06-20 (iOS 로그인 안정화 — 근본수정): 세션 쿠키가 없으면 Bearer(user_token) 도 인정.
  //   iOS WebKit(사파리 ITP / 카톡 WKWebView)가 httpOnly 쿠키를 유실해도 localStorage user_token
  //   Bearer 로 session:true 판정 → 클라의 부당한 자동 로그아웃(wipe) 방지. (requireAuth 와 동일 우선순위)
  if (!sessionUser) {
    const authHeader = c.req.header('Authorization');
    const bearer = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (bearer) {
      try {
        const p = await verifyLogin(bearer, c.env.JWT_SECRET, 'HS256') as Record<string, unknown>; // 🔐 2026-11-09 용도·재발급 토큰은 세션이 아니다
        const sub = p?.sub;
        const type = (typeof p?.type === 'string' ? p.type : 'user');
        if (sub && type === 'user') {
          sessionUser = {
            userId: String(sub),
            name: (p.name as string) || '',
            email: (p.email as string) || '',
            type: 'user',
            role: 'user',
            isDbId: p.isDbId !== false,
            iat: typeof p.iat === 'number' ? p.iat : undefined,
          };
        }
      } catch { /* invalid/expired bearer — 익명 처리 */ }
    }
  }

  let kakaoValid = false;
  let kakaoNeedsReauth = false;
  if (sessionUser) {
    try {
      const row = await c.env.DB.prepare(
        'SELECT kakao_access_token, kakao_refresh_token FROM users WHERE id = ?'
      ).bind(sessionUser.userId).first<{ kakao_access_token: string | null; kakao_refresh_token: string | null }>();

      // 🛡️ 2026-04-22: at-rest 복호화 (legacy 평문 호환)
      const kek = (c.env as any).DATA_ENCRYPTION_KEY as string | undefined;
      const plainAccess = row?.kakao_access_token ? await decryptAtRest(row.kakao_access_token, kek).catch(() => row.kakao_access_token) : null;

      if (plainAccess) {
        // Wrap with circuit breaker — Kakao outages should not block session checks.
        // Fallback assumes token is still valid (optimistic) and does NOT force reauth,
        // because forcing reauth during a Kakao outage would kick every user out.
        const check = await withCircuitBreaker(
          { name: 'kakao-token-info', maxFailures: 5, resetTimeoutMs: 30_000 },
          () => fetch('https://kapi.kakao.com/v1/user/access_token_info', {
            headers: { 'Authorization': `Bearer ${plainAccess}` },
            // 🛡️ Kakao 느리면 3초 후 중단 (Worker CPU 보호)
            signal: AbortSignal.timeout(3000),
          }),
          () => new Response(null, { status: 200 }),
        );
        if (check.status === 200) kakaoValid = true;
        else if (!row?.kakao_refresh_token) kakaoNeedsReauth = true;
      } else {
        kakaoNeedsReauth = true;
      }
    } catch { kakaoNeedsReauth = true }
  }

  return c.json({
    success: true,
    data: {
      session: !!sessionUser,
      user: sessionUser || null,
      kakao: { valid: kakaoValid, needsReauth: kakaoNeedsReauth },
    },
  });
});

// POST /api/auth/logout — clear ALL session cookies (user + seller + admin + agency)
//   🛡️ 2026-05-01: 다른 사람 폰 로그인 cross-user leak 방어 — 모든 역할 cookie 청소.
//     이전: ur_session 만 청소 → ur_seller_session 등 다른 역할 cookie 잔존 →
//     새 사용자 /seller/* 진입 시 이전 사용자 seller session 으로 인증됨.
authRouter.post('/logout', async (c) => {
  c.header('Set-Cookie', clearSessionCookie('user'));
  c.header('Set-Cookie', clearSessionCookie('seller'), { append: true });
  c.header('Set-Cookie', clearSessionCookie('admin'), { append: true });
  c.header('Set-Cookie', clearSessionCookie('agency'), { append: true });
  return c.json({ success: true, message: 'Logged out' });
});

// 🔐 2026-07-04 (P2 자가치유 — 대표 "다 해줘 이상적으로", platform-model §14-5):
//   연결 셀러/에이전시인데 역할 토큰이 만료/부재면 /seller/login 으로 튕기던 갭의 근본수정.
//   소비자 세션(ur_session, same-origin — iOS-safe)이 살아있으면 카카오 로그인 때와 **동일한
//   함수(issueLinkedRoleTokens)** 로 역할 토큰을 재발급 — 재로그인 0회.
//   보안: requireAuth 가 세션/토큰 인증 + 소비자(type='user')만 허용(셀러/어드민 Bearer 의
//   id 는 users.id 가 아니라 오발급 위험 → 차단). 발급 대상은 sellers.linked_user_id = 본인
//   + status active/approved 만(함수 내 게이트) — IDOR 불가. 클라: RouteGuards SelfHeal.
authRouter.post(
  '/reissue-role-tokens',
  rateLimit({ action: 'reissue_role_tokens', max: 10, windowSec: 60 }),
  requireAuth(),
  async (c) => {
    try {
      const user = getCurrentUser(c);
      if (!user || user.type !== 'user') {
        return c.json({ success: false, error: '소비자 로그인 상태에서만 사용할 수 있습니다' }, 403);
      }
      // 세션 쿠키(sub=users.id, isDbId) 또는 Firebase uid → users.id 해석
      const { resolveUserId } = await import('../utils/resolve-user-id');
      const uid = await resolveUserId(c.env.DB, String(user.id), (user as { isDbId?: boolean }).isDbId === true);
      if (!uid) return c.json({ success: false, error: '사용자를 찾을 수 없습니다' }, 404);
      const { issueLinkedRoleTokens } = await import('../../features/auth/api/kakao.routes');
      const tokens = await issueLinkedRoleTokens(c.env.DB, c.env.JWT_SECRET, Number(uid));
      return c.json({ success: true, data: tokens });
    } catch (e) {
      if (import.meta.env.DEV) console.error('[reissue-role-tokens]', e);
      return c.json({ success: false, error: '토큰 재발급에 실패했습니다' }, 500);
    }
  },
);
authRouter.route('/', passwordResetRouter); // 🔑 비밀번호 찾기·재설정 (2026-12-22)
export { authRouter };
