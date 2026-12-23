/**
 * 🛡️ 2026-05-22: production 정보 누출 방지 — generic error response helper.
 *
 * 사용:
 *   } catch (err) {
 *     return safeError(c, err, '주문 처리 중 오류가 발생했습니다', '[orders]')
 *   }
 *
 * 동작:
 *   - 서버: console.error 로 상세 stack 기록 (Cloudflare logs / Sentry)
 *   - 클라이언트: generic 한국어 메시지만 반환 (UNIQUE constraint / 스택트레이스 노출 X)
 *   - DEV 모드: 디버깅용으로 상세 메시지도 응답에 포함
 *
 * 영구 룰 (CLAUDE.md 추가):
 *   `(err as Error).message }, 500` 직접 반환 금지 — `safeError()` 사용.
 */

import type { Context } from 'hono'

/** `hono/jwt` 가 던지는 토큰 오류(만료·위조·깨짐). 이름이 전부 `JwtToken…`/`JwtHeader…` 로 시작한다. */
export function isLoginTokenError(err: unknown): boolean {
  return /^Jwt(Token|Header)/.test(String((err as Error)?.name || ''))
}

/** 오류 문장에 섞인 로그인 토큰을 지운다 — 기록(D1·Sentry·로그)에 남으면 그 자체로 열쇠다. */
export function maskTokens(s: string): string {
  return s.replace(/eyJ[\w-]+\.[\w-]+(\.[\w-]+)?/g, '***')
}

export function safeError(
  c: Context,
  err: unknown,
  userMessage = '요청 처리 중 오류가 발생했습니다',
  logTag = '[unknown]',
  status: 400 | 401 | 403 | 404 | 500 | 503 = 500,
) {
  // 🔑 2026-12-23 로그인이 만료된 토큰은 장애가 아니다 — 500 으로 답하면 앱이 재로그인·자동 갱신을 못 한다(401 이어야 한다).
  //   라이브: 매장 정산 화면이 만료 토큰에 500 을 주고, 오류 문장에 든 토큰 원문이 기록에 남았다.
  if (isLoginTokenError(err)) {
    return c.json({ success: false, error: '로그인이 만료됐어요. 다시 로그인해 주세요.', code: 'TOKEN_EXPIRED' }, 401)
  }
  const msg = maskTokens((err as Error)?.message || String(err))
  console.error(`${logTag} ${status} error:`, msg)

  // 📊 2026-06-12 (4차 감사 D2): 5xx 만 Sentry 보고 — 기존 ~400곳 console-only 였던 서버 오류 가시화.
  //   dynamic import (순환 import 방어) + fire-and-forget fail-soft: Sentry 실패가 응답을 절대 못 막음.
  //   DSN 미설정 시 captureException 이 console.error 폴백 (sentry.ts 2026-06-11 동작).
  if (status >= 500) {
    try {
      void import('./sentry')
        .then((m) => m.captureException(
          err instanceof Error ? err : new Error(msg),
          { tags: { tag: logTag, status: String(status), via: 'safeError' } },
        ))
        .catch(() => { /* fail-soft */ })
    } catch { /* fail-soft */ }

    // 🔔 2026-09-21 (대표 "자동 알림 켜줘"): Sentry 는 라이브에서 **429(할당량 초과)** 라 5xx 보고가
    //   통째로 버려지고 있었다 — 대표가 매장 등록 500 을 만났을 때 흔적이 어디에도 없어 콘솔 로그를
    //   복사해 와야 했다. ⇒ 어드민이 이미 보는 표(`cron_failures`)에도 남기고 첫 건은 벨로 알린다.
    //   폭주 방지·실패 삼킴은 전부 `server-error-alert.ts` 안에 있다(여기선 부르기만 한다).
    try {
      const DB = (c.env as { DB?: D1Database } | undefined)?.DB
      if (DB) {
        const alert = import('./server-error-alert')
          .then((m) => m.recordServerError(DB, logTag, msg, {
            method: c.req.method,
            path: (() => { try { return new URL(c.req.url).pathname } catch { return undefined } })(),
          }))
          .catch(() => { /* fail-soft */ })
        // 응답을 막지 않는다 — ctx 가 없으면 그냥 떠 있는 프라미스로 둔다
        try { c.executionCtx.waitUntil(alert) } catch { void alert }
      }
    } catch { /* fail-soft */ }
  }

  // 🏭 2026-06-07 (보안 audit, 사용자 승인): production 에서 _debug(원본 에러 메시지) 미노출.
  //   기존엔 PROD 에서도 200자 노출 → `UNIQUE constraint failed: users.email` 류 메시지로 계정
  //   enumeration / 내부 스키마 누출 가능했음. 상세는 위 console.error 로 서버 로그(Cloudflare/Sentry)에만
  //   기록 → 진단성 유지. 응답 _debug 는 DEV 모드에서만 포함.
  const isDev = (() => {
    try {
      const env = (c.env as { ENVIRONMENT?: string; NODE_ENV?: string })
      return env.ENVIRONMENT === 'development' || env.NODE_ENV === 'development'
    } catch { return false }
  })()
  return c.json(
    {
      success: false,
      error: userMessage,
      ...(isDev ? { _debug: msg.slice(0, 500) } : {}),
      _tag: logTag,
    },
    status,
  )
}
