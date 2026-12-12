#!/usr/bin/env node
/**
 * 📏 손님 화면 주간 실측(목) — AI 예약 작업 "AI 팀 디자인 — 손님 화면 실측"을 대신한다(AI 사용 0).
 * 폰(4G·CPU 4배) 3회씩 재고, 문구·테마 가드를 돌린다. 기준을 넘을 때만 메일.
 * 요구: playwright + chromium (워크플로가 설치).
 */
import { spawnSync } from 'node:child_process'
import { Report, saveReport } from './lib.mjs'
import { parseVitals, judgeVitals, VITALS_LIMIT } from './judge.mjs'

const SCREEN_PATHS = ['/', '/vouchers', '/browse']
const r = new Report('손님 화면 주간 실측')
const run = (args) => spawnSync('node', args, { encoding: 'utf8', timeout: 20 * 60e3, maxBuffer: 16 * 1024 * 1024 })

await r.step('속도·밀림', async () => {
  const out = run(['scripts/measure-live-vitals.mjs', ...SCREEN_PATHS])
  const pages = judgeVitals(parseVitals(out.stdout))
  if (!pages.length) throw new Error(`측정기가 결과를 내지 않았어요 (${String(out.stderr || '').split('\n')[0].slice(0, 120)})`)
  for (const p of pages) if (!p.ok) r.problem(`${p.url} 가 느려졌어요: ${p.why}`)
  r.section(`속도 (가장 빠른 회차 · 기준 첫 화면 ${VITALS_LIMIT.fcp / 1000}초 · 큰 그림 ${VITALS_LIMIT.lcp / 1000}초 · 밀림 ${VITALS_LIMIT.cls})`,
    pages.map((p) => (p.fcp != null ? `${p.url}: 첫 화면 ${(p.fcp / 1000).toFixed(2)}초 · 큰 그림 ${(p.lcp / 1000).toFixed(2)}초 · 밀림 ${p.cls}` : `${p.url}: ${p.why}`)))
})

await r.step('문구·테마 가드', async () => {
  const lines = []
  for (const [label, args] of [['AI 같은 문구(anti-slop)', ['scripts/check-anti-slop-copy.mjs']], ['다크 모드 색 누락', ['scripts/check-theme-consistency.mjs', '-s']]]) {
    const o = run(args)
    const last = String(o.stdout || '').trim().split('\n').pop()?.slice(0, 160) || ''
    if (o.status !== 0) r.problem(`${label} 검사가 걸렸어요: ${last}`)
    lines.push(`${label}: ${o.status === 0 ? '통과' : '걸림'}`)
  }
  r.section('문구·테마', lines)
})

saveReport(r)
