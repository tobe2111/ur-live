/**
 * 🛡️ 2026-05-23 Frontend 에러 telemetry — 사용자 신고 의존 영구 제거.
 *
 * 동작:
 *   - window.onerror (sync 에러)
 *   - window.onunhandledrejection (Promise reject)
 *   - 우리가 명시적으로 reportError() 호출 (custom)
 *   - 각각 POST /api/_errors/log 로 전송 → D1 frontend_errors 테이블
 *
 * Privacy:
 *   - localStorage user_id 만 (이메일/이름 X)
 *   - URL 의 query string 마스킹 (paymentKey / token 등 민감 값 제거)
 *
 * Rate limit:
 *   - 동일 메시지 1분당 1회만 전송 (loop 방지)
 *   - localStorage 에 마지막 전송 timestamp 저장
 */

const ENDPOINT = '/api/_errors/log'
const DEDUPE_KEY_PREFIX = '_err_dedupe_'
const DEDUPE_WINDOW_MS = 60_000  // 1분

function maskUrl(url: string): string {
  try {
    const u = new URL(url, window.location.origin)
    // 민감 쿼리 파라미터 마스킹
    const sensitive = ['paymentKey', 'token', 'access_token', 'code', 'state', 'orderId']
    for (const key of sensitive) {
      if (u.searchParams.has(key)) u.searchParams.set(key, '***')
    }
    return u.pathname + (u.search || '')
  } catch { return url }
}

function getUserId(): string | null {
  try { return localStorage.getItem('user_id') } catch { return null }
}

function isDuplicate(key: string): boolean {
  try {
    const last = Number(localStorage.getItem(DEDUPE_KEY_PREFIX + key) || '0')
    const now = Date.now()
    if (now - last < DEDUPE_WINDOW_MS) return true
    localStorage.setItem(DEDUPE_KEY_PREFIX + key, String(now))
    return false
  } catch { return false }
}

interface ErrorPayload {
  message: string
  stack?: string
  url: string
  type: 'error' | 'unhandledrejection' | 'manual' | 'api'
  user_id: string | null
  user_agent: string
}

async function send(payload: ErrorPayload): Promise<void> {
  try {
    // navigator.sendBeacon 우선 — 페이지 unload 시에도 전송 보장.
    const body = JSON.stringify(payload)
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' })
      const ok = navigator.sendBeacon(ENDPOINT, blob)
      if (ok) return
    }
    // fallback
    await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    })
  } catch {
    // 절대 throw 안 함 (에러 리포터 자체가 에러 내면 무한 루프).
  }
}

/** 명시적 보고 — 우리 코드에서 catch 한 에러 등. */
export function reportError(message: string, opts?: { stack?: string; tag?: string }): void {
  const dedupe = `${opts?.tag || 'manual'}:${message.slice(0, 80)}`
  if (isDuplicate(dedupe)) return
  send({
    message: opts?.tag ? `[${opts.tag}] ${message}` : message,
    stack: opts?.stack,
    url: maskUrl(window.location.href),
    type: 'manual',
    user_id: getUserId(),
    user_agent: navigator.userAgent.slice(0, 200),
  })
}

/** 묶어 보기 좋게 번호를 지운다: `/api/orders/95/refund` → `/api/orders/N/refund` (주소에 든 토큰·코드도 가려진다). */
export function maskApiPath(raw: string): string {
  const path = raw.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0]
  return path.split('/').map((seg) => (/\d/.test(seg) && !/^v\d+$/.test(seg)) || seg.length > 32 || seg.includes('%') ? 'N' : seg).join('/').slice(0, 160)
}

/** 서버가 준 안내 문장에서 전화·계좌·메일로 보이는 것을 지운다. */
function maskText(raw: string): string {
  return raw.replace(/[^\s@]+@[^\s@]+/g, '***').replace(/\d[\d-]{4,}/g, '***').slice(0, 120)
}

