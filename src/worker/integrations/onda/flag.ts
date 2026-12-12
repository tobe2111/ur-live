/**
 * 🏨 온다 연동 스위치 — 2026-12-12. **기본 꺼짐.**
 *
 * 켜짐 = platform_settings.onda_channel_enabled === 'true' **그리고** 비밀값 세 개가 모두 있음.
 * 행이 없거나 못 읽으면 꺼짐(약속하지 않는다). 비밀값 이름(값은 레포에 적지 않는다 — wrangler secret):
 *   ONDA_CHANNEL_BASE_URL · ONDA_CHANNEL_API_KEY · ONDA_WEBHOOK_AUTH_KEY
 * 켜는 것은 C등급(머니 경로) — docs/decisions/2026-12-12-onda-channel.md 결정 뒤에만.
 */
import type { D1Database } from '@cloudflare/workers-types'

export interface OndaEnv {
  ONDA_CHANNEL_BASE_URL?: string
  ONDA_CHANNEL_API_KEY?: string
  ONDA_WEBHOOK_AUTH_KEY?: string
}

export function ondaSecretsPresent(env: OndaEnv): boolean {
  return Boolean(env.ONDA_CHANNEL_BASE_URL && env.ONDA_CHANNEL_API_KEY && env.ONDA_WEBHOOK_AUTH_KEY)
}

export async function isOndaChannelEnabled(DB: D1Database, env: OndaEnv): Promise<boolean> {
  if (!ondaSecretsPresent(env)) return false
  try {
    const row = await DB.prepare(
      "SELECT value FROM platform_settings WHERE key = 'onda_channel_enabled'",
    ).first<{ value: string }>()
    return row?.value === 'true'
  } catch {
    return false
  }
}
