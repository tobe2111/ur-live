/**
 * 🧮 운영 점검의 **판정 규칙** — 네트워크 없이 시험할 수 있게 따로 둔다(`ops-checks-*.test.ts`).
 * 숫자를 어떻게 읽어 "문제"라고 부를지는 전부 여기 있다.
 */

/** 무해한 브라우저 경고 — 화면 오류로 세지 않는다(옛 AI 점검 루틴과 같은 기준). */
export const NOISE_ERROR = /ResizeObserver loop|^Script error\.?$|Non-Error promise rejection captured|AbortError|The operation was aborted|Load failed$/i
export function isNoiseError(msg) { return NOISE_ERROR.test(String(msg ?? '').trim()) }

/** 한 메시지가 24시간에 이만큼 넘게 나면 문제로 본다. 그 아래는 참고로만 싣는다. */
export const FRONT_ERROR_ALERT = 20

/**
 * 배포 워크플로마다 가장 최근 "끝난" 실행. cancelled 는 더 새 실행이 덮은 것이라 건너뛴다.
 * runs 는 GitHub 이 주는 순서(최신 먼저).
 */
export function latestDeployVerdicts(runs, names) {
  return names.map((name) => {
    const mine = (runs || []).filter((r) => r.name === name && r.status === 'completed' && r.conclusion !== 'cancelled' && r.conclusion !== 'skipped')
    const last = mine[0]
    if (!last) return { name, ok: true, missing: true }
    return { name, ok: last.conclusion === 'success', conclusion: last.conclusion, at: last.created_at }
  })
}

/** KT 교환권: 목록 갱신이 30시간 넘게 없거나, 잔액이 기준 미만이면 문제. */
export function judgeKt({ lastSyncAt, balance, threshold, now = Date.now() }) {
  const out = []
  if (!lastSyncAt) out.push({ kind: 'sync', text: 'KT 교환권 목록 갱신 기록이 없어요' })
  else {
    const s = String(lastSyncAt).trim().replace(' ', 'T')
    const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z')
    const hours = (now - t) / 3600e3
    if (!Number.isFinite(hours)) out.push({ kind: 'sync', text: 'KT 교환권 마지막 갱신 시각을 읽을 수 없어요' })
    else if (hours > 30) out.push({ kind: 'sync', text: `KT 교환권 목록이 ${Math.floor(hours)}시간째 갱신되지 않았어요` })
  }
  const bal = Number(balance)
  const min = Number(threshold) > 0 ? Number(threshold) : 100000
  if (balance != null && balance !== '' && Number.isFinite(bal) && bal < min) {
    out.push({ kind: 'balance', text: `KT 비즈머니 잔액이 기준(${min.toLocaleString('ko-KR')}원)보다 적어요 — 충전이 필요해요` })
  }
  return out
}

/** AI 팀 근무 기록: 24시간 안 failed, 또는 started 뒤 90분 넘게 끝 기록이 없는 것. rows 는 오래된 순. */
export function judgeAiTeam(rows, now = Date.now()) {
  const parse = (v) => { const s = String(v ?? '').replace(' ', 'T'); return Date.parse(/[zZ]$/.test(s) ? s : s + 'Z') }
  const bad = []
  const open = new Map()
  for (const r of rows || []) {
    const key = `${r.team}|${r.routine ?? ''}`
    if (r.state === 'started') open.set(key, r)
    else { open.delete(key); if (r.state === 'failed') bad.push({ team: r.team, routine: r.routine, why: '실패 기록' }) }
  }
  for (const r of open.values()) {
    if (now - parse(r.created_at) > 90 * 60e3) bad.push({ team: r.team, routine: r.routine, why: '시작 뒤 90분 넘게 끝 기록 없음' })
  }
  return bad
}

/** measure-live-vitals.mjs 의 출력 → 주소별 회차 값. */
export function parseVitals(stdout) {
  const pages = []
  let cur = null
  for (const line of String(stdout || '').split('\n')) {
    const head = /^(https?:\/\/\S+)\s+\(/.exec(line)
    if (head) { cur = { url: head[1], runs: [], failed: 0 }; pages.push(cur); continue }
    if (!cur) continue
    const m = /FCP\s+(\d+)ms\s+LCP\s+(\d+)ms\s+CLS\s+([\d.]+)\s+TBT\s+(\d+)ms/.exec(line)
    if (m) cur.runs.push({ fcp: +m[1], lcp: +m[2], cls: +m[3], tbt: +m[4] })
    else if (/❌ 측정 실패|⚠️ HTTP/.test(line)) cur.failed++
  }
  return pages
}

/**
 * 속도 판정: 회차 중 **가장 빠른 값**으로 본다(한 회차만 느리면 회선 탓 — 측정기 안내와 같다).
 * CLS 는 가장 큰 값. 기준: FCP 1.2초 · LCP 2.5초 · CLS 0.1 (평소 FCP 0.4~0.8초 · CLS 0.005 이하).
 */
export const VITALS_LIMIT = { fcp: 1200, lcp: 2500, cls: 0.1 }
export function judgeVitals(pages) {
  return pages.map((p) => {
    if (!p.runs.length) return { url: p.url, ok: false, why: '측정이 한 번도 안 됐어요' }
    const fcp = Math.min(...p.runs.map((r) => r.fcp))
    const lcp = Math.min(...p.runs.map((r) => r.lcp))
    const cls = Math.max(...p.runs.map((r) => r.cls))
    const why = []
    if (fcp > VITALS_LIMIT.fcp) why.push(`첫 화면 ${(fcp / 1000).toFixed(1)}초`)
    if (lcp > VITALS_LIMIT.lcp) why.push(`큰 그림 ${(lcp / 1000).toFixed(1)}초`)
    if (cls > VITALS_LIMIT.cls) why.push(`화면 밀림 ${cls}`)
    return { url: p.url, ok: why.length === 0, fcp, lcp, cls, why: why.join(' · ') }
  })
}

/** "어제(한국)" 범위를 DB 의 UTC 문자열 경계로. 인덱스를 타도록 date() 감싸기 대신 범위 비교를 쓴다. */
export const YESTERDAY_UTC = {
  from: "datetime(date('now','+9 hours','-1 day'),'-9 hours')",
  to: "datetime(date('now','+9 hours'),'-9 hours')",
}
export const LAST_24H = "datetime('now','-24 hours')"

/** check-platform-model-sync.mjs 의 STRUCTURAL 과 같아야 한다(시험이 대조한다). */
export const STRUCTURAL = [
  /^src\/shared\/seller-roles\.ts$/,
  /^src\/shared\/voucher-categories/,
  /^src\/shared\/product-flow\.ts$/,
  /^src\/worker\/utils\/fee-resolver\.ts$/,
  /^src\/worker\/utils\/(affiliate-credit|influencer-store-intro-commission|agency-store-intro-commission|order-commissions)\.ts$/,
  /^src\/features\/(curator|agency|supply|community-group-buy|seller-tiers)\//,
]
export const DOCS = ['docs/design/urdeal-platform-model.md', 'docs/business/urdeal-business-plan.md']

/** 7일 동안 바뀐 파일 목록 → 문서가 낡았을 수 있는 구조 파일. */
export function staleStructural(changedFiles) {
  const set = new Set(changedFiles)
  if (DOCS.some((d) => set.has(d))) return []
  return [...set].filter((f) => STRUCTURAL.some((re) => re.test(f)))
}
