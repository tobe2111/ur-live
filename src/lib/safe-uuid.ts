/**
 * 🛡️ 2026-12-16 — 앱(안드로이드 WebView) 첫 실행에서 Sentry 에 `crypto.randomUUID is not a function` 이 찍혔다.
 *   randomUUID 는 Chrome 92+ 에만 있어, 옛 WebView 가 깔린 폰에서는 함수가 없다. 그대로 부르면
 *   알림(토스트) 하나 띄우는 순간 에러가 나 그 뒤 동작이 멈춘다. 없으면 getRandomValues → Math.random 순으로 대신 만든다.
 */
export function safeRandomUUID(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  try {
    if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  } catch { /* fall through */ }
  const bytes = new Uint8Array(16)
  try {
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes)
    else throw new Error('no getRandomValues')
  } catch {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
