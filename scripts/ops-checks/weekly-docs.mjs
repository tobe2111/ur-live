#!/usr/bin/env node
/**
 * 📚 기능 상태·문서 대조(화) — AI 예약 작업 "AI 팀 기획 — 기능 상태·문서 대조"를 대신한다(AI 사용 0).
 *  1) docs/FEATURE_STATUS.md 가 플래그 파일과 같은가 (`generate-feature-status.mjs --check`)
 *  2) 지난 7일 플랫폼 "구조" 파일이 바뀌었는데 마스터 문서 둘이 안 바뀌었는가
 *     (`check-platform-model-sync.mjs` 는 커밋 직전 staged 만 본다 — 주간으로 넓힌 판).
 * 걸릴 때만 메일. 워크플로는 fetch-depth 를 넉넉히 받아야 한다.
 */
import { spawnSync } from 'node:child_process'
import { Report, saveReport } from './lib.mjs'
import { staleStructural } from './judge.mjs'

const r = new Report('기능 상태·문서 대조')

await r.step('기능 현황판', async () => {
  const o = spawnSync('node', ['scripts/generate-feature-status.mjs', '--check'], { encoding: 'utf8' })
  if (o.status !== 0) r.problem('기능 현황판(FEATURE_STATUS)이 실제 기능 스위치와 달라요 — 개발 세션에 "기능 현황판 다시 만들기"를 맡기면 돼요')
  r.section('기능 현황판', [String(o.stdout || o.stderr || '').trim().split('\n').pop()?.slice(0, 160) || '(출력 없음)'])
})

await r.step('플랫폼 문서', async () => {
  const o = spawnSync('git', ['log', '--since=7.days', '--name-only', '--pretty=format:'], { encoding: 'utf8' })
  if (o.status !== 0) throw new Error('git 기록을 못 읽었어요')
  const files = o.stdout.split('\n').map((s) => s.trim()).filter(Boolean)
  const stale = staleStructural(files)
  if (stale.length) r.problem(`지난 7일 플랫폼 구조 파일 ${stale.length}개가 바뀌었는데 마스터 문서는 그대로예요: ${stale.slice(0, 5).join(', ')}`)
  r.section('플랫폼 문서', [`지난 7일 바뀐 파일 ${new Set(files).size}개 · 문서 갱신이 필요해 보이는 구조 파일 ${stale.length}개`])
})

saveReport(r)
