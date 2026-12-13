#!/usr/bin/env node
/**
 * 🔧 Pages(ur-live) production 에 **일반값(plain_text)** 설정을 넣거나 바꾼다 — `.github/workflows/ops-set-pages-var.yml` 전용.
 * 2026-12-13: 대표 영구 위임(2026-11-17 *"계속 너한테 무한정 맡기고 싶어. 영구적으로"*)의 두 번째 장치.
 *   계기: 배송 공구 실결제 점검에 `SHOPPING_LEDGER_ENABLED=true` 가 필요한데 세션의 CF 토큰은 읽기 전용이었다.
 *
 * 규칙(바꾸지 말 것):
 *   - **추가·갱신만** 한다. 지우지 않는다.
 *   - **비밀이 아닌 값만** — 값은 `[A-Za-z0-9_.:-]` 64자 이내(true/false·숫자·짧은 식별자). 시크릿은 이 길로 넣지 않는다
 *     (요청 파일이 공개 레포에 남는다). 이미 secret_text 인 이름은 덮어쓰지 않고 실패한다.
 *   - 전후 값을 출력한다(비밀이 아니므로). 넣은 뒤 다시 읽어 맞는지 대조한다.
 *   - Pages 환경변수는 **다음 배포부터** 적용된다 — 워크플로가 배포(main.yml)를 다시 돌린다.
 * 환경: CLOUDFLARE_API_TOKEN · CLOUDFLARE_ACCOUNT_ID · PAIRS("A=true,B=5")
 */
const CF = 'https://api.cloudflare.com/client/v4'
const PROJECT = 'ur-live'
const { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACC, PAIRS = '' } = process.env

export function parsePairs(raw) {
  const out = {}
  for (const part of String(raw).split(/[,\n]/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))) {
    const m = part.match(/^([A-Z][A-Z0-9_]{1,63})=(.*)$/)
    if (!m) throw new Error(`NAME=value 형식이 아니다: ${JSON.stringify(part)}`)
    const [, name, value] = m
    if (!/^[A-Za-z0-9_.:-]{0,64}$/.test(value)) throw new Error(`${name} 의 값이 허용 형식(비밀 아닌 짧은 값)이 아니다`)
    out[name] = value
  }
  if (Object.keys(out).length === 0) throw new Error('넣을 설정이 없다')
  return out
}

/** 이미 시크릿인 이름은 덮어쓰지 않는다 — 일반값으로 바뀌면 값이 공개된다. */
export function assertNotSecret(envVars, pairs) {
  for (const n of Object.keys(pairs)) {
    const t = envVars?.[n]?.type
    if (t && t !== 'plain_text') throw new Error(`${n} 은 ${t} 다 — 이 워크플로로 바꾸지 않는다`)
  }
}

async function cf(path, init) {
  const r = await fetch(`${CF}${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  const j = await r.json()
  if (!j.success) throw new Error(`${path} 실패: ${JSON.stringify(j.errors)}`)
  return j.result
}

async function main() {
  if (!TOKEN || !ACC) throw new Error('CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID 가 없다')
  const pairs = parsePairs(PAIRS)
  const path = `/accounts/${ACC}/pages/projects/${PROJECT}`
  const before = (await cf(path))?.deployment_configs?.production?.env_vars || {}
  assertNotSecret(before, pairs)
  const env_vars = Object.fromEntries(Object.entries(pairs).map(([k, v]) => [k, { type: 'plain_text', value: v }]))
  await cf(path, { method: 'PATCH', body: JSON.stringify({ deployment_configs: { production: { env_vars } } }) })
  const after = (await cf(path))?.deployment_configs?.production?.env_vars || {}
  for (const [k, v] of Object.entries(pairs)) {
    console.log(`${k}: 전 ${before[k] ? JSON.stringify(before[k].value) : '없음'} → 후 ${after[k] ? JSON.stringify(after[k].value) : '없음'}`)
    if (after[k]?.value !== v) throw new Error(`${k} 이 넣은 뒤에도 ${JSON.stringify(v)} 가 아니다`)
  }
  // 지우지 않았는지 — 전에 있던 이름이 그대로 있어야 한다(PATCH 가 통째 교체로 바뀌면 여기서 잡힌다).
  const lost = Object.keys(before).filter((k) => !(k in after))
  if (lost.length) throw new Error(`넣은 뒤 사라진 설정: ${lost.join(', ')}`)
  console.log(`✅ ${Object.keys(pairs).length}개 → Pages(${PROJECT}) production. 다음 배포부터 적용`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(`::error::${e.message}`); process.exit(1) })
}
