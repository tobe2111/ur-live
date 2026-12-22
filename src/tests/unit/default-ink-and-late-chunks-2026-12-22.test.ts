/**
 * 🖋️ 색을 따로 안 정한 글자가 흰 바탕에서 안 보이던 것 + 첫 화면에 필요 없는 코드 (2026-12-22)
 *
 *   ① `body` 의 기본 글자색이 라이트에서도 거의 흰색(#F8F7FC)이었다. 색을 안 적은 버튼
 *      (`Button variant="outline"` 등)의 글자가 흰 판에서 사라졌다(인스타 DM 규칙의 '취소' · '확인').
 *   ② 늘 밝은 화면(사장님 · 어드민 · 에이전시)은 `html.dark` 에서도 진한 글자를 기본으로 받아야 한다.
 *   ③ 실패 기록 본체와 늦게 도는 효과 둘은 첫 화면 봉투(app-utils)에 실리면 안 된다.
 *
 * 못 보는 것: 색을 *잘못 적은* 글자(그건 테마 검사와 라이브 대비 점검의 몫) · 실제 봉투 크기(예산 검사의 몫).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { stripComments } from '../helpers/source-text'

const css = stripComments(readFileSync('src/index.css', 'utf8'))
const vite = readFileSync('vite.config.ts', 'utf8')

describe('기본 글자색', () => {
  it('body 는 테마를 따르는 잉크색을 쓴다', () => {
    const body = css.match(/@layer base \{[\s\S]*?\n {2}body \{([\s\S]*?)\n {2}\}/)?.[1] ?? ''
    expect(body).toMatch(/\n\s*color: var\(--ink\);/)
    expect(body).not.toContain('--foreground')
  })
  it('늘 밝은 화면 다섯은 진한 글자를 기본으로 받고, 우선순위는 0 이다', () => {
    const rule = css.match(/:where\(([^)]*)\)\s*\{\s*color: #16181C;/)?.[1] ?? ''
    for (const c of ['light-island', 'force-light-theme', 'admin-light-theme', 'agency-light-theme', 'seller-light-theme']) {
      expect(rule, c).toContain(`.${c}`)
    }
  })
})

describe('공용 부품은 옛 shadcn 색 이름을 쓰지 않는다', () => {
  // `--background` 류는 `:root`(라이트)에서도 다크 값이다. 그 이름으로 칠하면 흰 화면에 검은 판이 뜬다.
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? (n === 'tests' ? [] : walk(p)) : p.endsWith('.tsx') ? [p] : []
  })
  it('bg-background · text-foreground · bg-accent · bg-secondary · bg-card · bg-muted 류 0건', () => {
    const OLD = /(?<![\w-])(?:bg-(?:background|accent|secondary|card|muted|popover|muted-foreground)|text-(?:foreground|(?:accent|secondary|card|muted|popover)-foreground)|border-input)(?![\w-])/
    const hit = walk('src').filter((p) => OLD.test(stripComments(readFileSync(p, 'utf8'))))
    expect(hit).toEqual([])
  })
})

describe('첫 화면 봉투', () => {
  const at = (s: string) => vite.indexOf(s)
  it('실패 기록 본체와 늦은 효과는 catch-all 보다 먼저 자기 봉투로 간다', () => {
    const all = at("id.includes('/src/hooks/') || id.includes('/src/lib/')) return 'app-utils'")
    expect(all).toBeGreaterThan(0)
    for (const own of ["return 'app-failure-report'", "return 'app-late-motion'"]) {
      expect(at(own), own).toBeGreaterThan(0)
      expect(at(own), own).toBeLessThan(all)
    }
  })
  it('실패 기록 본체는 실패했을 때만 받는다', () => {
    const src = readFileSync('src/lib/error-telemetry.ts', 'utf8')
    expect(src).toContain("import('./api-failure-report')")
    expect(src).not.toMatch(/^import .*api-failure-report/m)
  })
})
