#!/usr/bin/env node
/**
 * 🩺 유어딜 매일 오류 점검 — AI 예약 작업 "유어딜 매일 오류 점검"을 대신한다(AI 사용 0).
 * 문제가 있을 때만 메일. 읽기 전용. 사용: node scripts/ops-checks/daily-errors.mjs
 */
import { Report, DB, d1Select, d1One, httpStatus, httpJson, ghJson, toKst, saveReport } from './lib.mjs'
import { isNoiseError, FRONT_ERROR_ALERT, latestDeployVerdicts, judgeKt, judgeAiTeam, LAST_24H } from './judge.mjs'

const r = new Report('매일 오류 점검')
const DEPLOYS = ['Deploy to Cloudflare Pages', 'Deploy Worker (cron sync)', 'Deploy ur-ads Worker']

await r.step('사이트 생존', async () => {
  const lines = []
  for (const url of ['https://urdeal.kr/', 'https://urdeal.kr/api/version']) {
    const s = await httpStatus(url)
    if (s !== 200) r.problem(`${url} 이 응답하지 않아요 (상태 ${s || '연결 실패'})`)
    lines.push(`${url} → ${s}`)
  }
  const runs = await ghJson('repos/tobe2111/ur-live/actions/runs?branch=main&event=push&per_page=50')
  for (const v of latestDeployVerdicts(runs.workflow_runs, DEPLOYS)) {
    if (!v.ok) r.problem(`배포 "${v.name}" 의 마지막 실행이 ${v.conclusion} 로 끝났어요 (${toKst(v.at)})`)
    lines.push(`${v.name}: ${v.missing ? '최근 기록 없음' : `${v.conclusion} (${toKst(v.at)})`}`)
  }
  r.section('사이트·배포', lines)
})

await r.step('화면 오류', async () => {
  const rows = await d1Select(DB.MAIN, `SELECT message, COUNT(*) AS c FROM frontend_errors WHERE created_at >= ${LAST_24H} GROUP BY message ORDER BY c DESC LIMIT 30`)
  const real = rows.filter((x) => !isNoiseError(x.message))
  const total = real.reduce((s, x) => s + Number(x.c), 0)
  for (const x of real) if (Number(x.c) >= FRONT_ERROR_ALERT) r.problem(`화면 오류 "${String(x.message).slice(0, 120)}" 가 24시간에 ${x.c}번 났어요`)
  r.section(`화면 오류 (24시간, 무해한 경고 제외 ${total}건)`, real.slice(0, 5).map((x) => `${x.c}번 · ${String(x.message).slice(0, 140)}`))
})

await r.step('예약 작업(cron)', async () => {
  const lines = []
  const h = await httpJson('https://urdeal.kr/api/_healthcheck/cron')
  const d = h.body?.data
  if (!d) r.problem(`cron 상태 주소가 읽히지 않아요 (상태 ${h.status})`)
  else {
    for (const s of d.stale || []) r.problem(`예약 작업 "${s.label || s.name}" 이 멈춘 것 같아요 (${s.age_min != null ? `${Math.round(s.age_min / 60)}시간째` : '기록 없음'})`)
    for (const s of d.never_fired || []) r.problem(`예약 작업 "${s.label || s.name}" 이 한 번도 돌지 않았어요`)
    lines.push(d.ok ? '멈춘 작업 없음' : `멈춤 ${(d.stale || []).length} · 미실행 ${(d.never_fired || []).length}`)
  }
  const fails = await d1Select(DB.MAIN, `SELECT job_name, COUNT(*) AS c, MAX(created_at) AS last, MAX(error_message) AS msg FROM cron_failures WHERE created_at >= ${LAST_24H} GROUP BY job_name ORDER BY c DESC LIMIT 15`)
  for (const f of fails) {
    const loud = /data-freshness|cron-delegate/.test(f.job_name)
    r.problem(`예약 작업 "${f.job_name}" 이 24시간에 ${f.c}번 실패했어요 (마지막 ${toKst(f.last)})${loud ? ` — 원문: ${String(f.msg).slice(0, 200)}` : ''}`)
  }
  lines.push(`24시간 실패 기록: ${fails.length ? fails.map((f) => `${f.job_name} ${f.c}`).join(', ') : '없음'}`)
  r.section('예약 작업', lines)
})

