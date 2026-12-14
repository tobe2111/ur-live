#!/usr/bin/env node
/**
 * 🌐 Pages(ur-live) 에 **사용자 도메인**을 붙이고 DNS(CNAME → ur-live.pages.dev, 프록시)를 맞춘다 —
 * `.github/workflows/ops-add-pages-domain.yml` 전용. 2026-12-14 대표 *"api.urdeal.kr 설정"*.
 *   대표 영구 위임(2026-11-17 *"계속 너한테 무한정 맡기고 싶어. 영구적으로"*)의 세 번째 장치
 *   (첫째 ops-copy-pages-var · 둘째 ops-set-pages-var). 세션의 CF 토큰은 읽기 전용이라 이 길로 간다.
 *
 * 규칙(바꾸지 말 것):
 *   - **추가만** 한다. 도메인·DNS 레코드를 지우거나 다른 대상으로 바꾸지 않는다.
 *   - **urdeal.kr 의 하위 도메인만**(`<이름>.urdeal.kr`). 본 도메인·www 는 이미 붙어 있고 이 길로 건드리지 않는다.
 *   - 같은 이름의 DNS 레코드가 **다른 대상**으로 이미 있으면 덮지 않고 실패한다(메일·인증 레코드 보호).
 *   - 전후 상태를 출력한다(비밀 없음).
 * 환경: CLOUDFLARE_API_TOKEN · CLOUDFLARE_ACCOUNT_ID · DOMAINS("api.urdeal.kr,…")
 */
const CF = 'https://api.cloudflare.com/client/v4'
const PROJECT = 'ur-live'
const ZONE = 'urdeal.kr'
const TARGET = `${PROJECT}.pages.dev`
const { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACC, DOMAINS = '' } = process.env

export function parseDomains(raw) {
  const out = []
  for (const d of String(raw).split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter((s) => s && !s.startsWith('#'))) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?\.urdeal\.kr$/.test(d)) throw new Error(`urdeal.kr 하위 도메인이 아니다: ${JSON.stringify(d)}`)
    if (d === 'www.urdeal.kr') throw new Error('www.urdeal.kr 은 이 길로 건드리지 않는다')
    if (!out.includes(d)) out.push(d)
  }
  if (out.length === 0) throw new Error('붙일 도메인이 없다')
  return out
}

/** 이미 있는 레코드가 우리 대상이면 그대로, 다른 대상이면 실패, 없으면 만든다. */
export function dnsPlan(existing) {
  if (!existing || existing.length === 0) return 'create'
  const same = existing.find((r) => r.type === 'CNAME' && String(r.content).toLowerCase() === TARGET)
  if (same) return 'keep'
  throw new Error(`같은 이름의 DNS 레코드가 다른 대상으로 이미 있다(${existing.map((r) => `${r.type} ${r.content}`).join(', ')}) — 덮지 않는다`)
}

async function cf(path, init) {
  const r = await fetch(`${CF}${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  const j = await r.json()
  if (!j.success) throw new Error(`${path} 실패: ${JSON.stringify(j.errors)}`)
  return j.result
}

async function main() {
  if (!TOKEN || !ACC) throw new Error('CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID 가 없다')
  const domains = parseDomains(DOMAINS)
  const pagesPath = `/accounts/${ACC}/pages/projects/${PROJECT}/domains`
  const before = (await cf(pagesPath)) || []
  console.log(`전: Pages 도메인 ${before.map((d) => `${d.name}(${d.status})`).join(', ') || '없음'}`)
  const zone = ((await cf(`/zones?name=${ZONE}`)) || [])[0]
  if (!zone?.id) throw new Error(`${ZONE} 영역을 찾지 못했다`)
  for (const name of domains) {
    if (before.some((d) => d.name === name)) console.log(`${name}: Pages 에 이미 있다`)
    else { await cf(pagesPath, { method: 'POST', body: JSON.stringify({ name }) }); console.log(`${name}: Pages 에 붙였다`) }
    const recs = (await cf(`/zones/${zone.id}/dns_records?name=${encodeURIComponent(name)}`)) || []
    const plan = dnsPlan(recs)
    if (plan === 'create') {
      await cf(`/zones/${zone.id}/dns_records`, { method: 'POST', body: JSON.stringify({ type: 'CNAME', name, content: TARGET, proxied: true, comment: 'ops-add-pages-domain' }) })
      console.log(`${name}: DNS CNAME → ${TARGET} 만들었다`)
    } else console.log(`${name}: DNS 이미 ${TARGET} 를 가리킨다`)
  }
  const after = (await cf(pagesPath)) || []
  console.log(`후: Pages 도메인 ${after.map((d) => `${d.name}(${d.status})`).join(', ')}`)
  const lost = before.filter((b) => !after.some((a) => a.name === b.name))
  if (lost.length) throw new Error(`붙인 뒤 사라진 도메인: ${lost.map((d) => d.name).join(', ')}`)
  for (const n of domains) if (!after.some((a) => a.name === n)) throw new Error(`${n} 이 붙지 않았다`)
  console.log(`✅ ${domains.length}개. 인증서 발급·활성화는 몇 분 걸린다(상태 pending → active)`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(`::error::${e.message}`); process.exit(1) })
}
