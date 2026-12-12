#!/usr/bin/env node
/**
 * 💰 정산일 점검(목) — AI 예약 작업 "AI 팀 재무·정산 — 정산일 점검"을 대신한다(AI 사용 0).
 * **읽기만 한다.** 송금·승인·상태 변경·요율 변경은 하지 않는다(돈 경로는 사람이 한다).
 * 메일: 승인·이체할 정산이 있거나 이상이 보일 때만.
 */
import { Report, DB, d1Select, d1One, num, won, toKst, saveReport } from './lib.mjs'

const r = new Report('정산일 점검')
r.unchecked.push('기준 금액 미달로 아직 안 만들어진 정산', '코드 문서(수수료 표)와의 글자 단위 대조')
let todo = 0

await r.step('정산(지급) 현황', async () => {
  const rows = await d1Select(DB.MAIN, "SELECT status, COUNT(*) AS c, COALESCE(SUM(amount),0) AS s, SUM(CASE WHEN COALESCE(TRIM(account_number),'')='' THEN 1 ELSE 0 END) AS no_acct FROM payouts WHERE status IN ('pending','approved','failed') GROUP BY status")
  const by = Object.fromEntries(rows.map((x) => [x.status, x]))
  const p = by.pending || {}, a = by.approved || {}, f = by.failed || {}
  todo = Number(p.c || 0) + Number(a.c || 0)
  if (Number(p.c)) r.problem(`승인을 기다리는 정산 ${num(p.c)}건 ${won(p.s)} — 어드민 정산 화면에서 승인해 주세요`)
  if (Number(a.c)) r.problem(`승인됐고 이체할 정산 ${num(a.c)}건 ${won(a.s)} — 이체 파일을 받아 은행에서 보내 주세요`)
  if (Number(f.c)) r.problem(`실패한 정산 ${num(f.c)}건 ${won(f.s)} 이 있어요`)
  const noAcct = Number(p.no_acct || 0) + Number(a.no_acct || 0)
  if (noAcct) r.problem(`계좌가 비어 있는 정산이 ${noAcct}건 있어요 — 그 매장에 계좌 입력을 부탁해야 해요`)
  const last = await d1One(DB.MAIN, "SELECT MAX(period_end) AS pe FROM payouts")
  const week = last.pe ? await d1One(DB.MAIN, 'SELECT COUNT(*) AS c, COALESCE(SUM(amount),0) AS s FROM payouts WHERE period_end = ?', [last.pe]) : { c: 0, s: 0 }
  r.section('정산', [`가장 최근 정산 기간(~${last.pe ?? '-'}) ${num(week.c)}건 ${won(week.s)}`, `승인 대기 ${num(p.c)} · 이체 대기 ${num(a.c)} · 실패 ${num(f.c)}`])
})

await r.step('수수료·정산 설정', async () => {
  const rows = await d1Select(DB.MAIN, "SELECT key, value, updated_at FROM platform_settings WHERE (key LIKE '%fee%' OR key LIKE '%commission%' OR key LIKE '%rate%' OR key LIKE 'payout_%' OR key LIKE '%settle%') ORDER BY key LIMIT 80")
  const changed = rows.filter((x) => x.updated_at && Date.parse(String(x.updated_at).replace(' ', 'T') + 'Z') > Date.now() - 7 * 86400e3)
  for (const x of changed) r.problem(`정산·수수료 설정 "${x.key}" 가 지난 7일 안에 바뀌었어요 (${toKst(x.updated_at)}, 지금 값 ${String(x.value).slice(0, 40)}) — 바꾼 게 맞는지 확인`)
  const pick = (k) => rows.find((x) => x.key === k)?.value
  r.section('설정', [`정산 최소 금액 ${pick('payout_min_krw') ?? '기본값'} · 소액 자동 승인 상한 ${pick('payout_auto_approve_max_krw') ?? '꺼짐'}`, `정산·수수료 설정 ${rows.length}개 중 지난 7일 변경 ${changed.length}개`])
})

await r.step('원장', async () => {
  const integ = await d1One(DB.MAIN, 'SELECT status, diff, checked_at FROM ledger_integrity_log ORDER BY id DESC LIMIT 1')
  if (integ.status && integ.status !== 'ok') r.problem(`원장 대차 검사가 "${integ.status}" 예요 (차이 ${won(integ.diff)}, ${toKst(integ.checked_at)})`)
  const dup = await d1Select(DB.MAIN, "SELECT event_type, COUNT(*) AS groups FROM (SELECT event_type, reference_id, debit_account, credit_account, amount, COUNT(*) AS c FROM ledger_entries WHERE created_at >= datetime('now','-14 days') GROUP BY event_type, reference_id, debit_account, credit_account, amount HAVING c > 1) GROUP BY event_type")
  for (const d of dup) r.problem(`원장에 같은 기록이 두 번 들어간 것 같은 묶음 ${d.groups}개 (${d.event_type}, 최근 14일) — 이중 적립인지 확인`)
  r.section('원장', [`마지막 대차 검사: ${integ.status ?? '기록 없음'} (${toKst(integ.checked_at)})`, `최근 14일 중복 의심: ${dup.length ? dup.map((d) => `${d.event_type} ${d.groups}`).join(', ') : '없음'}`])
})

saveReport(r, { alwaysSend: todo > 0 })
