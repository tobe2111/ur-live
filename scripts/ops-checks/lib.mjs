/**
 * 🧮 운영 숫자 점검 공용 도구 (2026-12-12 대표 *"토큰 안들고도 할 수 있는 것들은 토큰 안쓰고도 되게끔"*).
 *
 * 왜: 매일·매주 숫자만 보던 AI 예약 작업 7개가 사용 한도에 걸려 계속 실패했다. 판단이 필요 없는 것은
 *   GitHub Actions 에서 이 스크립트들이 대신 잰다 — AI 사용량 0.
 *
 * 🔒 지키는 것
 *   - **읽기 전용.** D1 은 `d1Select` 만 쓴다 — SELECT/WITH 가 아니면 보내기 전에 던진다.
 *   - **이 레포는 공개다 — Actions 로그도 공개다.** 숫자·오류 원문·금액은 로그에 찍지 않는다.
 *     결과는 `report.json` 파일로만 남기고, `send-report.py` 가 내부 주소로 메일을 보낸다.
 *     로그에는 "문제 N건" 같은 요약 한 줄만.
 *   - 고객 주소·전화번호는 조회하지 않는다(실패 표는 오류 원문별 개수만).
 */
import { writeFileSync } from 'node:fs'

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

export const DB = {
  MAIN: 'd9530ba6-7a26-4c02-9295-3ce5aef112a3',
  ADS_LEADS: 'd4630482-b97e-4e96-bb96-abde4ef8cc95',
  ADS_COMPANY: '0e9a8f82-32fb-4584-878c-cdaec6c0aff0',
}

const WRITE_WORDS = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX|TRUNCATE|UPSERT)\b/i

/** SELECT(또는 WITH … SELECT) 한 문장만 통과. 문자열 리터럴 안의 단어는 보지 않는다. */
export function isSelectOnly(sql) {
  if (typeof sql !== 'string') return false
  const noComments = sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ')
  const noStrings = noComments.replace(/'(?:[^']|'')*'/g, "''")
  const body = noStrings.trim().replace(/;\s*$/, '')
  if (!/^(SELECT|WITH)\b/i.test(body)) return false
  if (body.includes(';')) return false
  if (WRITE_WORDS.test(body)) return false
  return true
}

/** D1 읽기. 쓰기 문장은 네트워크로 나가기 전에 막는다. */
export async function d1Select(dbId, sql, params = []) {
  if (!isSelectOnly(sql)) throw new Error('읽기 전용 점검: SELECT 가 아닌 문장은 보내지 않는다')
  const acc = process.env.CLOUDFLARE_ACCOUNT_ID
  const tok = process.env.CLOUDFLARE_API_TOKEN
  if (!acc || !tok) throw new Error('Cloudflare 자격(CLOUDFLARE_ACCOUNT_ID/API_TOKEN) 없음')
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/d1/database/${dbId}/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql, params }),
  })
  const j = await res.json().catch(() => null)
  if (!res.ok || !j?.success) {
    const msg = j?.errors?.[0]?.message || `HTTP ${res.status}`
    throw new Error(`D1 조회 실패: ${String(msg).slice(0, 160)}`)
  }
  return j.result?.[0]?.results ?? []
}

export async function d1One(dbId, sql, params) {
  const rows = await d1Select(dbId, sql, params)
  return rows[0] ?? {}
}

/** 상태 코드만 본다(본문은 버린다). */
export async function httpStatus(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' })
    await r.arrayBuffer().catch(() => {})
    return r.status
  } catch { return 0 }
}

export async function httpJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
  return { status: r.status, body: await r.json().catch(() => null) }
}

export async function ghJson(path) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ur-live-ops-checks' }
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  const r = await fetch(`https://api.github.com/${path.replace(/^\//, '')}`, { headers })
  if (!r.ok) throw new Error(`GitHub API ${r.status}`)
  return r.json()
}