/**
 * 📮 2026-12-22 — 버튼을 눌렀는데 서버가 거절한 것(4xx·5xx)을 남긴다.
 *   종전엔 자바스크립트가 터질 때만 적혀서 "불러오지 못했습니다"·"저장 실패"는 신고가 와야 알았다
 *   (2주 60건 중 사장님·에이전시 화면 요청 실패 0건 — 정말 0 이 아니라 적는 곳이 없었다).
 *   401(로그인 안 함)은 정상 흐름이라 뺀다. 응답은 건드리지 않는다(실패한 응답의 사본만 읽는다).
 */
export function shouldReportApi(path: string, status: number): boolean {
  return status >= 400 && status !== 401 && path.startsWith('/api/') && !path.startsWith('/api/_errors')
}

async function reportApiFailure(method: string, url: string, res: Response): Promise<void> {
  let detail = ''
  try {
    const d = (await res.json()) as { code?: unknown; error?: unknown; message?: unknown }
    const nested = d?.error && typeof d.error === 'object' ? (d.error as { code?: unknown; message?: unknown }) : null
    const code = d?.code ?? nested?.code
    const text = typeof d?.error === 'string' ? d.error : nested?.message ?? d?.message
    detail = [code, text].filter((v) => typeof v === 'string' && v).map((v) => maskText(String(v))).join(' · ')
  } catch { /* 본문이 JSON 이 아니면 상태만 적는다 */ }
  const message = `[요청 실패] ${method} ${maskApiPath(url)} → ${res.status}${detail ? ` ${detail}` : ''}`
  if (isDuplicate(`api:${message.slice(0, 80)}`)) return
  await send({ message, url: maskUrl(window.location.href), type: 'api', user_id: getUserId(), user_agent: navigator.userAgent.slice(0, 200) })
}

/** `window.fetch` 한 곳에서 듣는다 — 공용 api·에이전시 콘솔·화면마다 직접 부르는 fetch 가 전부 여기를 지난다. */
export function watchApiFailures(target: { fetch: typeof fetch; location: { origin: string } }): void {
  const original = target.fetch.bind(target)
  target.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const pending = original(input, init)
    pending.then((res) => {
      try {
        if (res.status < 400) return
        const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        const abs = new URL(raw, target.location.origin)
        if (abs.origin !== target.location.origin || !shouldReportApi(abs.pathname, res.status)) return
        const method = (init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase()
        void reportApiFailure(method, abs.pathname, res.clone()).catch(() => {})
      } catch { /* 기록이 화면을 깨뜨리면 안 된다 */ }
    }, () => { /* 연결 끊김·취소는 부른 쪽이 처리한다 */ })
    return pending
  }
}

let installed = false

/** 앱 부팅 시 1회만 호출 (main.tsx). */
export function installErrorTelemetry(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  try { watchApiFailures(window) } catch { /* fetch 를 못 바꾸는 브라우저 — 나머지 기록은 그대로 */ }

  window.addEventListener('error', (event) => {
    const message = String(event.message || '').slice(0, 500)
    if (!message) return
    const dedupe = `err:${message.slice(0, 80)}`
    if (isDuplicate(dedupe)) return
    send({
      message,
      stack: event.error?.stack?.slice(0, 1000),
      url: maskUrl(window.location.href),
      type: 'error',
      user_id: getUserId(),
      user_agent: navigator.userAgent.slice(0, 200),
    })
  })

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    const message = String(
      reason instanceof Error ? reason.message :
      typeof reason === 'string' ? reason :
      JSON.stringify(reason),
    ).slice(0, 500)
    if (!message) return
    const dedupe = `rej:${message.slice(0, 80)}`
    if (isDuplicate(dedupe)) return
    send({
      message,
      stack: reason instanceof Error ? reason.stack?.slice(0, 1000) : undefined,
      url: maskUrl(window.location.href),
      type: 'unhandledrejection',
      user_id: getUserId(),
      user_agent: navigator.userAgent.slice(0, 200),
    })
  })
}