await r.step('알림 발송 실패', async () => {
  const lines = []
  for (const [table, label] of [['email_failures', '메일'], ['alimtalk_failures', '알림톡']]) {
    const rows = await d1Select(DB.MAIN, `SELECT COALESCE(error,'(원문 없음)') AS error, COUNT(*) AS c FROM ${table} WHERE created_at >= ${LAST_24H} GROUP BY error ORDER BY c DESC LIMIT 5`)
    const total = rows.reduce((s, x) => s + Number(x.c), 0)
    if (total) r.problem(`${label} 발송 실패 ${total}건 (24시간) — 가장 많은 원인: ${String(rows[0].error).slice(0, 140)}`)
    lines.push(`${label}: ${total ? rows.map((x) => `${x.c}건 ${String(x.error).slice(0, 80)}`).join(' / ') : '실패 없음'}`)
  }
  r.section('알림 발송', lines)
})

await r.step('KT 교환권', async () => {
  const rows = await d1Select(DB.MAIN, "SELECT key, value FROM platform_settings WHERE key IN ('kt_alpha_last_sync_at','kt_alpha_biz_money_balance','kt_alpha_low_balance_won')")
  const m = Object.fromEntries(rows.map((x) => [x.key, x.value]))
  for (const p of judgeKt({ lastSyncAt: m.kt_alpha_last_sync_at, balance: m.kt_alpha_biz_money_balance, threshold: m.kt_alpha_low_balance_won })) r.problem(p.text)
  r.section('KT 교환권', [`마지막 갱신 ${toKst(m.kt_alpha_last_sync_at)}`, m.kt_alpha_biz_money_balance != null ? `비즈머니 잔액 ₩${Number(m.kt_alpha_biz_money_balance).toLocaleString('ko-KR')}` : '잔액 기록 없음'])
})

await r.step('주문·결제', async () => {
  const rows = await d1Select(DB.MAIN, `SELECT status, COUNT(*) AS c FROM orders WHERE created_at >= ${LAST_24H} GROUP BY status ORDER BY c DESC`)
  const failed = await d1One(DB.MAIN, `SELECT COUNT(*) AS c FROM orders WHERE created_at >= ${LAST_24H} AND payment_status = 'failed'`)
  const refund = await d1One(DB.MAIN, "SELECT COUNT(*) AS c FROM orders WHERE status = 'REFUND_REQUIRED'")
  if (Number(refund.c)) r.problem(`환불이 필요한 주문이 ${refund.c}건 있어요 (어드민 주문 화면에서 확인)`)
  if (Number(failed.c)) r.problem(`24시간에 결제 실패 ${failed.c}건이 있었어요`)
  r.section('주문 (24시간)', [rows.length ? rows.map((x) => `${x.status} ${x.c}`).join(' · ') : '주문 없음', `환불 필요(전체) ${refund.c ?? 0} · 결제 실패(24시간) ${failed.c ?? 0}`])
})

await r.step('AI 팀 근무 기록', async () => {
  const rows = await d1Select(DB.MAIN, `SELECT team, routine, state, created_at FROM ai_team_activity WHERE created_at >= ${LAST_24H} ORDER BY created_at ASC LIMIT 500`)
  const bad = judgeAiTeam(rows)
  for (const b of bad) r.problem(`AI 팀 "${b.team}" 의 "${b.routine ?? ''}" — ${b.why}`)
  r.section('AI 팀 근무 (24시간)', [`기록 ${rows.length}건 · 문제 ${bad.length}건`])
})

saveReport(r)