/** DB 의 Z 없는 UTC 시각 → 한국시간 "MM-DD HH:mm". */
export function toKst(utc) {
  if (!utc) return '-'
  const s = String(utc).trim().replace(' ', 'T')
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z')
  if (Number.isNaN(d.getTime())) return String(utc)
  const k = new Date(d.getTime() + 9 * 3600e3)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`
}

/** 오늘(한국) 날짜 "YYYY-MM-DD" — offsetDays 로 어제 등. */
export function kstDate(offsetDays = 0, now = Date.now()) {
  return new Date(now + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10)
}

export const won = (n) => `₩${Math.round(Number(n) || 0).toLocaleString('ko-KR')}`
export const num = (n) => (Number(n) || 0).toLocaleString('ko-KR')

export function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
}

/**
 * 점검 결과 모음. problem() 은 메일을 보내게 만드는 항목, info() 는 메일이 갈 때 함께 싣는 참고.
 * 점검 하나가 터져도 나머지는 계속한다 — 터진 것은 "점검 오류" 문제로 남는다.
 */
export class Report {
  constructor(title) { this.title = title; this.problems = []; this.sections = []; this.unchecked = [] }
  problem(text) { this.problems.push(String(text)) }
  section(heading, lines) { this.sections.push({ heading, lines: lines.filter(Boolean).map(String) }) }
  async step(label, fn) {
    try { await fn() } catch (e) {
      this.problem(`${label}: 점검을 못 했어요 (${String(e?.message || e).slice(0, 160)})`)
    }
  }
  toJSON({ alwaysSend = false, subjectOk, subjectBad } = {}) {
    const n = this.problems.length
    const subject = n ? (subjectBad ?? `[유어딜 점검] ${this.title}: 문제 ${n}건`) : (subjectOk ?? `[유어딜 점검] ${this.title}: 이상 없음`)
    return { title: this.title, subject, problemCount: n, send: alwaysSend || n > 0, text: renderText(this, subject), html: renderHtml(this, subject) }
  }
}

export function renderText(r, subject) {
  const out = [subject, '']
  if (r.problems.length) { out.push('■ 확인이 필요한 것'); r.problems.forEach((p, i) => out.push(`${i + 1}. ${p}`)); out.push('') }
  for (const s of r.sections) { out.push(`■ ${s.heading}`); s.lines.forEach((l) => out.push(`- ${l}`)); out.push('') }
  if (r.unchecked.length) out.push(`이 프로그램이 보지 않는 것: ${r.unchecked.join(' · ')}`)
  out.push('', '이 메일은 GitHub Actions 의 자동 점검이 보냈어요(AI 사용 없음). 읽기만 하고 아무것도 바꾸지 않아요.')
  return out.join('\n')
}

export function renderHtml(r, subject) {
  const parts = [`<h3 style="margin:0 0 12px">${esc(subject)}</h3>`]
  if (r.problems.length) parts.push(`<p><b>확인이 필요한 것</b></p><ol>${r.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>`)
  for (const s of r.sections) parts.push(`<p><b>${esc(s.heading)}</b></p><ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`)
  if (r.unchecked.length) parts.push(`<p style="color:#666">이 프로그램이 보지 않는 것: ${esc(r.unchecked.join(' · '))}</p>`)
  parts.push('<p style="color:#888;font-size:12px">GitHub Actions 자동 점검(AI 사용 없음) · 읽기만 하고 아무것도 바꾸지 않아요.</p>')
  return parts.join('\n')
}

/** report.json 저장 + 로그엔 요약 한 줄만(공개 로그라 내용은 찍지 않는다). */
export function saveReport(report, opts = {}) {
  const out = process.env.OPS_REPORT_PATH || 'ops-report.json'
  const j = report.toJSON(opts)
  writeFileSync(out, JSON.stringify(j))
  console.log(`${report.title}: ${j.problemCount ? `확인 필요 ${j.problemCount}건` : '이상 없음'} · 메일 ${j.send ? '보냄' : '안 보냄'}`)
  return j
}
