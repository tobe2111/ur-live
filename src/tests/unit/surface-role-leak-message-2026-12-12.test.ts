/**
 * 🩺 `check-surface-role-leak` 가 **원인을 가르는 메시지**를 내는가 (2026-12-12, CLAUDE.md 규칙 3-1).
 *
 * 사고 둘: ① 보는 파일은 `route-chunk-map.build.ts`(빌드 산출물)인데 없으면 *"route-chunk-map.ts 가 없다 — 생성기 경로가
 *   바뀌었다"* 고 빨개졌다(그 파일은 멀쩡히 있다 — 빌드를 안 했을 뿐). ② 워커만 빌드하면 빌드 파일이 `= {}` 한 줄로 생기는데
 *   파서가 `}` 만 있는 줄을 못 찾아 *"생성기 출력 형식이 바뀌었다"* 로 빨개졌다. 둘 다 '판정 불가' 를 '고장/위반' 으로 말했다.
 *
 * 고정: 빌드 안 함 = 로컬 '판정 불가'(exit 0, 위반이라 하지 않음) · CI 면 실패(exit 1, 실제 파일 이름) · 위반 = exit 1.
 * ⚠️ 못 보는 것: 실제 빌드 산출물의 청크 구성(그건 verify.yml 의 build 직후 실행이 본다).
 */
import { describe, it, expect, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'

const dirs: string[] = []
function sandbox(buildMap: string | null, dist: string[] = []): string {
  const d = mkdtempSync(join(tmpdir(), 'srl-'))
  dirs.push(d)
  mkdirSync(join(d, 'scripts'))
  copyFileSync('scripts/check-surface-role-leak.mjs', join(d, 'scripts/check-surface-role-leak.mjs'))
  mkdirSync(join(d, 'src/worker/generated'), { recursive: true })
  writeFileSync(join(d, 'src/worker/generated/route-chunk-map.ts'), 'export const ROUTE_CHUNK_MAP = {}\n') // 자리표시자 — 늘 있다
  if (buildMap != null) writeFileSync(join(d, 'src/worker/generated/route-chunk-map.build.ts'), buildMap)
  for (const f of dist) { mkdirSync(join(d, 'dist/client/assets'), { recursive: true }); writeFileSync(join(d, 'dist/client', f), '') }
  return d
}
function run(d: string, ci: boolean) {
  const env = { ...process.env }
  delete env.CI
  if (ci) env.CI = '1'
  const r = spawnSync(process.execPath, [join(d, 'scripts/check-surface-role-leak.mjs')], { env, encoding: 'utf8' })
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }
}
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }) })

const HEAD = 'export const ROUTE_CHUNK_MAP: Record<string, { js: string[]; css: string[] }> = '
const TAIL = '\nexport const ENTRY_CSS: string[] = []\n'

describe('빌드 산출물 없음 — 판정 불가', () => {
  it('로컬: exit 0 · "빌드 산출물이 없어 판정 불가" · 실제 파일 이름 · 옛 오진 문구 없음', () => {
    const r = run(sandbox(null), false)
    expect(r.code).toBe(0)
    expect(r.out).toContain('빌드 산출물이 없어 판정 불가')
    expect(r.out).toContain('route-chunk-map.build.ts')
    expect(r.out).not.toContain('route-chunk-map.ts 가 없다')
  })
  it('CI: exit 1(판정 불가는 통과가 아니다) · 실제 파일 이름', () => {
    const r = run(sandbox(null), true)
    expect(r.code).toBe(1)
    expect(r.out).toContain('route-chunk-map.build.ts')
  })
})

describe('워커만 빌드한 빈 맵(`= {}` 한 줄)', () => {
  it('로컬: 파서 오류가 아니라 빈 맵 SKIP', () => {
    const r = run(sandbox(HEAD + '{}' + TAIL), false)
    expect(r.code).toBe(0)
    expect(r.out).not.toContain('못 읽었다')
    expect(r.out).toContain('맵이 비어 있다')
  })
  it('CI: 빈 맵은 실패', () => {
    expect(run(sandbox(HEAD + '{}' + TAIL), true).code).toBe(1)
  })
})

describe('진짜 판정 — 여러 줄 맵', () => {
  const map = (homeJs: string) => HEAD + JSON.stringify({ home: { js: [homeJs], css: [] } }, null, 2) + TAIL
  it('누수 없음 → exit 0', () => {
    const r = run(sandbox(map('/assets/Home-AbCdEf12.js'), ['assets/Home-AbCdEf12.js']), true)
    expect(r.out).not.toContain('못 읽었다')
    expect(r.code).toBe(0)
  })
  it('🔴 셀러 대시보드 봉투가 홈 첫 페인트에 있으면 → exit 1(위반)', () => {
    const r = run(sandbox(map('/assets/app-seller-components-AbCdEf12.js'), ['assets/app-seller-components-AbCdEf12.js']), true)
    expect(r.code).toBe(1)
    expect(r.out).toContain('app-seller-components')
  })
})
